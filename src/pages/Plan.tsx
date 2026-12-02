import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { Photo } from '../components/Photo'
import { pickDinner, planDays } from '../lib/autoplan'
import { addDays, parseDay, today, type PlanEntry } from '../lib/planRepo'
import { usePlan, usePlanStart, weekDays } from '../lib/usePlan'
import { useRecipes } from '../lib/useRecipes'
import { formatMinutes, totalTime, type Recipe } from '../lib/types'

const fmt = (day: string, opts: Intl.DateTimeFormatOptions) => parseDay(day).toLocaleDateString(undefined, opts)

export default function Plan() {
  const [start, setStart] = usePlanStart()
  const days = weekDays(start)
  const { recipes } = useRecipes()
  const { entries, recentIds, error, add, replace, remove } = usePlan(start)
  const [picking, setPicking] = useState<{ day: string; entry?: PlanEntry } | null>(null)
  const [busy, setBusy] = useState(false)

  const byId = useMemo(() => new Map(recipes?.map((r) => [r.id, r])), [recipes])
  const byDay = useMemo(() => {
    const m = new Map<string, PlanEntry>()
    for (const e of entries ?? []) if (e.slot === 'dinner') m.set(e.day, e)
    return m
  }, [entries])
  const chosen = () => [...byDay.values()].map((e) => byId.get(e.recipeId)).filter(Boolean) as Recipe[]

  async function planWeek() {
    if (!recipes) return
    setBusy(true)
    const empty = days.filter((d) => !byDay.has(d))
    for (const { day, recipe } of planDays(recipes, empty, chosen(), recentIds)) await add(day, recipe.id)
    setBusy(false)
  }

  async function swap(e: PlanEntry) {
    if (!recipes) return
    const others = chosen().filter((r) => r.id !== e.recipeId)
    const current = byId.get(e.recipeId)
    const r = pickDinner(recipes, e.day, current ? [...others, current] : others, recentIds)
    if (r) await replace(e, r.id)
  }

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

      <ol className="days">
        {days.map((day) => {
          const e = byDay.get(day)
          const r = e && byId.get(e.recipeId)
          const t = r && totalTime(r)
          return (
            <li key={day} className={`day ${day === today() ? 'is-today' : ''}`}>
              <div className="day-label">
                <strong>{fmt(day, { weekday: 'short' })}</strong>
                <span>{fmt(day, { month: 'short', day: 'numeric' })}</span>
              </div>
              {entries === null ? (
                <div className="day-meal skeleton" />
              ) : e && r ? (
                <div className="day-meal">
                  <Link to={`/recipes/${r.id}`} className="day-recipe">
                    <div className="day-thumb"><Photo src={r.photoUrl} title={r.title} /></div>
                    <div className="day-text">
                      <strong>{r.title}</strong>
                      {t ? <span><Icon name="clock" size={13} /> {formatMinutes(t)}</span> : null}
                    </div>
                  </Link>
                  <div className="day-tools">
                    <button className="icon-btn big" onClick={() => swap(e)} aria-label="Swap for something else" title="Swap"><Icon name="shuffle" size={18} /></button>
                    <button className="icon-btn big" onClick={() => setPicking({ day, entry: e })} aria-label="Choose a recipe" title="Choose"><Icon name="edit" size={18} /></button>
                    <button className="icon-btn big" onClick={() => remove(e)} aria-label="Clear this night" title="Clear"><Icon name="x" size={18} /></button>
                  </div>
                </div>
              ) : (
                <div className="day-meal empty-day">
                  <span>Nothing planned</span>
                  <div className="day-tools">
                    <button
                      className="chip"
                      onClick={async () => {
                        const pick = recipes && pickDinner(recipes, day, chosen(), recentIds)
                        if (pick) await add(day, pick.id)
                      }}
                    >
                      <Icon name="sparkle" size={14} /> Pick for me
                    </button>
                    <button className="chip" onClick={() => setPicking({ day })}>Choose</button>
                  </div>
                </div>
              )}
            </li>
          )
        })}
      </ol>
      <p className="muted plan-tip">Tap <Icon name="shuffle" size={13} /> to swap a night for something different. Basil leaves out anything you’ve had in the last two weeks and mixes up the proteins.</p>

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
