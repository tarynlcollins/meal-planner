import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { useKv } from '../lib/useKv'
import { addDays, parseDay, planRepo, today } from '../lib/planRepo'
import { aisleFor, AISLES, listAsText, normalizeName, shoppingList, STORES, type HiddenItem, type ListRules, type ShopItem, type Store } from '../lib/shopping'
import { usePlan, usePlanStart } from '../lib/usePlan'
import { useRecipeActions, useRecipes } from '../lib/useRecipes'
import type { Recipe } from '../lib/types'
import { addExtras, mealId, tick, untick, type Tick } from '../lib/shopState'
import { useShopState } from '../lib/useShopState'
import { planStaples, staplesNote, STAPLES_KV, type Staple } from '../lib/staples'

/** Items added by voice through Alexa (see api/_alexa/intents/shopping.ts). Not tied to a week. */
type VoiceExtra = { key: string; name: string; addedAt: string; doneOn?: string }

export default function Shop() {
  const [start] = usePlanStart()
  const { recipes } = useRecipes()
  const { entries } = usePlan(start)
  const [prefs, setPrefs] = useKv<Record<string, Store>>('storePrefs', {})
  // typed items and ticks: one list that carries on from day to day
  const { state: shop, update: updateShop, offline } = useShopState()
  const extras = shop?.extras ?? []
  const ticks = shop?.checked ?? {}
  // items to look for at home before ordering: item key -> day flagged
  const [flags, setFlags] = useKv<Record<string, string>>('checkAtHome', {})
  const [voiceAll, setVoiceLocal] = useKv<VoiceExtra[]>('voiceExtras', [])
  const day = today()
  // bought on an earlier day -> gone from the list
  const voice = voiceAll.filter((v) => !v.doneOn || v.doneOn >= day)
  /** Change voice items starting from the latest saved copy, so an item Alexa just added isn't lost. */
  async function updateVoice(change: (list: VoiceExtra[]) => VoiceExtra[]) {
    const latest = (await planRepo.getKv<VoiceExtra[]>('voiceExtras').catch(() => undefined)) ?? voiceAll
    const monthAgo = addDays(day, -30)
    setVoiceLocal(change(latest).filter((v) => !v.doneOn || v.doneOn >= monthAgo))
  }
  const [lastChecked, setLastChecked] = useState<{ item: ShopItem; before?: Tick } | null>(null)
  const { patch } = useRecipeActions()
  const [store, setStore] = useState<Store>('Albertsons')
  const [newItem, setNewItem] = useState('')
  const [copied, setCopied] = useState(false)
  const [showDone, setShowDone] = useState(true)
  const [rules, setRules] = useKv<ListRules>('listRules', {})
  const [editing, setEditing] = useState<ShopItem | null>(null)
  const [showHidden, setShowHidden] = useState(false)
  const [staples] = useKv<Staple[]>(STAPLES_KV, [])
  const [note, setNote] = useState<string | null>(null)

  const { items, hidden, stillNeeded } = useMemo((): { items: ShopItem[]; hidden: HiddenItem[]; stillNeeded: Set<string> } => {
    if (!recipes || !entries || !shop) return { items: [], hidden: [], stillNeeded: new Set() }
    const byId = new Map(recipes.map((r) => [r.id, r]))
    const meals = entries.flatMap((e) => {
      const r = byId.get(e.recipeId)
      return r ? [{ id: mealId(e), recipe: r, servings: e.servings }] : []
    })
    const everything = shoppingList(meals, rules)
    // bought for one dinner, then another dinner needs it too -> back on the list, for that dinner only
    const needed = shoppingList(meals, rules, (key, meal) => !!ticks[key]?.meals.includes(meal)).items
    const stillNeeded = new Set(needed.map((i) => i.key))
    const built = { items: [...needed, ...everything.items.filter((i) => !stillNeeded.has(i.key))], hidden: everything.hidden }
    const custom: ShopItem[] = extras.map((x) => ({ key: x.key, name: x.name, amounts: '', aisle: aisleFor(x.name), staple: false, recipes: [], custom: true }))
    // voice items join the list like typed ones; anything already on it shows once
    const onList = new Set([...built.items.map((i) => `extra:${i.key}`), ...custom.map((i) => i.key)])
    const spoken: ShopItem[] = voice
      .filter((v) => !onList.has(v.key))
      .map((v) => ({ key: v.key, name: v.name, amounts: '', aisle: aisleFor(v.name), staple: false, recipes: [], custom: true, voice: true }))
    return {
      items: [...built.items, ...custom, ...spoken].sort((a, b) => AISLES.indexOf(a.aisle) - AISLES.indexOf(b.aisle) || a.name.localeCompare(b.name)),
      hidden: built.hidden,
      stillNeeded,
    }
  }, [recipes, entries, shop, rules, voiceAll])

  // item key -> the day it was ticked off
  const checked: Record<string, string> = {
    ...Object.fromEntries(Object.entries(ticks).filter(([k]) => !stillNeeded.has(k)).map(([k, t]) => [k, t.day])),
    ...Object.fromEntries(voice.filter((v) => v.doneOn).map((v) => [v.key, v.doneOn as string])),
  }

  function rename(i: ShopItem, to: string) {
    const from = i.renamedFrom ?? i.key
    const renames = { ...rules.renames }
    if (!to.trim() || normalizeName(to) === from) delete renames[from]
    else renames[from] = to.trim()
    // keep the store choice with the new name
    const newKey = to.trim() ? normalizeName(to) : from
    if (prefs[i.key] && !prefs[newKey]) setPrefs({ ...prefs, [newKey]: prefs[i.key] })
    setRules({ ...rules, renames })
  }
  function skipFor(i: ShopItem, recipeId: string) {
    const key = i.renamedFrom ?? i.key
    const list = rules.skips?.[recipeId] ?? []
    setRules({ ...rules, skips: { ...rules.skips, [recipeId]: [...new Set([...list, key])] } })
  }
  function neverList(i: ShopItem) {
    setRules({ ...rules, never: [...new Set([...(rules.never ?? []), i.key])] })
  }
  function unhide(h: HiddenItem) {
    if (h.recipe) {
      const list = (rules.skips?.[h.recipe.id] ?? []).filter((k) => k !== h.key)
      setRules({ ...rules, skips: { ...rules.skips, [h.recipe.id]: list } })
    } else setRules({ ...rules, never: (rules.never ?? []).filter((k) => k !== h.key) })
  }

  const storeOf = (i: ShopItem): Store => prefs[i.key] ?? 'Albertsons'
  const inStore = items.filter((i) => storeOf(i) === store)
  const checkedSet = new Set(Object.keys(checked))
  const toBuy = inStore.filter((i) => !i.staple && !checkedSet.has(i.key))
  const pantry = inStore.filter((i) => i.staple && !checkedSet.has(i.key))
  const done = inStore.filter((i) => checked[i.key] === day)
  const toCheck = inStore.filter((i) => flags[i.key] && !checkedSet.has(i.key))
  const flagged = new Set(Object.keys(flags))
  const counts = Object.fromEntries(STORES.map((s) => [s, items.filter((i) => storeOf(i) === s && !checkedSet.has(i.key) && !i.staple).length]))

  function toggleFlag(i: ShopItem) {
    const next = { ...flags }
    if (next[i.key]) delete next[i.key]
    else next[i.key] = today()
    setFlags(next)
  }
  function toggle(i: ShopItem) {
    // ticked off -> no longer needs checking
    if (flags[i.key] && !checked[i.key]) {
      const f = { ...flags }
      delete f[i.key]
      setFlags(f)
    }
    if (i.voice) {
      const done = !checked[i.key]
      updateVoice((list) => list.map((v) => (v.key === i.key ? { ...v, doneOn: done ? day : undefined } : v)))
      setLastChecked(done ? { item: i } : null)
      return
    }
    if (checked[i.key]) {
      // straight after ticking: put it back exactly as it was
      const before = lastChecked?.item.key === i.key ? lastChecked.before : undefined
      updateShop((s) => untick(s, i.key, before))
      if (lastChecked?.item.key === i.key) setLastChecked(null)
    } else {
      updateShop((s) => tick(s, i.key, day, i.meals))
      setLastChecked({ item: i, before: ticks[i.key] })
    }
  }
  useEffect(() => {
    if (!lastChecked) return
    const t = setTimeout(() => setLastChecked(null), 6000)
    return () => clearTimeout(t)
  }, [lastChecked])

  // optional: make the same change in the recipes themselves
  const recipeById = new Map((recipes ?? []).map((r) => [r.id, r]))
  function renameInRecipes(i: ShopItem, to: string) {
    const from = i.renamedFrom ?? i.key
    for (const { id } of i.recipes) {
      const r = recipeById.get(id)
      if (!r) continue
      const ingredients = r.ingredients.map((g) =>
        normalizeName(g.name) === from ? { ...g, name: to, raw: g.raw.replace(new RegExp(g.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), to) } : g,
      )
      patch(r, { ingredients })
    }
  }
  function removeFromRecipe(i: ShopItem, recipeId: string) {
    const from = i.renamedFrom ?? i.key
    const r: Recipe | undefined = recipeById.get(recipeId)
    if (r) patch(r, { ingredients: r.ingredients.filter((g) => normalizeName(g.name) !== from) })
  }
  const move = (i: ShopItem) => setPrefs({ ...prefs, [i.key]: storeOf(i) === 'Albertsons' ? 'Costco' : 'Albertsons' })
  const removeExtra = (i: ShopItem) =>
    i.voice ? updateVoice((list) => list.filter((v) => v.key !== i.key)) : updateShop((s) => ({ ...untick(s, i.key), extras: s.extras.filter((x) => x.key !== i.key) }))

  function addItem(e: React.FormEvent) {
    e.preventDefault()
    const name = newItem.trim()
    if (!name) return
    const key = `extra:${normalizeName(name)}`
    // already waiting on the list -> leave it; bought before -> it comes back
    if (!extras.some((x) => x.key === key) || checked[key]) updateShop((s) => addExtras(s, [{ key, name }]))
    if (prefs[key] !== store) setPrefs({ ...prefs, [key]: store })
    setNewItem('')
  }

  /** Put every staple on the list, flagged "check at home". Nothing is added twice. */
  function addMyStaples() {
    const plan = planStaples(staples, items, checked, flagged, day)
    if (plan.add.length || plan.untick.length) updateShop((s) => addExtras(plan.untick.reduce((x, k) => untick(x, k), s), plan.add))
    if (plan.flag.length) setFlags({ ...flags, ...Object.fromEntries(plan.flag.map((k) => [k, day])) })
    setLastChecked(null)
    setNote(staplesNote(plan))
  }
  useEffect(() => {
    if (!note) return
    const t = setTimeout(() => setNote(null), 4000)
    return () => clearTimeout(t)
  }, [note])
  const staplesButton = staples.length > 0 ? (
    <button className="btn staples-btn" onClick={addMyStaples} disabled={!shop}><Icon name="leaf" size={17} /> Add my staples ({staples.length})</button>
  ) : (
    <Link to="/staples" className="btn staples-btn"><Icon name="list" size={17} /> Set up staples</Link>
  )

  const range = `${parseDay(start).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${parseDay(addDays(start, 6)).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`

  if (entries && shop && entries.length === 0 && extras.every((x) => checked[x.key] && checked[x.key] !== day) && voice.length === 0)
    return (
      <div className="page">
        <div className="empty">
          <div className="empty-emoji">🛒</div>
          <h2>No meals planned yet</h2>
          <p>Plan a few dinners and your shopping list builds itself.</p>
          <Link to="/" className="btn btn-primary"><Icon name="sparkle" size={18} /> Plan my week</Link>
          {staples.length > 0 && <p><button className="btn staples-btn" onClick={addMyStaples}><Icon name="leaf" size={17} /> Or just add my staples ({staples.length})</button></p>}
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
        <button className="btn btn-primary" disabled={!newItem.trim() || !shop}><Icon name="plus" size={18} /></button>
      </form>
      <div>
        {staplesButton}
        {staples.length > 0 && <Link to="/staples" className="staples-link">Edit staples</Link>}
      </div>

      {offline && <p className="error">{shop ? 'No connection. Your changes will save when it’s back, so keep Basil open.' : 'Couldn’t load your list. Trying again…'}</p>}
      {entries === null || !recipes || !shop ? (
        <div className="day-meal skeleton" />
      ) : (
        <>
          {toCheck.length > 0 && (
            <section className="aisle check-home">
              <h3><Icon name="leaf" size={15} fill /> Check at home ({toCheck.length})</h3>
              <ul className="items">
                {toCheck.map((i) => (
                  <li key={i.key}>
                    <div className="item-text"><strong>{i.amounts && <span className="item-amt">{i.amounts}</span>}{i.name}</strong>{i.recipes.length > 0 && <span className="item-recipes">{i.recipes.length > 1 ? i.recipes.map((r) => `• ${r.title}`).join('\n') : i.recipes[0].title}</span>}</div>
                    <button className="move-btn have-btn" onClick={() => toggle(i)}>Have it</button>
                    <button className="move-btn need-btn" onClick={() => toggleFlag(i)}>Need it</button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <Aisles items={toBuy} checked={checkedSet} flagged={flagged} onFlag={toggleFlag} onToggle={toggle} onMove={move} onRemove={removeExtra} onEdit={setEditing} store={store} />
          {toBuy.length === 0 && <p className="muted center-text">Nothing left to buy at {store}. 🎉</p>}
          {pantry.length > 0 && (
            <section className="aisle pantry">
              <h3>Check your pantry</h3>
              <ItemList items={pantry} checked={checkedSet} flagged={flagged} onFlag={toggleFlag} onToggle={toggle} onMove={move} onRemove={removeExtra} onEdit={setEditing} store={store} />
            </section>
          )}
          {done.length > 0 && (
            <section className="aisle">
              <button className="done-toggle" onClick={() => setShowDone(!showDone)}>
                {showDone ? 'Hide' : 'Show'} shopped today ({done.length})
              </button>
              {showDone && <ItemList items={done} checked={checkedSet} flagged={flagged} onFlag={toggleFlag} onToggle={toggle} onMove={move} onRemove={removeExtra} onEdit={setEditing} store={store} />}
            </section>
          )}
          {hidden.length > 0 && (
            <section className="aisle">
              <button className="done-toggle" onClick={() => setShowHidden(!showHidden)}>
                {showHidden ? 'Hide' : 'Show'} {hidden.length} left off
              </button>
              {showHidden && (
                <ul className="items">
                  {hidden.map((h) => (
                    <li key={(h.recipe?.id ?? '') + h.key}>
                      <div className="item-text">
                        <strong>{h.name}</strong>
                        <span>{h.recipe ? `Left off for ${h.recipe.title}` : 'Never on my list'}</span>
                      </div>
                      <button className="move-btn" onClick={() => unhide(h)}>Put back</button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
          <p className="muted plan-tip">Tap <b>→ {store === 'Albertsons' ? 'Costco' : 'Albertsons'}</b> on an item to move it. Basil remembers where you buy it next time. Tap the pencil to rename an item or leave it off.</p>
        </>
      )}
      {note && !lastChecked && !editing && (
        <div className="toast" role="status"><span><Icon name="leaf" size={16} /> {note}</span></div>
      )}
      {lastChecked && !editing && (
        <div className="toast" role="status">
          <span><Icon name="check" size={16} /> {lastChecked.item.name}</span>
          <button onClick={() => toggle(lastChecked.item)}>Undo</button>
        </div>
      )}
      {editing && (
        <EditItem
          item={editing}
          onClose={() => setEditing(null)}
          onRename={(to, alsoRecipe) => { if (alsoRecipe) renameInRecipes(editing, to); rename(editing, to); setEditing(null) }}
          onSkip={(id, alsoRecipe) => { if (alsoRecipe) removeFromRecipe(editing, id); else skipFor(editing, id); setEditing(null) }}
          onNever={() => { neverList(editing); setEditing(null) }}
        />
      )}
    </div>
  )
}

type Pending = { kind: 'rename'; to: string } | { kind: 'skip'; recipeId: string; title: string }

function EditItem({ item, onClose, onRename, onSkip, onNever }: { item: ShopItem; onClose: () => void; onRename: (to: string, alsoRecipe: boolean) => void; onSkip: (recipeId: string, alsoRecipe: boolean) => void; onNever: () => void }) {
  const [name, setName] = useState(item.name)
  const [pending, setPending] = useState<Pending | null>(null)
  const titles = item.recipes.map((r) => r.title)
  const recipeWord = titles.length === 1 ? `“${titles[0]}”` : `all ${titles.length} recipes`
  const finish = (alsoRecipe: boolean) => {
    if (!pending) return
    if (pending.kind === 'rename') onRename(pending.to, alsoRecipe)
    else onSkip(pending.recipeId, alsoRecipe)
  }
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="picker edit-item" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Change ${item.name}`}>
        <div className="picker-head">
          <h2>{item.name}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" size={18} /></button>
        </div>
        {pending ? (
          <div className="confirm-recipe">
            <p>
              {pending.kind === 'rename'
                ? <>Also change it to <b>{pending.to}</b> in {recipeWord}?</>
                : <>Also take <b>{item.name}</b> out of “{pending.title}”?</>}
            </p>
            <button className="btn btn-primary" onClick={() => finish(true)}>Yes, change the recipe too</button>
            <button className="btn" onClick={() => finish(false)}>No, just the shopping list</button>
          </div>
        ) : (
          <>
            {item.renamedFrom && <p className="muted">The recipe calls it “{item.renamedFrom}”.</p>}
            <form className="add-item" onSubmit={(e) => { e.preventDefault(); if (name.trim()) item.recipes.length ? setPending({ kind: 'rename', to: name.trim() }) : onRename(name, false) }}>
              <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Call it" autoFocus />
              <button className="btn btn-primary" disabled={!name.trim()}>Rename</button>
            </form>
            <p className="muted small">For example, “red pepper crema” → “Sour cream”.</p>
            {item.recipes.length > 0 && (
              <div className="leave-off">
                <h3>Leave it off the list</h3>
                {item.recipes.map((r) => (
                  <button key={r.id} className="btn" onClick={() => setPending({ kind: 'skip', recipeId: r.id, title: r.title })}>For {r.title}</button>
                ))}
                <button className="btn" onClick={onNever}>Always, for every recipe</button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

type ListProps = { items: ShopItem[]; checked: Set<string>; flagged: Set<string>; onFlag: (i: ShopItem) => void; onToggle: (i: ShopItem) => void; onMove: (i: ShopItem) => void; onRemove: (i: ShopItem) => void; onEdit: (i: ShopItem) => void; store: Store }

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

function ItemList({ items, checked, flagged, onFlag, onToggle, onMove, onRemove, onEdit, store }: ListProps) {
  const other = store === 'Albertsons' ? 'Costco' : 'Albertsons'
  return (
    <ul className="items">
      {items.map((i) => (
        <li key={i.key} className={checked.has(i.key) ? 'done' : ''}>
          <button className="tick" onClick={() => onToggle(i)} aria-label={`Check off ${i.name}`}>
            {checked.has(i.key) && <Icon name="check" size={16} />}
          </button>
          <div className="item-text" onClick={() => onToggle(i)}>
            <strong>{i.amounts && <span className="item-amt">{i.amounts}</span>}{i.name}</strong>
            {i.voice && <span className="voice-tag">Added with Alexa</span>}
            {i.recipes.length > 0 && <span className="item-recipes">{i.recipes.length > 1 ? i.recipes.map((r) => `• ${r.title}`).join('\n') : i.recipes[0].title}</span>}
          </div>
          {i.custom
            ? <button className="icon-btn" onClick={() => onRemove(i)} aria-label="Remove"><Icon name="x" size={14} /></button>
            : <button className="icon-btn" onClick={() => onEdit(i)} aria-label={`Rename or leave off ${i.name}`}><Icon name="edit" size={15} /></button>}
          {!checked.has(i.key) && (
            <button
              className={`icon-btn leaf-btn${flagged.has(i.key) ? ' on' : ''}`}
              onClick={() => onFlag(i)}
              aria-pressed={flagged.has(i.key)}
              aria-label={flagged.has(i.key) ? `Don't need to check ${i.name} at home` : `Check at home for ${i.name}`}
              title="Check at home"
            >
              <Icon name="leaf" size={16} fill={flagged.has(i.key)} />
            </button>
          )}
          <button className="move-btn" onClick={() => onMove(i)}>→ {other}</button>
        </li>
      ))}
    </ul>
  )
}
