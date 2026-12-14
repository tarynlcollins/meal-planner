import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { useKv } from '../lib/useKv'
import { aisleFor, AISLES, STORES, type Store } from '../lib/shopping'
import { addStaples, extraKey, splitItems, STAPLES_KV, type Staple } from '../lib/staples'

/** Regular items Taryn buys most weeks. "Add my staples" on Groceries puts them on the list to check at home. */
export default function Staples() {
  const [staples, setStaples, ready] = useKv<Staple[]>(STAPLES_KV, [])
  // same store memory the Groceries page uses, so a staple lands on the right store's list
  const [prefs, setPrefs] = useKv<Record<string, Store>>('storePrefs', {})
  const [store, setStore] = useState<Store>('Albertsons')
  const [text, setText] = useState('')
  const [removed, setRemoved] = useState<{ item: Staple; at: number } | null>(null)

  function add(e: React.FormEvent) {
    e.preventDefault()
    const names = splitItems(text)
    if (!names.length) return
    setStaples(addStaples(staples, names))
    const p = { ...prefs }
    for (const n of names) p[extraKey(n)] = store
    setPrefs(p)
    setText('')
  }
  const storeOf = (s: Staple): Store => prefs[`extra:${s.key}`] ?? 'Albertsons'
  const move = (s: Staple) => setPrefs({ ...prefs, [`extra:${s.key}`]: storeOf(s) === 'Albertsons' ? 'Costco' : 'Albertsons' })
  function remove(s: Staple) {
    const at = staples.findIndex((x) => x.key === s.key)
    setStaples(staples.filter((x) => x.key !== s.key))
    setRemoved({ item: s, at })
    setTimeout(() => setRemoved((r) => (r?.item.key === s.key ? null : r)), 6000)
  }
  function undo() {
    if (!removed) return
    const next = staples.filter((x) => x.key !== removed.item.key)
    next.splice(removed.at, 0, removed.item)
    setStaples(next)
    setRemoved(null)
  }

  const inStore = staples.filter((s) => storeOf(s) === store)
  const groups = AISLES.map((a) => [a, inStore.filter((s) => aisleFor(s.name) === a).sort((x, y) => x.name.localeCompare(y.name))] as const).filter(([, l]) => l.length)
  const counts = Object.fromEntries(STORES.map((s) => [s, staples.filter((x) => storeOf(x) === s).length]))
  const other = store === 'Albertsons' ? 'Costco' : 'Albertsons'

  return (
    <div className="page shop staples">
      <header className="plan-head">
        <div>
          <p className="eyebrow">Regular items</p>
          <h1>Staples</h1>
        </div>
        <Link to="/shop" className="btn"><Icon name="cart" size={18} /> Groceries</Link>
      </header>
      <p className="muted staples-intro">
        Things you buy most weeks. On Groceries, tap <b>Add my staples</b> and they all go on your list under <b>Check at home</b>.
      </p>

      <div className="seg store-tabs">
        {STORES.map((s) => (
          <button key={s} className={store === s ? 'on' : ''} onClick={() => setStore(s)}>
            {s} <span className="count-badge">{counts[s]}</span>
          </button>
        ))}
      </div>

      <form className="add-item" onSubmit={add}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Add a staple from ${store}…`} aria-label="Add a staple" />
        <button className="btn btn-primary" disabled={!text.trim()} aria-label="Add"><Icon name="plus" size={18} /></button>
      </form>
      <p className="muted small staples-tip">Add a few at once with commas: milk, eggs, bananas</p>

      {ready && staples.length === 0 && (
        <div className="empty">
          <div className="empty-emoji">🥛</div>
          <h2>No staples yet</h2>
          <p>Add the things you buy every week, like milk, eggs and bread.</p>
        </div>
      )}
      {ready && staples.length > 0 && inStore.length === 0 && <p className="muted center-text">No {store} staples yet.</p>}

      {groups.map(([aisle, list]) => (
        <section key={aisle} className="aisle">
          <h3>{aisle}</h3>
          <ul className="items">
            {list.map((s) => (
              <li key={s.key}>
                <div className="item-text"><strong>{s.name}</strong></div>
                <button className="icon-btn" onClick={() => remove(s)} aria-label={`Remove ${s.name} from staples`}><Icon name="x" size={14} /></button>
                <button className="move-btn" onClick={() => move(s)}>→ {other}</button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {removed && (
        <div className="toast" role="status">
          <span>Removed {removed.item.name}</span>
          <button onClick={undo}>Undo</button>
        </div>
      )}
    </div>
  )
}
