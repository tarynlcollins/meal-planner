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
  /** already on the list and already flagged, or already ticked off this week */
  skipped: number
}

/**
 * Works out what "Add my staples" does. A staple that is already on the list
 * (from a recipe, typed, or added with Alexa) is not added twice; it just gets
 * the check-at-home flag. Anything already ticked off this week is left alone.
 */
export function planStaples(staples: Staple[], onList: ListItem[], checked: Set<string>, flagged: Set<string>): StaplesPlan {
  const keys = new Set(onList.map((i) => i.key))
  const out: StaplesPlan = { add: [], flag: [], skipped: 0 }
  for (const s of staples) {
    const extra = `extra:${s.key}`
    const existing = keys.has(s.key) ? s.key : keys.has(extra) ? extra : undefined
    if (existing) {
      if (checked.has(existing) || flagged.has(existing)) out.skipped++
      else out.flag.push(existing)
    } else if (checked.has(extra)) out.skipped++
    else {
      out.add.push({ key: extra, name: s.name })
      out.flag.push(extra)
    }
  }
  return out
}
