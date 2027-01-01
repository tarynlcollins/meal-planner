/**
 * What Taryn has done to the shopping list: items she typed in, and what is ticked off.
 * There is ONE list (kv 'shopList'), not one per week. It used to be filed under the first day
 * of the week on screen, so the list came up blank whenever that day rolled forward.
 */
import { addDays, type PlanEntry } from './planRepo'

export const SHOP_LIST_KV = 'shopList'

export type Extra = { key: string; name: string }
/** `meals`: the planned dinners it was bought for, so the same ingredient in a later dinner still shows up. */
export type Tick = { day: string; meals: string[] }
export interface ShopState {
  extras: Extra[]
  checked: Record<string, Tick>
}
export type KvRow = { key: string; value: unknown; updatedAt: string }

/** One planned dinner. Swapping in another recipe makes it a different one. */
export const mealId = (e: Pick<PlanEntry, 'id' | 'recipeId'>) => `${e.id}:${e.recipeId}`

export function tick(s: ShopState, key: string, day: string, meals: string[] = []): ShopState {
  const before = s.checked[key]?.meals ?? []
  return { ...s, checked: { ...s.checked, [key]: { day, meals: [...new Set([...before, ...meals])] } } }
}

/** `to` puts back an earlier tick (for Undo); without it the item is simply not ticked. */
export function untick(s: ShopState, key: string, to?: Tick): ShopState {
  const checked = { ...s.checked }
  if (to) checked[key] = to
  else delete checked[key]
  return { ...s, checked }
}

/** Add typed items. One bought on an earlier trip comes back unticked. */
export function addExtras(s: ShopState, items: Extra[]): ShopState {
  const extras = [...s.extras]
  const checked = { ...s.checked }
  for (const i of items) {
    if (!extras.some((x) => x.key === i.key)) extras.push(i)
    delete checked[i.key]
  }
  return { extras, checked }
}

/** Forget things bought long ago, so the saved list doesn't grow forever. */
export function tidy(s: ShopState, today: string): ShopState {
  const cutoff = addDays(today, -60)
  const old = new Set(Object.entries(s.checked).filter(([, t]) => t.day < cutoff).map(([k]) => k))
  if (!old.size) return s
  return {
    extras: s.extras.filter((x) => !old.has(x.key)),
    checked: Object.fromEntries(Object.entries(s.checked).filter(([k]) => !old.has(k))),
  }
}

/** Old lists touched since here are brought over: covers the list that vanished on New Year's Eve 2026. */
const LEGACY_SINCE = '2026-12-29T08:00:00Z'

/**
 * Builds the one list out of the old per-week ones ('extras:<day>' and 'checked:<day>').
 * Later lists win where they disagree about a typed item. The old rows are only read, never changed.
 */
export function fromLegacy(rows: KvRow[], plan: PlanEntry[], since = LEGACY_SINCE): ShopState {
  const lists = new Map<string, { extras: Extra[]; checked: Record<string, string>; touched: number }>()
  for (const r of rows) {
    const [kind, start] = r.key.split(':')
    if (!start || (kind !== 'extras' && kind !== 'checked')) continue
    const l = lists.get(start) ?? { extras: [], checked: {}, touched: 0 }
    if (kind === 'extras') l.extras = (r.value as Extra[]) ?? []
    // the oldest lists stored a plain array of keys
    else l.checked = Array.isArray(r.value) ? Object.fromEntries(r.value.map((k: string) => [k, start])) : ((r.value as Record<string, string>) ?? {})
    l.touched = Math.max(l.touched, Date.parse(r.updatedAt))
    lists.set(start, l)
  }
  const all = [...lists].sort((a, b) => a[1].touched - b[1].touched)
  const newest = all.at(-1)?.[1].touched ?? 0
  const cutoff = Math.min(Date.parse(since), newest)

  let s: ShopState = { extras: [], checked: {} }
  for (const [start, l] of all) {
    if (l.touched < cutoff) continue
    s = addExtras(s, l.extras)
    const end = addDays(start, 6)
    const meals = plan.filter((e) => e.day >= start && e.day <= end).map(mealId)
    for (const [key, day] of Object.entries(l.checked)) s = tick(s, key, day || start, key.startsWith('extra:') ? [] : meals)
  }
  return s
}
