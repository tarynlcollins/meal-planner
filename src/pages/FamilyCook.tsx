import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { clock, gearList, lineMinutes, pullList, scheduleLine, SPOTS, type Dish } from '../lib/family'
import { clearTonight, useTonight, useTonightDishes } from '../lib/useFamily'
import { useRecipeActions } from '../lib/useRecipes'
import { useCookingScreen } from './Cook'

export default function FamilyCook() {
  const [tonight, setTonight] = useTonight()
  // orders are fixed once you're cooking, so the steps don't jump around
  const { dishes: live, loading, orders, setOrder, setup } = useTonightDishes(tonight, 0)
  const [dishes, setDishes] = useState<Dish[] | null>(null)
  useEffect(() => {
    if (!dishes && !loading && live) setDishes(live)
  }, [live, loading, dishes])
  if (!dishes) return <div className="cook"><div className="cook-loading skeleton" /></div>
  if (!dishes.length)
    return (
      <div className="page empty">
        <div className="empty-emoji">🍽️</div>
        <h2>No orders yet</h2>
        <p>Plan a dinner for tonight, or let the kids order first.</p>
        <Link className="btn" to="/family">Back to family kitchen</Link>
      </div>
    )
  const clearOrders = () => Promise.all(setup.kids.filter((k) => orders[k.id]).map((k) => setOrder(k.id, null)))
  return <Kitchen dishes={dishes} tonight={tonight} setTonight={setTonight} clearOrders={clearOrders} />
}

type TonightState = ReturnType<typeof useTonight>

function Kitchen({ dishes, tonight, setTonight, clearOrders }: { dishes: Dish[]; tonight: TonightState[0]; setTonight: TonightState[1]; clearOrders: () => Promise<unknown> }) {
  useCookingScreen()
  const nav = useNavigate()
  const { patch } = useRecipeActions()
  const [stage, setStage] = useState<'pull' | 'cook'>(tonight.done.length ? 'cook' : 'pull')
  const [panel, setPanel] = useState<'dishes' | 'steps'>('steps')
  const [leaving, setLeaving] = useState<string | null>(null)
  const [finished, setFinished] = useState(false)
  const now = useNow(tonight.timers.length > 0)

  const line = useMemo(() => scheduleLine(dishes), [dishes])
  const pull = useMemo(() => pullList(dishes), [dishes])
  const gear = useMemo(() => gearList(dishes), [dishes])
  const done = new Set(tonight.done)
  const pulled = new Set(tonight.pulled)
  const left = line.filter((s) => !done.has(s.key))
  const pct = line.length ? Math.round(((line.length - left.length) / line.length) * 100) : 0
  const startAt = left[0]?.at ?? 0

  // a timer that's run out buzzes until you dismiss it
  const ringing = tonight.timers.filter((t) => t.endsAt <= now)
  useEffect(() => {
    if (!ringing.length) return
    navigator.vibrate?.([300, 150, 300])
    beep()
  }, [ringing.length, Math.floor(now / 4000)])

  const togglePull = (key: string) =>
    setTonight((t) => ({ ...t, pulled: t.pulled.includes(key) ? t.pulled.filter((x) => x !== key) : [...t.pulled, key] }))

  function checkStep(key: string) {
    if (leaving) return
    const s = line.find((x) => x.key === key)!
    setLeaving(key)
    navigator.vibrate?.(10)
    setTimeout(() => {
      setTonight((t) => ({
        ...t,
        done: [...t.done, key],
        // "bake for 25 minutes" starts a timer when you tick it off
        timers: s.passive && s.minutes >= 3 ? [...t.timers.filter((x) => x.key !== key), { key, label: /\b(preheat|heat the oven|oven to \d)/i.test(s.text) ? `Oven for ${dishes[s.dish].recipe.title}` : dishes[s.dish].recipe.title, color: dishes[s.dish].color, endsAt: Date.now() + s.minutes * 60000 }] : t.timers,
      }))
      setLeaving(null)
    }, 260)
  }
  const undo = () => setTonight((t) => ({ ...t, done: t.done.slice(0, -1), timers: t.timers.filter((x) => x.key !== t.done[t.done.length - 1]) }))
  const stopTimer = (key: string) => setTonight((t) => ({ ...t, timers: t.timers.filter((x) => x.key !== key) }))

  async function markAllCooked() {
    for (const d of dishes) {
      if (d.kids) continue
      const r = d.recipe
      const keep = r.toTry && (!r.rating || r.rating >= 3)
      await patch(r, { timesCooked: (r.timesCooked ?? 0) + 1, lastCookedAt: new Date().toISOString(), ...(keep ? { toTry: false } : {}) })
    }
    await clearOrders()
    clearTonight()
    setFinished(true)
  }

  const timersBar = tonight.timers.length > 0 && (
    <div className="timers">
      {tonight.timers.map((t) => {
        const secs = Math.max(0, Math.round((t.endsAt - now) / 1000))
        return (
          <button key={t.key} className={`timer${secs === 0 ? ' ring' : ''}`} style={{ ['--dish' as any]: t.color }} onClick={() => stopTimer(t.key)} title="Tap to stop">
            <Icon name="clock" size={15} />
            <span>{t.label}</span>
            <b>{secs === 0 ? 'Ready!' : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`}</b>
          </button>
        )
      })}
    </div>
  )

  return (
    <div className="cook family-cook">
      <header className="cook-bar">
        <button className="round-btn" onClick={() => nav('/family')} aria-label="Back"><Icon name="back" /></button>
        <div className="cook-title">
          <strong>Family kitchen</strong>
          <span>{dishes.length} {dishes.length === 1 ? 'dish' : 'dishes'} · about {clock(lineMinutes(line))} total</span>
        </div>
        <div className="seg stage-tabs">
          <button className={stage === 'pull' ? 'on' : ''} onClick={() => setStage('pull')}>1 · Pull out</button>
          <button className={stage === 'cook' ? 'on' : ''} onClick={() => setStage('cook')}>2 · Cook</button>
        </div>
        {stage === 'cook' && (
          <div className="seg cook-tabs">
            <button className={panel === 'dishes' ? 'on' : ''} onClick={() => setPanel('dishes')}>Dishes</button>
            <button className={panel === 'steps' ? 'on' : ''} onClick={() => setPanel('steps')}>Steps</button>
          </div>
        )}
        {stage === 'cook' && tonight.done.length > 0 && <button className="btn cook-undo" onClick={undo}><Icon name="back" size={16} /> Undo</button>}
      </header>
      <div className="cook-progress"><div style={{ width: `${stage === 'pull' ? (pull.length ? Math.round((pulled.size / (pull.length + gear.length)) * 100) : 0) : pct}%` }} /></div>
      {timersBar}

      {stage === 'pull' ? (
        <div className="pull-body">
          <section className="pull-col">
            <h2>Get out</h2>
            <ul className="pull-list">
              {gear.map((g) => {
                const k = `gear:${g.name}`
                return (
                  <li key={k}>
                    <button className={pulled.has(k) ? 'done' : ''} onClick={() => togglePull(k)}>
                      <span className="tick">{pulled.has(k) && <Icon name="check" size={14} />}</span>
                      <span className="pull-name">{g.name === 'Oven' ? `Turn on the oven${g.detail ? `: ${g.detail}` : ''}` : g.name}</span>
                      <Dots dishes={dishes} which={g.dishes} />
                    </button>
                  </li>
                )
              })}
              {!gear.length && <li className="muted">No special equipment spotted.</li>}
            </ul>
            <h2 className="pull-dishes-h">Tonight</h2>
            <ul className="dish-key">
              {dishes.map((d) => (
                <li key={d.recipe.id}><i style={{ background: d.color }} /> <strong>{d.recipe.title}</strong> <span>for {d.forWho.join(', ')}</span></li>
              ))}
            </ul>
          </section>
          <section className="pull-col pull-ings">
            {SPOTS.map((spot) => {
              const items = pull.filter((p) => p.spot === spot)
              if (!items.length) return null
              return (
                <div key={spot}>
                  <h2>{spot === 'Fridge' ? '🧊 From the fridge' : spot === 'Freezer' ? '❄️ From the freezer' : spot === 'Produce' ? '🥕 Produce' : '🫙 Pantry & spices'}</h2>
                  <ul className="pull-list">
                    {items.map((p) => (
                      <li key={p.key}>
                        <button className={pulled.has(p.key) ? 'done' : ''} onClick={() => togglePull(p.key)}>
                          <span className="tick">{pulled.has(p.key) && <Icon name="check" size={14} />}</span>
                          <span className="pull-name">{p.name}</span>
                          <span className="pull-uses">
                            {p.uses.map((u, j) => (
                              <span key={j}><i style={{ background: dishes[u.dish].color }} />{u.amount || 'some'}</span>
                            ))}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )
            })}
          </section>
          <div className="pull-go">
            <button className="btn btn-primary" onClick={() => setStage('cook')}>Start cooking <Icon name="forward" size={18} /></button>
          </div>
        </div>
      ) : (
        <div className={`cook-body show-${panel === 'dishes' ? 'ingredients' : 'steps'}`}>
          <aside className="cook-ings line-dishes">
            <h2>Dishes</h2>
            <ul>
              {dishes.map((d, i) => {
                const mine = line.filter((s) => s.dish === i)
                const n = mine.filter((s) => done.has(s.key)).length
                return (
                  <li key={d.recipe.id} className="line-dish" style={{ ['--dish' as any]: d.color }}>
                    <strong>{d.recipe.title}</strong>
                    <span>for {d.forWho.join(', ')}</span>
                    <div className="line-bar"><div style={{ width: `${mine.length ? (n / mine.length) * 100 : 100}%` }} /></div>
                    <span className="line-count">{n === mine.length ? 'Ready ✓' : `${n} of ${mine.length} steps`}</span>
                  </li>
                )
              })}
            </ul>
            <p className="muted small">Steps are lined up so the longest dish starts first, and the quick ones fit in while things bake or simmer.</p>
          </aside>

          <section className="cook-steps">
            {left.length === 0 ? (
              <div className="cook-done">
                <div className="empty-emoji">🎉</div>
                {finished ? (
                  <>
                    <h2>Enjoy dinner!</h2>
                    <Link className="btn btn-primary" to="/family">Back to family kitchen</Link>
                  </>
                ) : (
                  <>
                    <h2>Dinner’s ready!</h2>
                    <p className="muted">Mark everything as cooked and clear tonight’s orders.</p>
                    <div className="cook-done-actions">
                      <button className="btn btn-primary" onClick={markAllCooked}><Icon name="check" size={18} /> Mark all as cooked</button>
                      <button className="btn" onClick={() => setTonight((t) => ({ ...t, done: [], timers: [] }))}>Start over</button>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <ol>
                {left.map((s, k) => {
                  const d = dishes[s.dish]
                  const until = s.at - startAt
                  return (
                    <li key={s.key} className={`line-step ${k === 0 ? 'now' : ''} ${leaving === s.key ? 'leaving' : ''}`} style={{ ['--dish' as any]: d.color }}>
                      <button onClick={() => checkStep(s.key)} aria-label={`Done: ${d.recipe.title} step ${s.n}`}>
                        <span className="num">{s.n}</span>
                        <span className="cook-step-text">
                          <span className="line-tag"><i />{d.recipe.title}{k > 0 && until > 0 ? <em> · in about {clock(until)}</em> : null}</span>
                          {s.parts.map((p, j) => (p.amount ? <b key={j} className="step-amt">{p.text}</b> : <span key={j}>{p.text}</span>))}
                          {s.passive && s.minutes >= 3 && <span className="line-wait"><Icon name="clock" size={14} /> {clock(s.minutes)}, hands free. A timer starts when you tick this.</span>}
                        </span>
                        <span className="tick big-tick"><Icon name="check" size={18} /></span>
                      </button>
                    </li>
                  )
                })}
              </ol>
            )}
          </section>
        </div>
      )}
    </div>
  )
}

function Dots({ dishes, which }: { dishes: Dish[]; which: number[] }) {
  return (
    <span className="pull-uses">
      {which.map((i) => <span key={i}><i style={{ background: dishes[i].color }} />{dishes[i].recipe.title.split(/\s+/).slice(0, 2).join(' ')}</span>)}
    </span>
  )
}

function useNow(on: boolean) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!on) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [on])
  return now
}

function beep() {
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)()
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.frequency.value = 880
    g.gain.value = 0.15
    o.connect(g).connect(ctx.destination)
    o.start()
    o.stop(ctx.currentTime + 0.35)
    setTimeout(() => ctx.close(), 600)
  } catch {}
}
