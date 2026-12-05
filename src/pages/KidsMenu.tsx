import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Photo } from '../components/Photo'
import { grownUpQuestion, type Kid } from '../lib/family'
import { setKidLock } from '../lib/kidLock'
import { useFamilySetup, useKidOrders } from '../lib/useFamily'
import { useRecipes } from '../lib/useRecipes'
import type { Recipe } from '../lib/types'

/** The kids' side: who's ordering, then big picture buttons. Nothing else in Basil is reachable from here. */
export default function KidsMenu() {
  const nav = useNavigate()
  const { recipes } = useRecipes()
  const { setup, ready } = useFamilySetup()
  const { orders, setOrder } = useKidOrders(setup.kids.map((k) => k.id), 8000)
  const [kid, setKid] = useState<Kid | null>(null)
  const [choice, setChoice] = useState<Recipe | null>(null)
  const [sent, setSent] = useState<{ kid: Kid; recipe: Recipe } | null>(null)
  const [check, setCheck] = useState<{ q: string; a: number } | null>(null)
  const [answer, setAnswer] = useState('')

  useEffect(() => {
    setKidLock(true)
  }, [])
  // only one kid? skip the "who's ordering" step
  useEffect(() => {
    if (setup.kids.length === 1 && !kid && !sent) setKid(setup.kids[0])
  }, [setup.kids, kid, sent])
  useEffect(() => {
    if (!sent) return
    const t = setTimeout(() => { setSent(null); setKid(null) }, 3500)
    return () => clearTimeout(t)
  }, [sent])

  const byId = new Map((recipes ?? []).map((r) => [r.id, r]))
  const menu = setup.menu.map((id) => byId.get(id)).filter(Boolean) as Recipe[]

  async function confirm() {
    if (!kid || !choice) return
    navigator.vibrate?.(20)
    await setOrder(kid.id, choice.id)
    setSent({ kid, recipe: choice })
    setChoice(null)
  }
  function leave() {
    if (Number(answer) !== check?.a) { setAnswer(''); setCheck(grownUpQuestion()); return }
    setKidLock(false)
    nav('/family', { replace: true })
  }

  return (
    <div className="kids">
      <header className="kids-bar">
        <div className="kids-brand"><img src="/icon.svg" alt="" width={34} height={34} /> <span>What’s for dinner?</span></div>
        <button className="kids-grownup" onClick={() => { setAnswer(''); setCheck(grownUpQuestion()) }}>Grown-ups</button>
      </header>

      {!ready || !recipes ? (
        <div className="kids-center"><div className="kids-spinner" /></div>
      ) : sent ? (
        <div className="kids-center kids-sent">
          <div className="kids-big-emoji">🎉</div>
          <h1>Order in, {sent.kid.name}!</h1>
          <p>{sent.recipe.title} is on its way.</p>
        </div>
      ) : !setup.kids.length || !menu.length ? (
        <div className="kids-center">
          <div className="kids-big-emoji">🧑‍🍳</div>
          <h1>The kitchen isn’t open yet</h1>
          <p>Ask a grown-up to add your name and your favorite meals.</p>
        </div>
      ) : !kid ? (
        <div className="kids-center">
          <h1>Who’s ordering?</h1>
          <ul className="kids-who">
            {setup.kids.map((k) => {
              const o = orders[k.id] && byId.get(orders[k.id].recipeId)
              return (
                <li key={k.id}>
                  <button onClick={() => setKid(k)}>
                    <span className="kids-face">{k.emoji}</span>
                    <strong>{k.name}</strong>
                    {o && <span className="kids-has">✓ {o.title}</span>}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      ) : (
        <div className="kids-pick">
          <div className="kids-pick-head">
            {setup.kids.length > 1 && <button className="kids-back" onClick={() => setKid(null)} aria-label="Back">‹</button>}
            <h1><span>{kid.emoji}</span> Hi {kid.name}! What would you like?</h1>
          </div>
          <ul className="kids-menu">
            {menu.map((r) => (
              <li key={r.id}>
                <button className={orders[kid.id]?.recipeId === r.id ? 'picked' : ''} onClick={() => setChoice(r)}>
                  <div className="kids-photo"><Photo src={r.photoUrl} title={r.title} /></div>
                  <strong>{r.title}</strong>
                  {orders[kid.id]?.recipeId === r.id && <span className="kids-tag">Your pick</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {choice && kid && (
        <div className="sheet-backdrop kids-confirm-wrap" onClick={() => setChoice(null)}>
          <div className="kids-confirm" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Confirm your order">
            <div className="kids-photo"><Photo src={choice.photoUrl} title={choice.title} /></div>
            <h2>{choice.title}?</h2>
            <div className="kids-confirm-actions">
              <button className="kids-no" onClick={() => setChoice(null)}>Go back</button>
              <button className="kids-yes" onClick={confirm}>Yes please!</button>
            </div>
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
