/**
 * Family cooking mode: the kids order from a short menu, and Basil turns
 * tonight's dishes (their orders + your planned dinner) into one kitchen plan:
 * what to pull out, then every step from every dish in one order, timed so
 * the long dishes start first and the waiting time (baking, simmering) gets
 * used for the other dishes.
 */
import { annotateStep, type StepPart } from './cookText.js'
import { displayIngredient, parseIngredient } from './ingredients.js'
import { aisleFor, normalizeName } from './shopping.js'
import type { Ingredient, Recipe, Step } from './types.js'

export interface Kid {
  id: string
  name: string
  emoji: string
}

/** A simple thing on the kids' menu, e.g. "Bagel". Kept apart from your recipes. */
export interface KidItem {
  id: string
  name: string
  emoji: string
  /** your own photo; shown instead of the emoji when set */
  photoUrl?: string
  /** what to pull out, one per line, e.g. "1 bagel\ncream cheese" (blank = just the item itself) */
  grab?: string
  /** how to make it, one step per line (blank = nothing to cook) */
  steps?: string
}

/** A group the kids pick one from, e.g. "Main", then "Fruit". */
export interface KidCategory {
  id: string
  name: string
  emoji: string
  items: KidItem[]
}

/** Saved in the kv table under "family" */
export interface FamilySetup {
  kids: Kid[]
  categories: KidCategory[]
}

/** Saved in the kv table under "familyOrder.<kidId>" (one key per kid, so two kids ordering at once never clash) */
export interface KidOrder {
  /** kid's menu item ids, one per group they picked from */
  items: string[]
  /** YYYY-MM-DD */
  day: string
  at: string
}

const item = (id: string, name: string, emoji: string, grab = '', steps = ''): KidItem => ({ id, name, emoji, grab, steps })
/** A starting menu Taryn can change. */
export const DEFAULT_CATEGORIES: KidCategory[] = [
  { id: 'main', name: 'Main', emoji: '🍽️', items: [
    item('bagel', 'Bagel', '🥯', '1 bagel\ncream cheese', 'Slice the bagel and toast it.\nSpread with cream cheese.'),
    item('waffle', 'Waffle', '🧇', '2 frozen waffles\nsyrup', 'Toast the waffles until crisp, about 3 minutes.'),
    item('pancake', 'Pancakes', '🥞', 'pancake mix\nmilk\n1 egg', 'Whisk up the pancake batter.\nCook the pancakes on a griddle, 2 minutes per side.'),
  ] },
  { id: 'fruit', name: 'Fruit', emoji: '🍓', items: [
    item('apple', 'Apple slices', '🍎', '1 apple', 'Slice the apple.'),
    item('banana', 'Banana', '🍌', '1 banana'),
    item('berries', 'Berries', '🫐', 'berries', 'Rinse the berries.'),
    item('orange', 'Orange', '🍊', '1 orange', 'Peel the orange.'),
  ] },
  { id: 'drink', name: 'Drink', emoji: '🥛', items: [
    item('milk', 'Milk', '🥛', 'milk'),
    item('water', 'Water', '💧'),
    item('juice', 'Juice', '🧃', 'juice'),
  ] },
]

/** Food pictures to pick from without hunting on the keyboard. */
export const FOOD_EMOJI = ['🥯', '🧇', '🥞', '🍳', '🥚', '🥓', '🍞', '🥪', '🌭', '🍔', '🍕', '🌮', '🌯', '🍝', '🍜', '🍚', '🍗', '🍖', '🐟', '🧀', '🥣', '🥗', '🍎', '🍏', '🍌', '🍓', '🫐', '🍇', '🍊', '🍉', '🍍', '🥭', '🍑', '🍐', '🥝', '🥕', '🥦', '🌽', '🥒', '🫑', '🥔', '🍟', '🥛', '💧', '🧃', '🥤', '🍪', '🧁', '🍦', '🥨', '🍿', '🍫', '🍽️']

export function findItem(categories: KidCategory[], id: string): KidItem | undefined {
  for (const c of categories) for (const i of c.items) if (i.id === id) return i
}

/**
 * All the kids' orders as one dish for the kitchen: each item is made once
 * for however many kids picked it ("Bagel ×2"), with what to grab and the steps.
 */
export function kidsPlates(orders: { kid: Kid; items: string[] }[], categories: KidCategory[]): Recipe | null {
  const counts = new Map<string, { item: KidItem; who: string[] }>()
  for (const { kid, items } of orders)
    for (const id of items) {
      const it = findItem(categories, id)
      if (!it) continue
      const e = counts.get(id) ?? { item: it, who: [] }
      e.who.push(kid.name)
      counts.set(id, e)
    }
  if (!counts.size) return null
  const ingredients: Ingredient[] = []
  const steps: Step[] = []
  for (const [id, { item: it, who }] of counts) {
    const n = who.length
    const lines = (it.grab ?? '').split('\n').map((l) => l.trim()).filter(Boolean)
    if (!lines.length && it.steps?.trim()) lines.push(it.name)
    lines.forEach((l, k) => {
      const ing = parseIngredient(l)
      ingredients.push({ ...ing, id: `${id}:g${k}`, qty: ing.qty !== undefined ? ing.qty * n : undefined, qtyMax: ing.qtyMax !== undefined ? ing.qtyMax * n : undefined })
    })
    const label = `${it.name}${n > 1 ? ` ×${n}` : ''} (${who.join(', ')})`
    const st = (it.steps ?? '').split('\n').map((l) => l.trim()).filter(Boolean)
    if (st.length) st.forEach((t, k) => steps.push({ id: `${id}:s${k}`, text: `${label}: ${t}` }))
    else steps.push({ id: `${id}:s`, text: `${label}: put it on the plate.` })
  }
  return {
    id: 'kids-plates', title: 'Kids’ plates', source: 'manual', tags: [], rating: 0, favorite: false, timesCooked: 0,
    createdAt: '', updatedAt: '', ingredients, steps,
  }
}

export const orderKey = (kidId: string) => `familyOrder.${kidId}`
export const KID_EMOJI = ['🦊', '🐻', '🐼', '🐸', '🦄', '🐯', '🐨', '🐵', '🦁', '🐰', '🐶', '🐱']

/** One dish on tonight's line, with who it's for. */
export interface Dish {
  recipe: Recipe
  factor: number
  /** e.g. ["You", "Emma"] */
  forWho: string[]
  color: string
  /** the kids' plates aren't a saved recipe */
  kids?: boolean
}

export const DISH_COLORS = ['#2e9f5e', '#e07a2f', '#5867d6', '#c2457a', '#1b9aa8', '#a0782c']

// ---------------- timing ----------------

/** Steps where you mostly wait: the dish is busy but your hands are free. */
const PASSIVE = /\b(bake|baking|roast|simmer|rest|marinate|chill|refrigerate|let (it |them |the \w+ )?(sit|stand|rest|cool|rise)|cool|rise|slow cook|pressure cook|boil (the )?(pasta|noodles|water|potatoes|eggs)|bring .{0,30}to a boil|preheat|heat the oven|oven to \d|cook (the )?(pasta|noodles|rice|spaghetti|macaroni))\b/i
const DURATION = /(\d+(?:\.\d+)?)(?:\s*(?:to|-|–|or)\s*(\d+(?:\.\d+)?))?\s*(minutes?|mins?|hours?|hrs?)\b/gi

export interface StepTime {
  /** how long the step takes, start to finish */
  minutes: number
  /** true when you can walk away and work on something else */
  passive: boolean
}

export function estimateStep(text: string): StepTime {
  const t = text.toLowerCase()
  let minutes = 0
  for (const m of t.matchAll(DURATION)) {
    let n = Number(m[2] ?? m[1])
    if (/^h/.test(m[3])) n *= 60
    // "2 to 3 minutes per side"
    if (/^\s*(per|on each|each) side/.test(t.slice((m.index ?? 0) + m[0].length))) n *= 2
    minutes = Math.max(minutes, n)
  }
  const isOven = /\b(preheat|heat the oven|oven to \d)/.test(t)
  const passive = PASSIVE.test(t)
  if (isOven && !minutes) return { minutes: 10, passive: true }
  if (!minutes) {
    // no time given: a rough guess from how much there is to do
    minutes = Math.min(8, Math.max(2, Math.round(t.split(/\s+/).length / 8)))
    if (/\b(chop|dice|slice|mince|peel|cut|shred|grate)\b/.test(t)) minutes += 2
  }
  return { minutes: Math.min(minutes, 24 * 60), passive }
}

export interface LineStep {
  key: string
  dish: number
  stepId: string
  /** step number within its own recipe */
  n: number
  text: string
  parts: StepPart[]
  /** minutes from the start */
  at: number
  minutes: number
  passive: boolean
}

/**
 * Put every dish's steps into one order for one cook.
 * Each dish's steps stay in their own order. Whenever your hands are free,
 * the next step comes from the dish with the most time still to go, so long
 * dishes start first and short ones fill the gaps while things bake.
 */
export function scheduleLine(dishes: Dish[]): LineStep[] {
  const chains = dishes.map((d, i) =>
    d.recipe.steps.map((s, n) => ({
      key: `${d.recipe.id}:${s.id}`,
      dish: i,
      stepId: s.id,
      n: n + 1,
      text: s.text,
      parts: d.kids ? [{ text: s.text }] : annotateStep(s.text, d.recipe.ingredients, d.factor),
      ...estimateStep(s.text),
    })),
  )
  const next = chains.map(() => 0)
  const readyAt = chains.map(() => 0)
  const remaining = (i: number) => chains[i].slice(next[i]).reduce((s, x) => s + x.minutes, 0)
  const out: LineStep[] = []
  let hands = 0
  for (;;) {
    const open = chains.map((_, i) => i).filter((i) => next[i] < chains[i].length)
    if (!open.length) break
    let ready = open.filter((i) => readyAt[i] <= hands)
    if (!ready.length) {
      hands = Math.min(...open.map((i) => readyAt[i]))
      ready = open.filter((i) => readyAt[i] <= hands)
    }
    // oven first: preheating is always worth starting right away
    const pick = ready.sort((a, b) => Number(isPreheat(chains[b][next[b]].text)) - Number(isPreheat(chains[a][next[a]].text)) || remaining(b) - remaining(a) || a - b)[0]
    const s = chains[pick][next[pick]++]
    const at = Math.max(hands, readyAt[pick])
    out.push({ ...s, at })
    readyAt[pick] = at + s.minutes
    hands = at + (s.passive ? 1 : s.minutes)
  }
  return out
}

const isPreheat = (t: string) => /\b(preheat|heat the oven|oven to \d)/i.test(t)

/** Rough time until everything is ready. */
export const lineMinutes = (line: LineStep[]) => line.reduce((m, s) => Math.max(m, s.at + s.minutes), 0)

export function clock(min: number): string {
  if (min < 60) return `${Math.round(min)} min`
  const h = Math.floor(min / 60)
  const m = Math.round(min % 60)
  return m ? `${h} hr ${m} min` : `${h} hr`
}

// ---------------- what to pull out ----------------

export type Spot = 'Fridge' | 'Freezer' | 'Produce' | 'Pantry & spices'
export const SPOTS: Spot[] = ['Fridge', 'Freezer', 'Produce', 'Pantry & spices']

export interface PullItem {
  key: string
  name: string
  /** one line per dish: amount + which dish */
  uses: { dish: number; amount: string }[]
  spot: Spot
}

function spotFor(name: string): Spot {
  const a = aisleFor(name)
  if (a === 'Frozen') return 'Freezer'
  if (a === 'Meat & Seafood' || a === 'Dairy & Eggs') return 'Fridge'
  if (a === 'Produce') return 'Produce'
  return 'Pantry & spices'
}

export function pullList(dishes: Dish[]): PullItem[] {
  const map = new Map<string, PullItem>()
  dishes.forEach((d, i) => {
    for (const ing of d.recipe.ingredients) {
      if (!ing.name.trim() || /^water$/i.test(ing.name.trim())) continue
      const key = normalizeName(ing.name)
      const name = ing.name.replace(/\(.*?\)/g, '').trim()
      const item = map.get(key) ?? { key, name: name.charAt(0).toUpperCase() + name.slice(1), uses: [], spot: spotFor(name) }
      item.uses.push({ dish: i, amount: displayIngredient(ing, d.factor).amount })
      map.set(key, item)
    }
  })
  return [...map.values()].sort((a, b) => SPOTS.indexOf(a.spot) - SPOTS.indexOf(b.spot) || a.name.localeCompare(b.name))
}

const EQUIPMENT: [string, RegExp][] = [
  ['Oven', /\b(preheat|oven)\b/],
  ['Baking sheet', /\b(baking sheet|sheet pan|cookie sheet|rimmed sheet)\b/],
  ['Baking dish', /\b(baking dish|casserole dish|9\s*x\s*13|8\s*x\s*8|pie dish|loaf pan)\b/],
  ['Skillet', /\b(skillet|frying pan|fry pan|saute pan|sauté pan|pan over)\b/],
  ['Large pot', /\b(large pot|stockpot|pot of|big pot|pot over|in a pot|dutch oven)\b/],
  ['Saucepan', /\b(saucepan|small pot)\b/],
  ['Griddle', /\bgriddle\b/],
  ['Grill', /\bgrill\b/],
  ['Blender', /\bblend(er)?\b/],
  ['Food processor', /\bfood processor\b/],
  ['Mixing bowl', /\b(bowl)\b/],
  ['Whisk', /\bwhisk\b/],
  ['Colander', /\b(colander|drain)\b/],
  ['Slow cooker', /\b(slow cooker|crock ?pot)\b/],
  ['Instant Pot', /\b(instant pot|pressure cooker)\b/],
  ['Air fryer', /\bair fryer\b/],
  ['Microwave', /\bmicrowave\b/],
  ['Skewers', /\bskewers?\b/],
]

export interface Gear {
  name: string
  dishes: number[]
  /** e.g. "400°F" for the oven */
  detail?: string
}

export function gearList(dishes: Dish[]): Gear[] {
  const out: Gear[] = []
  for (const [name, re] of EQUIPMENT) {
    const used = dishes.map((d, i) => (d.recipe.steps.some((s) => re.test(s.text.toLowerCase())) ? i : -1)).filter((i) => i >= 0)
    if (!used.length) continue
    let detail: string | undefined
    if (name === 'Oven') {
      const temps = new Set<string>()
      for (const i of used) for (const s of dishes[i].recipe.steps) for (const m of s.text.matchAll(/(\d{3})\s*°?\s*(?:degrees\s*)?F?\b/g)) if (/oven|preheat|heat/i.test(s.text) && +m[1] >= 200 && +m[1] <= 550) temps.add(`${m[1]}°F`)
      if (temps.size) detail = [...temps].join(' / ')
    }
    out.push({ name, dishes: used, detail })
  }
  return out
}

// ---------------- grown-up check ----------------

/** A sum small kids can't do yet, to get out of the kids' menu. */
export function grownUpQuestion(rand = Math.random): { q: string; a: number } {
  const x = 6 + Math.floor(rand() * 4)
  const y = 6 + Math.floor(rand() * 4)
  return { q: `${x} × ${y}`, a: x * y }
}
