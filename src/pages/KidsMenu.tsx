import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { KidPic } from '../components/KidPic'
import { findItem, grownUpQuestion, type Kid } from '../lib/family'
import { setKidLock } from '../lib/kidLock'
import { useFamilySetup, useKidOrders } from '../lib/useFamily'

/**
 * The kids' side: who's ordering, then one pick from each group (a main, a fruit, a drink…),
 * then "Yes please!". Nothing else in Basil is reachable from here.
 */
export default function KidsMenu() {
  const nav = useNavigate()
  const { setup, ready } = useFamilySetup()
  const cats = setup.categories.filter((c) => c.items.length)
  const { orders, setOrder } = useKidOrders(setup.kids.map((k) => k.id), 8000)
  const [kid, setKid] = useState<Kid | null>(null)
  /** which group they're choosing from; cats.length = looking at their plate */
  const [step, setStep] = useState(0)
  /** group id -> item id ('' = no thanks) */
  const [picks, setPicks] = useState<Record<string, string>>({})
  const [sent, setSent] = useState<Kid | null>(null)
  const [check, setCheck] = useState<{ q: string; a: number } | null>(null)
  const [answer, setAnswer] = useState('')

  useEffect(() => {
    setKidLock(true)
  }, [])
  const start = (k: Kid | null) => { setKid(k); setStep(0); setPicks({}) }
  // only one kid? skip the "who's ordering" step
  useEffect(() => {
    if (setup.kids.length === 1 && !kid && !sent) start(setup.kids[0])
  }, [setup.kids, kid, sent])
  useEffect(() => {
    if (!sent) return
    const t = setTimeout(() => { setSent(null); start(null) }, 3500)
    return () => clearTimeout(t)
  }, [sent])

  const plate = cats.map((c) => picks[c.id]).filter(Boolean).map((id) => findItem(setup.categories, id)!).filter(Boolean)

  function pick(catId: string, itemId: string) {
    navigator.vibrate?.(10)
    setPicks((p) => ({ ...p, [catId]: itemId }))
    setStep((s) => s + 1)
  }
  async function confirm() {
    if (!kid || !plate.length) return
    navigator.vibrate?.(20)
    await setOrder(kid.id, plate.map((i) => i.id))
    setSent(kid)
  }
  function leave() {
    if (Number(answer) !== check?.a) { setAnswer(''); setCheck(grownUpQuestion()); return }
    setKidLock(false)
    nav('/family', { replace: true })
  }

  const cat = kid && step < cats.length ? cats[step] : null

  return (
    <div className="kids">
      <header className="kids-bar">
        <div className="kids-brand"><img src="/icon.svg" alt="" width={34} height={34} /> <span>Kids’ kitchen</span></div>
        <button className="kids-grownup" onClick={() => { setAnswer(''); setCheck(grownUpQuestion()) }}>Grown-ups</button>
      </header>

      {!ready ? (
        <div className="kids-center"><div className="kids-spinner" /></div>
      ) : sent ? (
        <div className="kids-center kids-sent">
          <div className="kids-big-emoji">🎉</div>
          <h1>Order in, {sent.name}!</h1>
          <p>Your plate is on its way.</p>
        </div>
      ) : !setup.kids.length || !cats.length ? (
        <div className="kids-center">
          <div className="kids-big-emoji">🧑‍🍳</div>
          <h1>The kitchen isn’t open yet</h1>
          <p>Ask a grown-up to add your name and your menu.</p>
        </div>
      ) : !kid ? (
        <div className="kids-center">
          <h1>Who’s ordering?</h1>
          <ul className="kids-who">
            {setup.kids.map((k) => {
              const o = orders[k.id]
              return (
                <li key={k.id}>
                  <button onClick={() => start(k)}>
                    <span className="kids-face">{k.emoji}</span>
                    <strong>{k.name}</strong>
                    {o && <span className="kids-has">✓ {o.items.map((id) => findItem(setup.categories, id)?.emoji).join(' ')}</span>}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      ) : cat ? (
        <div className="kids-pick">
          <div className="kids-pick-head">
            {(step > 0 || setup.kids.length > 1) && <button className="kids-back" onClick={() => (step > 0 ? setStep(step - 1) : start(null))} aria-label="Back">‹</button>}
            <h1>{step === 0 && <>{kid.emoji} Hi {kid.name}! </>}Pick a {cat.name.toLowerCase()} {cat.emoji}</h1>
          </div>
          <ol className="kids-steps" aria-label="Your order so far">
            {cats.map((c, i) => <li key={c.id} className={i === step ? 'on' : i < step ? 'done' : ''}>{i < step && picks[c.id] ? findItem(setup.categories, picks[c.id])?.emoji : c.emoji}</li>)}
          </ol>
          <ul className="kids-menu">
            {cat.items.map((it) => (
              <li key={it.id}>
                <button className={picks[cat.id] === it.id ? 'picked' : ''} onClick={() => pick(cat.id, it.id)}>
                  <div className="kids-photo kids-emoji-tile"><KidPic item={it} /></div>
                  <strong>{it.name}</strong>
                </button>
              </li>
            ))}
          </ul>
          <button className="kids-skip" onClick={() => pick(cat.id, '')}>No {cat.name.toLowerCase()}, thanks</button>
        </div>
      ) : (
        <div className="kids-center">
          <h1>Your plate, {kid.name}</h1>
          {plate.length ? (
            <ul className="kids-plate">
              {plate.map((i) => <li key={i.id}><KidPic item={i} className="kids-plate-pic" /><strong>{i.name}</strong></li>)}
            </ul>
          ) : (
            <p>Your plate is empty! Go back and pick something.</p>
          )}
          <div className="kids-confirm-actions kids-plate-actions">
            <button className="kids-no" onClick={() => setStep(0)}>Change it</button>
            <button className="kids-yes" onClick={confirm} disabled={!plate.length}>Yes please!</button>
          </div>
        </div>
      )}

      {check && (
        <div className="sheet-backdrop" onClick={() => setCheck(null)}>
          <form className="picker grownup-check" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); leave() }}>
            <h2>Grown-ups only</h2>
            <p className="muted">What’s {check.q}?</p>
            <input inputMode="numeric" autoFocus value={answer} onChange={(e) => setAnswer(e.target.value.replace(/\D/g, ''))} aria-label="Answer" />
            <div className="cook-edit-actions">
              <button type="button" className="btn" onClick={() => setCheck(null)}>Cancel</button>
              <button className="btn btn-primary">Unlock</button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
