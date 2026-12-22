import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { DndContext, DragOverlay, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from '@dnd-kit/core'
import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { Photo } from '../components/Photo'
import { pickDinner, planDays } from '../lib/autoplan'
import { addDays, isoDay, parseDay, today, type PlanEntry } from '../lib/planRepo'
import { usePlan, usePlanStart, weekDays } from '../lib/usePlan'
import { useKv } from '../lib/useKv'
import { useRecipes } from '../lib/useRecipes'
import { formatMinutes, totalTime, type Recipe } from '../lib/types'

/** Days shown above the week, and how many when opened up to the whole week before. */
const EARLIER = 3
const EARLIER_ALL = 7

const fmt = (day: string, opts: Intl.DateTimeFormatOptions) => parseDay(day).toLocaleDateString(undefined, opts)

export default function Plan() {
  const [start, setStart] = usePlanStart()
  const days = weekDays(start)
  const [allEarlier, setAllEarlier] = useState(false)
  const earlierCount = allEarlier ? EARLIER_ALL : EARLIER
  const earlier = Array.from({ length: earlierCount }, (_, i) => addDays(start, i - earlierCount))
  const { recipes } = useRecipes()
  const { entries, recentIds, error, add, replace, moveTo, remove } = usePlan(start, EARLIER_ALL)
  // meals you swapped away or cleared: left out of suggestions for 3 weeks
  const [skipped, setSkipped] = useKv<Record<string, string>>('skippedPicks', {})
  const avoid = useMemo(() => {
    const cutoff = addDays(today(), -21)
    return new Set([...recentIds, ...Object.entries(skipped).filter(([, d]) => d >= cutoff).map(([id]) => id)])
  }, [recentIds, skipped])
  const skip = (id: string) => {
    const cutoff = addDays(today(), -21)
    const keep = Object.fromEntries(Object.entries(skipped).filter(([, d]) => d >= cutoff))
    setSkipped({ ...keep, [id]: today() })
  }
  const [dragging, setDragging] = useState<PlanEntry | null>(null)
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // on a phone: press and hold briefly, then drag (so normal scrolling still works)
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
  )
  const [picking, setPicking] = useState<{ day: string; entry?: PlanEntry } | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  useEffect(() => {
    if (!note) return
    const t = setTimeout(() => setNote(''), 6000)
    return () => clearTimeout(t)
  }, [note])

  const byId = useMemo(() => new Map(recipes?.map((r) => [r.id, r])), [recipes])
  const byDay = useMemo(() => {
    const m = new Map<string, PlanEntry>()
    for (const e of entries ?? []) if (e.slot === 'dinner') m.set(e.day, e)
    return m
  }, [entries])
  const chosen = () => days.map((d) => byId.get(byDay.get(d)?.recipeId ?? '')).filter(Boolean) as Recipe[]

  async function planWeek() {
    if (!recipes) return
    setBusy(true)
    const empty = days.filter((d) => !byDay.has(d))
    for (const { day, recipe } of planDays(recipes, empty, chosen(), avoid)) await add(day, recipe.id)
    setBusy(false)
  }

  async function swap(e: PlanEntry) {
    if (!recipes) return
    const others = chosen().filter((r) => r.id !== e.recipeId)
    const current = byId.get(e.recipeId)
    skip(e.recipeId)
    const r = pickDinner(recipes, e.day, current ? [...others, current] : others, new Set([...avoid, e.recipeId]))
    if (r) await replace(e, r.id)
  }

  function onDragStart(ev: DragStartEvent) {
    setDragging((entries ?? []).find((x) => x.id === ev.active.id) ?? null)
    navigator.vibrate?.(15)
  }
  async function onDragEnd(ev: DragEndEvent) {
    setDragging(null)
    const e = (entries ?? []).find((x) => x.id === ev.active.id)
    const day = ev.over?.id as string | undefined
    if (!e || !day || day === e.day) return
    const displaced = await moveTo(e, day, byDay.get(day))
    // a straight trade is easy to see; a dinner sent on to a later night isn't, so say where it went
    if (displaced && displaced.day !== e.day)
      setNote(`Now on ${fmt(displaced.day, { weekday: 'short', month: 'short', day: 'numeric' })}: ${byId.get(displaced.recipeId)?.title ?? 'that dinner'}`)
  }
  const dragRecipe = dragging && byId.get(dragging.recipeId)

  const empties = days.filter((d) => !byDay.has(d)).length
  const isThisWeek = start === today()

  return (
    <div className="page plan">
      <header className="plan-head">
        <div>
          <p className="eyebrow">Dinner plan</p>
          <h1>
            {fmt(days[0], { month: 'short', day: 'numeric' })} – {fmt(days[6], { month: 'short', day: 'numeric' })}
          </h1>
        </div>
        <div className="week-nav">
          <button className="round-btn" onClick={() => setStart(addDays(start, -7))} aria-label="Previous week"><Icon name="back" /></button>
          {!isThisWeek && <button className="btn" onClick={() => setStart(today())}>Today</button>}
          <button className="round-btn" onClick={() => setStart(addDays(start, 7))} aria-label="Next week"><Icon name="forward" /></button>
        </div>
      </header>

      <div className="plan-actions">
        <button className="btn btn-primary" onClick={planWeek} disabled={busy || !recipes || entries === null || empties === 0}>
          <Icon name="sparkle" size={18} /> {empties === 7 ? 'Plan my week' : empties ? `Fill ${empties} empty ${empties === 1 ? 'night' : 'nights'}` : 'Week is planned'}
        </button>
        <Link to="/shop" className="btn"><Icon name="cart" size={18} /> Shopping list</Link>
      </div>
      {error && <p className="error">Couldn’t load your plan: {error}</p>}

      <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
      <section className="earlier" aria-label="Earlier days">
        <div className="earlier-head">
          <h2>Earlier</h2>
          <button className="link-btn" onClick={() => setAllEarlier(!allEarlier)} aria-expanded={allEarlier}>
            {allEarlier ? 'Show fewer days' : 'Show the whole week before'}
          </button>
        </div>
        <ol className="days">
          {earlier.map((day) => {
            const e = byDay.get(day)
            const r = e && byId.get(e.recipeId)
            const cooked = r?.lastCookedAt && isoDay(new Date(r.lastCookedAt)) >= day
            return (
              <DayRow key={day} day={day} className={`day ${day === today() ? 'is-today' : ''}`}>
                <div className="day-label">
                  <strong>{fmt(day, { weekday: 'short' })}</strong>
                  <span>{fmt(day, { month: 'short', day: 'numeric' })}</span>
                </div>
                {entries === null ? (
                  <div className="day-meal skeleton" />
                ) : e && r ? (
                  <Meal entry={e}>
                    <Link to={`/recipes/${r.id}`} className="day-recipe" draggable={false}>
                      <div className="day-thumb"><Photo src={r.photoUrl} title={r.title} /></div>
                      <div className="day-text"><strong>{r.title}</strong></div>
                    </Link>
                    {cooked && <span className="cooked-badge" title="Cooked"><Icon name="check" size={13} /> <span>Cooked</span></span>}
                  </Meal>
                ) : (
                  <div className="day-meal empty-day"><span>Nothing planned</span></div>
                )}
              </DayRow>
            )
          })}
        </ol>
      </section>
      <ol className="days">
        {days.map((day) => {
          const e = byDay.get(day)
          const r = e && byId.get(e.recipeId)
          const t = r && totalTime(r)
          return (
            <DayRow key={day} day={day} className={`day ${day === today() ? 'is-today' : ''}`}>
              <div className="day-label">
                <strong>{fmt(day, { weekday: 'short' })}</strong>
                <span>{fmt(day, { month: 'short', day: 'numeric' })}</span>
              </div>
              {entries === null ? (
                <div className="day-meal skeleton" />
              ) : e && r ? (
                <Meal entry={e}>
                  <Link to={`/recipes/${r.id}`} className="day-recipe" draggable={false}>
                    <div className="day-thumb"><Photo src={r.photoUrl} title={r.title} /></div>
                    <div className="day-text">
                      <strong>{r.toTry && <span className="try-badge">New</span>}{r.title}</strong>
                      {t ? <span><Icon name="clock" size={13} /> {formatMinutes(t)}</span> : null}
                    </div>
                  </Link>
                  <div className="day-tools">
                    <button className="icon-btn big" onClick={() => swap(e)} aria-label="Swap for something else" title="Swap"><Icon name="shuffle" size={18} /></button>
                    <button className="icon-btn big" onClick={() => setPicking({ day, entry: e })} aria-label="Choose a recipe" title="Choose"><Icon name="edit" size={18} /></button>
                    <button className="icon-btn big" onClick={() => { skip(e.recipeId); remove(e) }} aria-label="Clear this night" title="Clear"><Icon name="x" size={18} /></button>
                  </div>
                </Meal>
              ) : (
                <div className="day-meal empty-day">
                  <span>Nothing planned</span>
                  <div className="day-tools">
                    <button
                      className="chip"
                      onClick={async () => {
                        const pick = recipes && pickDinner(recipes, day, chosen(), avoid)
                        if (pick) await add(day, pick.id)
                      }}
                    >
                      <Icon name="sparkle" size={14} /> Pick for me
                    </button>
                    <button className="chip" onClick={() => setPicking({ day })}>Choose</button>
                  </div>
                </div>
              )}
            </DayRow>
          )
        })}
      </ol>
      <DragOverlay dropAnimation={null}>
        {dragRecipe ? (
          <div className="day-meal drag-ghost">
            <div className="day-recipe">
              <div className="day-thumb"><Photo src={dragRecipe.photoUrl} title={dragRecipe.title} /></div>
              <div className="day-text"><strong>{dragRecipe.title}</strong></div>
            </div>
          </div>
        ) : null}
      </DragOverlay>
      </DndContext>
      <p className="muted plan-tip">Drag a dinner to another night to move it, including one from an earlier day you didn’t get to (on your phone, press and hold first). Tap <Icon name="shuffle" size={13} /> to swap a night for something different. Basil leaves out anything you’ve had in the last two weeks and mixes up the proteins.</p>

      {note && <div className="toast" role="status"><span className="toast-line">{note}</span></div>}

      {picking && (
        <RecipePicker
          recipes={recipes ?? []}
          onClose={() => setPicking(null)}
          onPick={async (r) => {
            if (picking.entry) await replace(picking.entry, r.id)
            else await add(picking.day, r.id)
            setPicking(null)
          }}
        />
      )}
    </div>
  )
}

function DayRow({ day, className, children }: { day: string; className: string; children: ReactNode }) {
  const { setNodeRef, isOver, active } = useDroppable({ id: day })
  return <li ref={setNodeRef} className={`${className}${active ? ' drop-ready' : ''}${isOver ? ' drop-over' : ''}`}>{children}</li>
}

function Meal({ entry, children }: { entry: PlanEntry; children: ReactNode }) {
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id: entry.id })
  return (
    <div ref={setNodeRef} {...listeners} {...attributes} role="group" aria-roledescription="draggable dinner" className={`day-meal draggable${isDragging ? ' is-dragging' : ''}`}>
      {children}
    </div>
  )
}

function RecipePicker({ recipes, onPick, onClose }: { recipes: Recipe[]; onPick: (r: Recipe) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const list = useMemo(() => {
    const w = q.toLowerCase().split(/\s+/).filter(Boolean)
    return recipes
      .filter((r) => w.every((x) => `${r.title} ${r.tags.join(' ')}`.toLowerCase().includes(x)))
      .sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.rating - a.rating || a.title.localeCompare(b.title))
  }, [recipes, q])
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="picker" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Choose a recipe">
        <div className="picker-head">
          <div className="search">
            <Icon name="search" size={18} />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your recipes" />
          </div>
          <button className="round-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
        </div>
        <ul className="picker-list">
          {list.map((r) => (
            <li key={r.id}>
              <button onClick={() => onPick(r)}>
                <div className="day-thumb"><Photo src={r.photoUrl} title={r.title} /></div>
                <span>{r.title}</span>
                {r.favorite && <Icon name="heart" size={14} fill className="picker-heart" />}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
