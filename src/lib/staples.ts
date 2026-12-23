/**
 * Staples: Taryn's list of regular items (milk, eggs, bread…). One button on
 * the Groceries page puts them all on this week's list as "check at home" items.
 */
import { normalizeName } from './shopping.js'

export type Staple = { key: string; name: string }
export const STAPLES_KV = 'staples'

/** The key a typed (or staple) item uses on the shopping list. */
export const extraKey = (name: string) => `extra:${normalizeName(name)}`

/** "milk, eggs\nbread" -> ['milk', 'eggs', 'bread'] (blank bits dropped, first-letter capital kept as typed) */
export function splitItems(text: string): string[] {
  return text.split(/[,\n;]+/).map((s) => s.trim().replace(/^[-•*]\s*/, '')).filter(Boolean)
}

/** Adds new names to the staples list, skipping ones already there. */
export function addStaples(list: Staple[], names: string[]): Staple[] {
  const next = [...list]
  for (const name of names) {
    const key = normalizeName(name)
    if (!next.some((s) => s.key === key)) next.push({ key, name })
  }
  return next
}

type ListItem = { key: string }
export type StaplesPlan = {
  /** staples not on the list yet: add as typed items */
  add: { key: string; name: string }[]
  /** list keys to flag "check at home" (new ones and ones already on the list) */
  flag: string[]
  /** ticked off on an earlier day: put back on the list */
  untick: string[]
  /** already flagged on the list, or ticked off today */
  skipped: number
}

/**
 * Works out what "Add my staples" does. A staple that is already on the list
 * (from a recipe, typed, or added with Alexa) is not added twice; it just gets
 * the check-at-home flag. Something ticked off on an earlier day comes back
 * (a new shopping trip); only things ticked off today are left alone.
 * `checkedOn` maps a list key to the day it was ticked off ('' = some earlier day).
 */
export function planStaples(staples: Staple[], onList: ListItem[], checkedOn: Record<string, string>, flagged: Set<string>, today: string): StaplesPlan {
  const keys = new Set(onList.map((i) => i.key))
  const out: StaplesPlan = { add: [], flag: [], untick: [], skipped: 0 }
  for (const s of staples) {
    const extra = `extra:${s.key}`
    const existing = keys.has(s.key) ? s.key : keys.has(extra) ? extra : undefined
    const key = existing ?? extra
    if (checkedOn[key] === today) { out.skipped++; continue }
    const ticked = key in checkedOn
    if (ticked) out.untick.push(key)
    if (existing && flagged.has(key) && !ticked) { out.skipped++; continue }
    if (!existing) out.add.push({ key: extra, name: s.name })
    out.flag.push(key)
  }
  return out
}

/** What to tell her afterwards. */
export function staplesNote(p: StaplesPlan): string {
  const n = p.flag.length
  if (n === 0) return p.skipped ? 'Your staples are already on the list (or you got them today)' : 'No staples to add'
  return `${n} staple${n === 1 ? '' : 's'} added to Check at home${p.skipped ? `. ${p.skipped} already on the list or bought today` : ''}`
}
