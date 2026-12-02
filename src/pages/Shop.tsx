import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { addDays, parseDay, planRepo } from '../lib/planRepo'
import { aisleFor, AISLES, buildList, listAsText, normalizeName, STORES, type ShopItem, type Store } from '../lib/shopping'
import { usePlan, usePlanStart } from '../lib/usePlan'
import { useRecipes } from '../lib/useRecipes'

type Extra = { key: string; name: string }

/** Small helper: a value kept in the database (kv table), loaded once. */
function useKv<T>(key: string, initial: T): [T, (v: T) => void, boolean] {
  const [value, setValue] = useState<T>(initial)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    setReady(false)
    planRepo.getKv<T>(key).then((v) => {
      setValue(v ?? initial)
      setReady(true)
    }).catch(() => setReady(true))
  }, [key])
  const save = (v: T) => {
    setValue(v)
    planRepo.setKv(key, v).catch(() => {})
  }
  return [value, save, ready]
}

export default function Shop() {
  const [start] = usePlanStart()
  const { recipes } = useRecipes()
  const { entries } = usePlan(start)
  const [prefs, setPrefs] = useKv<Record<string, Store>>('storePrefs', {})
  const [checked, setChecked] = useKv<string[]>(`checked:${start}`, [])
  const [extras, setExtras] = useKv<Extra[]>(`extras:${start}`, [])
  const [store, setStore] = useState<Store>('Albertsons')
  const [newItem, setNewItem] = useState('')
  const [copied, setCopied] = useState(false)
  const [showDone, setShowDone] = useState(false)

  const items: ShopItem[] = useMemo(() => {
    if (!recipes || !entries) return []
    const byId = new Map(recipes.map((r) => [r.id, r]))
    const meals = entries.flatMap((e) => {
      const r = byId.get(e.recipeId)
      return r ? [{ recipe: r, servings: e.servings }] : []
    })
    const built = buildList(meals)
    const custom: ShopItem[] = extras.map((x) => ({ key: x.key, name: x.name, amounts: '', aisle: aisleFor(x.name), staple: false, recipes: [], custom: true }))
    return [...built, ...custom].sort((a, b) => AISLES.indexOf(a.aisle) - AISLES.indexOf(b.aisle) || a.name.localeCompare(b.name))
  }, [recipes, entries, extras])

  const storeOf = (i: ShopItem): Store => prefs[i.key] ?? 'Albertsons'
  const inStore = items.filter((i) => storeOf(i) === store)
  const checkedSet = new Set(checked)
  const toBuy = inStore.filter((i) => !i.staple && !checkedSet.has(i.key))
  const pantry = inStore.filter((i) => i.staple && !checkedSet.has(i.key))
  const done = inStore.filter((i) => checkedSet.has(i.key))
  const counts = Object.fromEntries(STORES.map((s) => [s, items.filter((i) => storeOf(i) === s && !checkedSet.has(i.key) && !i.staple).length]))

  const toggle = (i: ShopItem) => setChecked(checkedSet.has(i.key) ? checked.filter((k) => k !== i.key) : [...checked, i.key])
  const move = (i: ShopItem) => setPrefs({ ...prefs, [i.key]: storeOf(i) === 'Albertsons' ? 'Costco' : 'Albertsons' })
  const removeExtra = (i: ShopItem) => setExtras(extras.filter((x) => x.key !== i.key))

  function addItem(e: React.FormEvent) {
    e.preventDefault()
    const name = newItem.trim()
    if (!name) return
    const key = `extra:${normalizeName(name)}`
    if (!extras.some((x) => x.key === key)) setExtras([...extras, { key, name }])
    if (prefs[key] !== store) setPrefs({ ...prefs, [key]: store })
    setNewItem('')
  }

  const range = `${parseDay(start).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${parseDay(addDays(start, 6)).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`

  if (entries && entries.length === 0 && extras.length === 0)
    return (
      <div className="page">
        <div className="empty">
          <div className="empty-emoji">🛒</div>
          <h2>No meals planned yet</h2>
          <p>Plan a few dinners and your shopping list builds itself.</p>
          <Link to="/plan" className="btn btn-primary"><Icon name="sparkle" size={18} /> Plan my week</Link>
        </div>
      </div>
    )

  return (
    <div className="page shop">
      <header className="plan-head">
        <div>
          <p className="eyebrow">Shopping list · {range}</p>
          <h1>Groceries</h1>
        </div>
        <button
          className="btn"
          onClick={async () => {
            await navigator.clipboard.writeText(listAsText([...toBuy, ...pantry], store))
            setCopied(true)
            setTimeout(() => setCopied(false), 2000)
          }}
        >
          <Icon name={copied ? 'check' : 'copy'} size={18} /> {copied ? 'Copied' : 'Copy list'}
        </button>
      </header>

      <div className="seg store-tabs">
        {STORES.map((s) => (
          <button key={s} className={store === s ? 'on' : ''} onClick={() => setStore(s)}>
            {s} <span className="count-badge">{counts[s]}</span>
          </button>
        ))}
      </div>

      <form className="add-item" onSubmit={addItem}>
        <input value={newItem} onChange={(e) => setNewItem(e.target.value)} placeholder={`Add something to ${store}…`} aria-label="Add an item" />
        <button className="btn btn-primary" disabled={!newItem.trim()}><Icon name="plus" size={18} /></button>
      </form>

      {entries === null || !recipes ? (
        <div className="day-meal skeleton" />
      ) : (
        <>
          <Aisles items={toBuy} checked={checkedSet} onToggle={toggle} onMove={move} onRemove={removeExtra} store={store} />
          {toBuy.length === 0 && <p className="muted center-text">Nothing left to buy at {store}. 🎉</p>}
          {pantry.length > 0 && (
            <section className="aisle pantry">
              <h3>Check your pantry</h3>
              <ItemList items={pantry} checked={checkedSet} onToggle={toggle} onMove={move} onRemove={removeExtra} store={store} />
            </section>
          )}
          {done.length > 0 && (
            <section className="aisle">
              <button className="done-toggle" onClick={() => setShowDone(!showDone)}>
                {showDone ? 'Hide' : 'Show'} {done.length} checked off
              </button>
              {showDone && <ItemList items={done} checked={checkedSet} onToggle={toggle} onMove={move} onRemove={removeExtra} store={store} />}
            </section>
          )}
          <p className="muted plan-tip">Tap <b>→ {store === 'Albertsons' ? 'Costco' : 'Albertsons'}</b> on an item to move it. Basil remembers where you buy it next time.</p>
        </>
      )}
    </div>
  )
}

type ListProps = { items: ShopItem[]; checked: Set<string>; onToggle: (i: ShopItem) => void; onMove: (i: ShopItem) => void; onRemove: (i: ShopItem) => void; store: Store }

function Aisles(props: ListProps) {
  const groups = AISLES.map((a) => [a, props.items.filter((i) => i.aisle === a)] as const).filter(([, l]) => l.length)
  return (
    <>
      {groups.map(([aisle, list]) => (
        <section key={aisle} className="aisle">
          <h3>{aisle}</h3>
          <ItemList {...props} items={list} />
        </section>
      ))}
    </>
  )
}

function ItemList({ items, checked, onToggle, onMove, onRemove, store }: ListProps) {
  const other = store === 'Albertsons' ? 'Costco' : 'Albertsons'
  return (
    <ul className="items">
      {items.map((i) => (
        <li key={i.key} className={checked.has(i.key) ? 'done' : ''}>
          <button className="tick" onClick={() => onToggle(i)} aria-label={`Check off ${i.name}`}>
            {checked.has(i.key) && <Icon name="check" size={16} />}
          </button>
          <div className="item-text" onClick={() => onToggle(i)}>
            <strong>{i.name}</strong>
            <span>{[i.amounts, i.recipes.length > 1 ? `${i.recipes.length} recipes` : i.recipes[0]].filter(Boolean).join(' · ')}</span>
          </div>
          {i.custom && <button className="icon-btn" onClick={() => onRemove(i)} aria-label="Remove"><Icon name="x" size={14} /></button>}
          <button className="move-btn" onClick={() => onMove(i)}>→ {other}</button>
        </li>
      ))}
    </ul>
  )
}
