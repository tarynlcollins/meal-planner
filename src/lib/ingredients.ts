import type { Ingredient, Step } from './types.js'
import { newId } from './types.js'

const UNICODE_FRACTIONS: Record<string, number> = {
  '½': 1 / 2, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 1 / 4, '¾': 3 / 4, '⅕': 1 / 5, '⅖': 2 / 5,
  '⅗': 3 / 5, '⅘': 4 / 5, '⅙': 1 / 6, '⅚': 5 / 6, '⅛': 1 / 8, '⅜': 3 / 8, '⅝': 5 / 8, '⅞': 7 / 8,
}

/** Canonical unit -> spellings we recognise */
const UNIT_ALIASES: Record<string, string[]> = {
  tsp: ['teaspoon', 'teaspoons', 'tsp', 'tsps', 't'],
  tbsp: ['tablespoon', 'tablespoons', 'tbsp', 'tbsps', 'tbs', 'tbl', 'T'],
  cup: ['cup', 'cups', 'c'],
  'fl oz': ['fluid ounce', 'fluid ounces', 'fl oz', 'fl. oz.', 'fl. oz'],
  oz: ['ounce', 'ounces', 'oz'],
  lb: ['pound', 'pounds', 'lb', 'lbs'],
  g: ['gram', 'grams', 'g', 'gr'],
  kg: ['kilogram', 'kilograms', 'kg'],
  ml: ['milliliter', 'milliliters', 'millilitre', 'millilitres', 'ml'],
  l: ['liter', 'liters', 'litre', 'litres', 'l'],
  pint: ['pint', 'pints', 'pt'],
  quart: ['quart', 'quarts', 'qt'],
  gallon: ['gallon', 'gallons', 'gal'],
  pinch: ['pinch', 'pinches'],
  dash: ['dash', 'dashes'],
  clove: ['clove', 'cloves'],
  can: ['can', 'cans'],
  jar: ['jar', 'jars'],
  package: ['package', 'packages', 'pkg', 'pkgs', 'packet', 'packets'],
  box: ['box', 'boxes'],
  bag: ['bag', 'bags'],
  bottle: ['bottle', 'bottles'],
  container: ['container', 'containers'],
  bunch: ['bunch', 'bunches'],
  head: ['head', 'heads'],
  slice: ['slice', 'slices'],
  stick: ['stick', 'sticks'],
  sprig: ['sprig', 'sprigs'],
  piece: ['piece', 'pieces'],
  unit: ['unit', 'units'],
  large: ['large'],
  medium: ['medium'],
  small: ['small'],
}

const UNIT_LOOKUP: { re: RegExp; unit: string }[] = Object.entries(UNIT_ALIASES)
  .flatMap(([unit, aliases]) => aliases.map((a) => ({ a, unit })))
  .sort((x, y) => y.a.length - x.a.length)
  .map(({ a, unit }) => ({
    // Single-letter "t"/"T"/"c" are case-sensitive; everything else isn't.
    re: new RegExp(`^${a.replace(/[.]/g, '\\.').replace(/ /g, '\\s+')}\\.?(?=\\s|$)`, a.length <= 1 ? '' : 'i'),
    unit,
  }))

const NUM = String.raw`(?:\d+\s+\d+\/\d+|\d+-\d+\/\d+|\d+\/\d+|\d*\.\d+|\d+(?:[½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞])?|[½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞])`
const QTY_RE = new RegExp(String.raw`^(${NUM})(?:\s*(?:-|–|to|or)\s*(${NUM}))?\s*`, 'i')

export function parseNumber(s: string): number | undefined {
  s = s.trim()
  if (!s) return undefined
  let total = 0
  const uni = s.match(/[½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]/)
  if (uni) {
    total += UNICODE_FRACTIONS[uni[0]]
    s = s.replace(uni[0], '').trim()
    if (!s) return total
  }
  const parts = s.split(/[\s-]+/)
  for (const p of parts) {
    if (p.includes('/')) {
      const [a, b] = p.split('/').map(Number)
      if (!b) return undefined
      total += a / b
    } else {
      const n = Number(p)
      if (Number.isNaN(n)) return undefined
      total += n
    }
  }
  return total
}

/** Turn one ingredient line into structured data. Never throws; unknown bits go into `name`. */
export function parseIngredient(line: string, section?: string): Ingredient {
  const raw = line
    .trim()
    .replace(/^[-•*▢□]\s*/, '')
    .replace(/^Info\s+(?=[\d½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞])/, '') // scraped meal-kit cards
  let rest = raw.replace(/\u2044/g, '/')
  let qty: number | undefined
  let qtyMax: number | undefined
  let unit: string | undefined

  const qm = rest.match(QTY_RE)
  if (qm) {
    qty = parseNumber(qm[1])
    if (qm[2]) qtyMax = parseNumber(qm[2])
    rest = rest.slice(qm[0].length)
  } else if (/^(a|an|one)\s+/i.test(rest)) {
    qty = 1
    rest = rest.replace(/^(a|an|one)\s+/i, '')
  }

  // Package sizes like "(14 oz) can" or "14-oz can": keep the size as a note.
  let sizeNote: string | undefined
  const pkg = rest.match(/^\(([^)]+)\)\s*/)
  if (pkg) {
    sizeNote = pkg[1]
    rest = rest.slice(pkg[0].length)
  }

  for (const { re, unit: u } of UNIT_LOOKUP) {
    const m = rest.match(re)
    if (m) {
      // "large"/"medium"/"small" only count as a unit when a quantity came first
      if (['large', 'medium', 'small'].includes(u) && qty === undefined) break
      unit = u
      rest = rest.slice(m[0].length).trim()
      break
    }
  }
  // "1-10.5 ounce can soup" really means one 10.5 oz can
  const CONTAINERS = ['can', 'jar', 'package', 'box', 'bag', 'bottle', 'container']
  const SIZE_UNITS = ['oz', 'fl oz', 'lb', 'g', 'kg', 'ml', 'l']
  if (unit && SIZE_UNITS.includes(unit) && qtyMax !== undefined) {
    const c = rest.match(/^(\w+)\b\s*/)
    const cu = c && UNIT_LOOKUP.find(({ re }) => re.test(c[1]))?.unit
    if (cu && CONTAINERS.includes(cu)) {
      sizeNote = `${qtyMax} ${unit}`
      qtyMax = undefined
      unit = cu
      rest = rest.slice(c![0].length)
    }
  }
  // "1 can (14-ounce) coconut milk"
  const pkg2 = rest.match(/^\(([^)]+)\)\s*/)
  if (pkg2 && !sizeNote) {
    sizeNote = pkg2[1]
    rest = rest.slice(pkg2[0].length)
  }
  rest = rest.replace(/^of\s+/i, '')

  // Split off notes: anything after a comma, or in trailing parentheses
  let name = rest
  const notes: string[] = []
  if (sizeNote) notes.push(sizeNote)
  const paren = name.match(/\s*\(([^)]*)\)\s*$/)
  if (paren) {
    notes.push(paren[1])
    name = name.slice(0, paren.index)
  }
  const comma = name.indexOf(',')
  if (comma > 0) {
    notes.unshift(name.slice(comma + 1).trim())
    name = name.slice(0, comma)
  }
  const toTaste = name.match(/\s+(to taste|as needed|for serving|optional)$/i)
  if (toTaste) {
    notes.push(toTaste[1].toLowerCase())
    name = name.slice(0, toTaste.index)
  }

  return {
    id: newId(),
    section: section || undefined,
    raw,
    qty,
    qtyMax,
    unit,
    name: name.trim() || raw,
    note: notes.filter(Boolean).join(', ').replace(/,\s*,/g, ',') || undefined,
  }
}

/** Lines ending in ":" (or starting with "#") become section headings. */
function headingOf(line: string): string | undefined {
  const t = line.trim()
  if (/^#+\s*/.test(t)) return t.replace(/^#+\s*/, '').replace(/:$/, '')
  if (t.endsWith(':') && t.length < 60) return t.slice(0, -1)
  return undefined
}

export function parseIngredientBlock(text: string): Ingredient[] {
  let section: string | undefined
  const out: Ingredient[] = []
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    const h = headingOf(line)
    if (h !== undefined) {
      section = h
      continue
    }
    out.push(parseIngredient(line, section))
  }
  return out
}

export function parseStepBlock(text: string): Step[] {
  let section: string | undefined
  const out: Step[] = []
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    const h = headingOf(line)
    if (h !== undefined) {
      section = h
      continue
    }
    const t = line.trim().replace(/^[-•*]\s*/, '').replace(/^(step\s*)?\d+[.)]\s*/i, '')
    if (!t) continue
    out.push({ id: newId(), section, text: t })
  }
  return out
}

export function ingredientsToText(list: Ingredient[]): string {
  return withSections(list, (i) => i.raw)
}

export function stepsToText(list: Step[]): string {
  return withSections(list, (s) => s.text)
}

function withSections<T extends { section?: string }>(list: T[], f: (x: T) => string): string {
  const lines: string[] = []
  let cur: string | undefined
  for (const x of list) {
    if (x.section !== cur) {
      if (lines.length) lines.push('')
      if (x.section) lines.push(`${x.section}:`)
      cur = x.section
    }
    lines.push(f(x))
  }
  return lines.join('\n')
}

const NICE_FRACTIONS: [number, string][] = [
  [1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [3 / 8, '⅜'], [1 / 2, '½'],
  [5 / 8, '⅝'], [2 / 3, '⅔'], [3 / 4, '¾'], [7 / 8, '⅞'],
]

/** 1.5 -> "1½", 0.333 -> "⅓", 2.4 -> "2.4" */
export function formatQty(n: number): string {
  const whole = Math.floor(n + 1e-6)
  const frac = n - whole
  if (frac < 0.02) return String(whole)
  for (const [v, s] of NICE_FRACTIONS) {
    if (Math.abs(frac - v) < 0.02) return whole ? `${whole}${s}` : s
  }
  if (frac > 0.98) return String(whole + 1)
  return String(Math.round(n * 100) / 100)
}

/** Display an ingredient line, scaled by `factor` (1 = as written). */
export function displayIngredient(i: Ingredient, factor = 1): { amount: string; text: string } {
  if (i.qty === undefined) return { amount: '', text: i.raw }
  let amount = formatQty(i.qty * factor)
  if (i.qtyMax !== undefined) amount += `–${formatQty(i.qtyMax * factor)}`
  const plural = (i.qtyMax ?? i.qty) * factor > 1
  if (i.unit && i.unit !== 'unit') amount += ` ${unitLabel(i.unit, plural)}`
  const text = i.name + (i.note ? `, ${i.note}` : '')
  return { amount, text }
}

function unitLabel(u: string, plural: boolean): string {
  const fixed = ['tsp', 'tbsp', 'oz', 'fl oz', 'g', 'kg', 'ml', 'l', 'lb', 'large', 'medium', 'small']
  if (fixed.includes(u) || !plural) return u
  if (u === 'pinch' || u === 'dash' || u === 'bunch') return `${u}es`
  return `${u}s`
}
