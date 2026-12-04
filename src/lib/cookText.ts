import { displayIngredient } from './ingredients'
import type { Ingredient } from './types'

/** A piece of step text; `amount` is set on pieces Basil added. */
export interface StepPart {
  text: string
  amount?: boolean
}

const DESCRIPTORS = new Set([
  'fresh', 'freshly', 'chopped', 'minced', 'diced', 'sliced', 'large', 'small', 'medium', 'boneless', 'skinless',
  'finely', 'roughly', 'coarsely', 'thinly', 'grated', 'shredded', 'unsalted', 'salted', 'extra-virgin', 'extra', 'virgin',
  'dried', 'frozen', 'raw', 'cooked', 'whole', 'low-sodium', 'reduced-sodium', 'packed', 'lightly', 'softened', 'melted',
  'cold', 'warm', 'cooking', 'neutral', 'canned', 'jarred', 'store-bought', 'room', 'temperature', 'ripe', 'organic', 'plain', 'crushed', 'peeled', 'trimmed', 'good', 'quality',
  'of', 'cut', 'into', 'pieces', 'about', 'plus', 'more', 'for', 'serving', 'optional', 'or', 'and',
])
const WEAK = new Set(['sauce', 'cheese', 'oil', 'powder', 'juice', 'leaves', 'stock', 'broth', 'paste', 'seeds', 'breasts', 'breast', 'thighs', 'cloves', 'clove', 'can', 'cans', 'fillets', 'zest', 'flakes'])

const words = (s: string) =>
  s.toLowerCase().replace(/\(.*?\)/g, ' ').replace(/,.*$/, '').replace(/[^a-z\s'-]/g, ' ').split(/\s+/).filter(Boolean)

/** Ways a step might refer to this ingredient, most specific first. */
function phrasesFor(name: string): string[] {
  const all = words(name)
  const core = all.filter((w) => !DESCRIPTORS.has(w))
  const out = new Set<string>()
  if (all.length) out.add(all.join(' '))
  if (core.length) out.add(core.join(' '))
  if (core.length > 2) out.add(core.slice(-2).join(' '))
  if (core.length > 1) {
    if (core.length === 2 && !WEAK.has(core[0])) out.add(core[0]) // "chicken breasts" → chicken, but not "rice wine vinegar" → rice
    if (!WEAK.has(core[core.length - 1])) out.add(core[core.length - 1])
  }
  // "garlic cloves" → "garlic"; "chicken breasts" → "chicken"
  return [...out].filter((p) => p.length > 2)
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const plural = (p: string) => esc(p).replace(/(y)$/, '(?:y|ies)') + '(?:e?s)?'

/** Words just before a mention that mean an amount is already given. */
const HAS_AMOUNT = /(\d|[¼½¾⅓⅔⅛⅜⅝⅞]|\b(half|halves|remaining|rest|reserved|some|more|other|extra|third|quarter|all|each|any|little|bit|pinch|dash|splash|drizzle|handful|tbsp|tsp|cup|cups|tablespoons?|teaspoons?|ounces?|oz|pounds?|lbs?|grams?)\b)[\w\s-]{0,14}$/i

/**
 * Put amounts into a step: "Add the pepper" → "Add ¼ tsp pepper".
 * Only the first mention of each ingredient per step gets an amount, and only when the step doesn't already give one.
 */
export function annotateStep(text: string, ingredients: Ingredient[], factor = 1): StepPart[] {
  // every named ingredient counts when deciding if a word is ambiguous ("pepper" vs "bell pepper"), even ones without an amount
  const measured = ingredients.filter((i) => i.name.trim())
  // phrase → ingredient, dropping phrases that could mean two different ingredients
  const owners = new Map<string, Set<number>>()
  const full = new Map<string, number>()
  measured.forEach((ing, idx) => {
    const ps = phrasesFor(ing.name)
    if (ps[0]) full.set(ps[0], idx)
    for (const p of ps) owners.set(p, (owners.get(p) ?? new Set()).add(idx))
  })
  const phrases: { p: string; idx: number }[] = []
  for (const [p, set] of owners) {
    const idx = set.size === 1 ? [...set][0] : full.get(p)
    if (idx === undefined) continue
    phrases.push({ p, idx })
  }
  phrases.sort((a, b) => b.p.length - a.p.length)

  type Hit = { start: number; end: number; idx: number }
  const hits: Hit[] = []
  const used = new Set<number>()
  const lower = text.toLowerCase()
  for (const { p, idx } of phrases) {
    if (used.has(idx)) continue
    if (measured[idx].qty === undefined) {
      // a mention of an unmeasured ingredient (e.g. "salt") still claims its words so nothing else grabs them
      const re0 = new RegExp(`(?<![\\w-])${plural(p).replace(/ /g, '[\\s-]+')}(?![\\w-])`, 'g')
      let m0: RegExpExecArray | null
      while ((m0 = re0.exec(lower))) hits.push({ start: m0.index, end: m0.index + m0[0].length, idx: -1 })
      used.add(idx)
      continue
    }
    const re = new RegExp(`(?<![\\w-])${plural(p).replace(/ /g, '[\\s-]+')}(?![\\w-])`, 'g')
    let m: RegExpExecArray | null
    while ((m = re.exec(lower))) {
      const s = m.index
      const e = s + m[0].length
      if (hits.some((h) => s < h.end && e > h.start)) continue
      // only the first mention of an ingredient, and leave it alone if the step already says how much
      const before = lower.slice(Math.max(0, s - 24), s)
      if (HAS_AMOUNT.test(before)) { used.add(idx); break }
      hits.push({ start: s, end: e, idx })
      used.add(idx)
      break
    }
  }
  for (let k = hits.length - 1; k >= 0; k--) if (hits[k].idx < 0) hits.splice(k, 1)
  if (!hits.length) return [{ text }]
  hits.sort((a, b) => a.start - b.start)

  const parts: StepPart[] = []
  let pos = 0
  for (const h of hits) {
    let cut = h.start
    // "the butter" → "2 tbsp butter"
    const the = /\b(the|your)\s+$/i.exec(text.slice(pos, h.start))
    if (the) cut = pos + the.index
    if (cut > pos) parts.push({ text: text.slice(pos, cut) })
    parts.push({ text: displayIngredient(measured[h.idx], factor).amount, amount: true })
    parts.push({ text: ' ' + text.slice(h.start, h.end) })
    pos = h.end
  }
  if (pos < text.length) parts.push({ text: text.slice(pos) })
  return parts
}

export const partsToText = (parts: StepPart[]) => parts.map((p) => p.text).join('')
