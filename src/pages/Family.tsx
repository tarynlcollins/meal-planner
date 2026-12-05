import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { Photo } from '../components/Photo'
import { KID_EMOJI, type Kid } from '../lib/family'
import { setKidLock } from '../lib/kidLock'
import { newId, type Recipe } from '../lib/types'
import { useTonight, useTonightDishes } from '../lib/useFamily'
import { RecipePicker } from './Plan'

export default function Family() {
  const nav = useNavigate()
  const [tonight, setTonight] = useTonight()
  const { dishes, loading, planned, orders, setOrder, setup, saveSetup, recipes } = useTonightDishes(tonight)
  const { kids, menu } = setup
  const [picking, setPicking] = useState<'menu' | 'tonight' | null>(null)
  const [newKid, setNewKid] = useState('')
  const [copied, setCopied] = useState(false)

  const byId = new Map((recipes ?? []).map((r) => [r.id, r]))
  const menuRecipes = menu.map((id) => byId.get(id)).filter(Boolean) as Recipe[]
  const plannedRecipe = planned ? byId.get(planned.recipeId) : undefined

  function addKid() {
    const name = newKid.trim()
    if (!name) return
    const used = new Set(kids.map((k) => k.emoji))
    const emoji = KID_EMOJI.find((e) => !used.has(e)) ?? KID_EMOJI[kids.length % KID_EMOJI.length]
    saveSetup({ ...setup, kids: [...kids, { id: newId(), name, emoji }] })
    setNewKid('')
  }
  const nextEmoji = (k: Kid) => KID_EMOJI[(KID_EMOJI.indexOf(k.emoji) + 1) % KID_EMOJI.length]

  function handToKids() {
    setKidLock(true)
    nav('/kids')
  }
  const kidsLink = `${location.origin}/kids`

  return (
    <div className="page family">
      <header className="plan-head">
        <div>
          <p className="eyebrow">Family kitchen</p>
          <h1>Tonight’s orders</h1>
        </div>
      </header>

      <div className="plan-actions">
        <button className="btn btn-primary" disabled={!dishes?.length} onClick={() => nav('/family/cook')}>
          <Icon name="chef" size={18} /> Start family cooking
        </button>
        <button className="btn" onClick={handToKids} disabled={!menu.length}><Icon name="users" size={18} /> Hand to kids</button>
      </div>

      <section className="family-card">
        {loading ? (
          <div className="day-meal skeleton" />
        ) : (
          <ul className="orders">
            {plannedRecipe && (
              <OrderRow recipe={plannedRecipe} who="You" emoji="🧑‍🍳" skipped={tonight.skip.includes(plannedRecipe.id)}
                note="Your planned dinner"
                onToggle={() => setTonight((t) => ({ ...t, skip: t.skip.includes(plannedRecipe.id) ? t.skip.filter((x) => x !== plannedRecipe.id) : [...t.skip, plannedRecipe.id] }))} />
            )}
            {kids.map((k) => {
              const r = orders[k.id] && byId.get(orders[k.id].recipeId)
              return r ? (
                <OrderRow key={k.id} recipe={r} who={k.name} emoji={k.emoji} onToggle={() => setOrder(k.id, null)} />
              ) : (
                <li key={k.id} className="order waiting">
                  <span className="kid-face">{k.emoji}</span>
                  <div><strong>{k.name}</strong><span>Hasn’t ordered yet</span></div>
                </li>
              )
            })}
            {tonight.extra.map((id) => byId.get(id)).filter(Boolean).map((r) => (
              <OrderRow key={r!.id} recipe={r!} who="Extra dish" emoji="➕" onToggle={() => setTonight((t) => ({ ...t, extra: t.extra.filter((x) => x !== r!.id) }))} />
            ))}
            {!plannedRecipe && !kids.length && !tonight.extra.length && (
              <li className="order waiting"><span className="kid-face">🍽️</span><div><strong>Nothing yet</strong><span>Nothing is planned for tonight. Add the kids below, or add a dish.</span></div></li>
            )}
          </ul>
        )}
        <button className="chip add-dish" onClick={() => setPicking('tonight')}><Icon name="plus" size={14} /> Add a dish for tonight</button>
        {dishes && dishes.length > 0 && <p className="muted small">Orders show up here on their own as the kids pick. The same meal ordered twice is cooked once.</p>}
      </section>

      <h2 className="family-h2">The kids</h2>
      <section className="family-card">
        <ul className="kid-list">
          {kids.map((k) => (
            <li key={k.id}>
              <button className="kid-face" onClick={() => saveSetup({ ...setup, kids: kids.map((x) => (x.id === k.id ? { ...x, emoji: nextEmoji(x) } : x)) })} title="Tap to change the animal" aria-label={`Change ${k.name}'s animal`}>{k.emoji}</button>
              <strong>{k.name}</strong>
              <button className="icon-btn big" onClick={() => saveSetup({ ...setup, kids: kids.filter((x) => x.id !== k.id) })} aria-label={`Remove ${k.name}`}><Icon name="x" size={18} /></button>
            </li>
          ))}
        </ul>
        <form className="add-kid" onSubmit={(e) => { e.preventDefault(); addKid() }}>
          <input value={newKid} onChange={(e) => setNewKid(e.target.value)} placeholder="Add a name, e.g. Emma" aria-label="Kid's name" />
          <button className="btn" disabled={!newKid.trim()}><Icon name="plus" size={16} /> Add</button>
        </form>
      </section>

      <h2 className="family-h2">Kids’ menu <span className="muted">their regular meals</span></h2>
      <section className="family-card">
        {menuRecipes.length ? (
          <ul className="menu-grid">
            {menuRecipes.map((r) => (
              <li key={r.id}>
                <div className="menu-thumb"><Photo src={r.photoUrl} title={r.title} /></div>
                <span>{r.title}</span>
                <button className="icon-btn big" onClick={() => saveSetup({ ...setup, menu: menu.filter((x) => x !== r.id) })} aria-label={`Take ${r.title} off the kids' menu`}><Icon name="x" size={16} /></button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">Pick the meals the kids usually have. They’ll see these as big picture buttons.</p>
        )}
        <div className="family-row">
          <button className="chip" onClick={() => setPicking('menu')}><Icon name="plus" size={14} /> Add from my recipes</button>
          <Link className="chip" to="/add"><Icon name="link" size={14} /> Add a new recipe</Link>
        </div>
      </section>

      <h2 className="family-h2">On another phone or tablet</h2>
      <section className="family-card">
        <p className="muted">Open this link on the kids’ device and sign in once with your Basil login. After that it only shows the kids’ menu.</p>
        <div className="family-row">
          <code className="kids-link">{kidsLink}</code>
          <button className="chip" onClick={() => navigator.clipboard?.writeText(kidsLink).then(() => setCopied(true))}><Icon name={copied ? 'check' : 'copy'} size={14} /> {copied ? 'Copied' : 'Copy link'}</button>
        </div>
      </section>

      {picking && (
        <RecipePicker
          recipes={(recipes ?? []).filter((r) => (picking === 'menu' ? !menu.includes(r.id) : true))}
          onClose={() => setPicking(null)}
          onPick={(r) => {
            if (picking === 'menu') saveSetup({ ...setup, menu: [...menu, r.id] })
            else setTonight((t) => ({ ...t, extra: t.extra.includes(r.id) ? t.extra : [...t.extra, r.id], skip: t.skip.filter((x) => x !== r.id) }))
            setPicking(null)
          }}
        />
      )}
    </div>
  )
}

function OrderRow({ recipe, who, emoji, note, skipped, onToggle }: { recipe: Recipe; who: string; emoji: string; note?: string; skipped?: boolean; onToggle: () => void }) {
  return (
    <li className={`order${skipped ? ' skipped' : ''}`}>
      <span className="kid-face">{emoji}</span>
      <div className="day-thumb"><Photo src={recipe.photoUrl} title={recipe.title} /></div>
      <div>
        <strong>{recipe.title}</strong>
        <span>{who}{note ? ` · ${note}` : ''}{skipped ? ' · not tonight' : ''}</span>
      </div>
      {skipped ? (
        <button className="chip" onClick={onToggle}>Put back</button>
      ) : (
        <button className="icon-btn big" onClick={onToggle} aria-label={`Take ${recipe.title} off tonight`}><Icon name="x" size={18} /></button>
      )}
    </li>
  )
}
