import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import type { KidCategory, KidItem } from '../lib/family'
import { useFamilySetup } from '../lib/useFamily'
import { newId } from '../lib/types'

/** Where you set up the kids' menu: groups (Main, Fruit, Drink…) of simple items. Separate from your recipes. */
export default function KidsMenuSetup() {
  const { setup, save, ready } = useFamilySetup()
  const cats = setup.categories
  const [editing, setEditing] = useState<{ cat: string; item: KidItem; isNew: boolean } | null>(null)
  const [newCat, setNewCat] = useState('')

  const saveCats = (categories: KidCategory[]) => save({ ...setup, categories })
  const updateCat = (id: string, f: (c: KidCategory) => KidCategory) => saveCats(cats.map((c) => (c.id === id ? f(c) : c)))
  const move = (i: number, d: number) => {
    const next = [...cats]
    const j = i + d
    if (j < 0 || j >= next.length) return
    ;[next[i], next[j]] = [next[j], next[i]]
    saveCats(next)
  }

  function saveItem(item: KidItem) {
    if (!editing) return
    const it = { ...item, name: item.name.trim(), emoji: item.emoji.trim() || '🍽️' }
    if (!it.name) return
    updateCat(editing.cat, (c) => ({ ...c, items: editing.isNew ? [...c.items, it] : c.items.map((x) => (x.id === it.id ? it : x)) }))
    setEditing(null)
  }

  return (
    <div className="page family">
      <header className="edit-head">
        <Link to="/family" className="round-btn" aria-label="Back to family kitchen"><Icon name="back" /></Link>
        <h1>Kids’ menu</h1>
      </header>
      <p className="muted kids-setup-intro">The kids pick one thing from each group, in this order. These are kept separate from your recipes. Tap an item to change it or to add what to grab and how to make it.</p>

      {!ready ? (
        <div className="family-card skeleton" />
      ) : (
        cats.map((c, i) => (
          <section key={c.id} className="family-card kid-cat">
            <div className="kid-cat-head">
              <input className="kid-emoji-input" value={c.emoji} onChange={(e) => updateCat(c.id, (x) => ({ ...x, emoji: e.target.value }))} aria-label="Group emoji" />
              <input className="kid-cat-name" value={c.name} onChange={(e) => updateCat(c.id, (x) => ({ ...x, name: e.target.value }))} aria-label="Group name" />
              <button className="icon-btn big" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move group up" title="Move up"><Icon name="back" size={16} className="rot90" /></button>
              <button className="icon-btn big" onClick={() => move(i, 1)} disabled={i === cats.length - 1} aria-label="Move group down" title="Move down"><Icon name="forward" size={16} className="rot90" /></button>
              <button className="icon-btn big" onClick={() => saveCats(cats.filter((x) => x.id !== c.id))} aria-label={`Remove the ${c.name} group`}><Icon name="trash" size={16} /></button>
            </div>
            <ul className="kid-items">
              {c.items.map((it) => (
                <li key={it.id}>
                  <button className="kid-item" onClick={() => setEditing({ cat: c.id, item: it, isNew: false })}>
                    <span>{it.emoji}</span> {it.name}
                  </button>
                  <button className="icon-btn" onClick={() => updateCat(c.id, (x) => ({ ...x, items: x.items.filter((y) => y.id !== it.id) }))} aria-label={`Remove ${it.name}`}><Icon name="x" size={14} /></button>
                </li>
              ))}
              <li>
                <button className="chip" onClick={() => setEditing({ cat: c.id, item: { id: newId(), name: '', emoji: '', grab: '', steps: '' }, isNew: true })}><Icon name="plus" size={14} /> Add</button>
              </li>
            </ul>
          </section>
        ))
      )}

      <form className="add-kid kid-new-cat" onSubmit={(e) => { e.preventDefault(); if (newCat.trim()) { saveCats([...cats, { id: newId(), name: newCat.trim(), emoji: '🍽️', items: [] }]); setNewCat('') } }}>
        <input value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="Add a group, e.g. Veggie or Treat" aria-label="New group name" />
        <button className="btn" disabled={!newCat.trim()}><Icon name="plus" size={16} /> Add group</button>
      </form>

      {editing && <ItemSheet item={editing.item} isNew={editing.isNew} onSave={saveItem} onClose={() => setEditing(null)} />}
    </div>
  )
}

function ItemSheet({ item, isNew, onSave, onClose }: { item: KidItem; isNew: boolean; onSave: (i: KidItem) => void; onClose: () => void }) {
  const [it, setIt] = useState(item)
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <form className="picker cook-edit-sheet kid-item-sheet" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); onSave(it) }}>
        <div className="picker-head">
          <h2>{isNew ? 'New item' : it.name}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" size={18} /></button>
        </div>
        <div className="kid-item-row">
          <label className="field kid-emoji-field"><span>Picture</span><input value={it.emoji} onChange={(e) => setIt({ ...it, emoji: e.target.value })} placeholder="🥯" /></label>
          <label className="field"><span>Name</span><input value={it.name} onChange={(e) => setIt({ ...it, name: e.target.value })} placeholder="e.g. Bagel" autoFocus={isNew} /></label>
        </div>
        <label className="field"><span>What to grab <em>one per line</em></span>
          <textarea rows={3} value={it.grab ?? ''} onChange={(e) => setIt({ ...it, grab: e.target.value })} placeholder={'1 bagel\ncream cheese'} />
        </label>
        <label className="field"><span>How to make it <em>one step per line, or leave blank</em></span>
          <textarea rows={3} value={it.steps ?? ''} onChange={(e) => setIt({ ...it, steps: e.target.value })} placeholder={'Slice the bagel and toast it.\nSpread with cream cheese.'} />
        </label>
        <p className="muted small">For the picture, tap the box and use your keyboard’s emoji button.</p>
        <div className="cook-edit-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={!it.name.trim()}>Save</button>
        </div>
      </form>
    </div>
  )
}
