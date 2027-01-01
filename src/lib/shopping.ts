/**
 * Builds the shopping list from planned meals: adds up the same ingredient
 * across recipes, sorts by aisle, and splits by store.
 */
import { formatQty } from './ingredients.js'
import type { Ingredient, Recipe } from './types.js'

export type Store = 'Albertsons' | 'Costco'
export const STORES: Store[] = ['Albertsons', 'Costco']

export const AISLES = [
  'Produce', 'Meat & Seafood', 'Dairy & Eggs', 'Bakery & Bread', 'Pasta, Rice & Grains', 'Canned & Jarred',
  'Sauces & Condiments', 'Baking & Spices', 'Snacks', 'Frozen', 'Drinks', 'Other',
] as const
export type Aisle = (typeof AISLES)[number]

const AISLE_RULES: [Aisle, RegExp][] = [
  ['Frozen', /\bfrozen\b/],
  ['Canned & Jarred', /\b(canned|can of|(diced|crushed|stewed|canned) tomato(es)?|tomato paste|tomato sauce|beans|chickpeas|broth|stock|soup|coconut milk|salsa|enchilada sauce|marinara|alfredo|olives|artichoke|sun[- ]?dried|refried)\b/],
  ['Meat & Seafood', /\b(chicken|beef|steak|pork|ham|bacon|sausage|turkey|lamb|salmon|cod|tilapia|shrimp|fish|tuna|chorizo|ground|roast|ribs|meatballs?|drumsticks?|thighs?|breasts?)\b/],
  ['Dairy & Eggs', /\b(milk|cream|butter|cheese|parmesan|mozzarella|cheddar|ricotta|yogurt|sour cream|egg|eggs|half and half|half-and-half|buttermilk|boursin|cream cheese)\b/],
  ['Baking & Spices', /\b(flour|sugar|baking|yeast|vanilla|cocoa|chocolate chips|cornstarch|salt|pepper flakes|paprika|cumin|chili powder|oregano|basil leaves dried|dried|seasoning|garlic powder|onion powder|cinnamon|nutmeg|cayenne|thyme|rosemary|spice|ranch|taco seasoning|bay leaf|ginger ground)\b/],
  ['Sauces & Condiments', /\b(oil|vinegar|soy sauce|sauce|ketchup|mustard|mayo|mayonnaise|honey|maple|syrup|dressing|sriracha|hot sauce|jam|gochujang|worcestershire|tahini|pesto)\b/],
  ['Pasta, Rice & Grains', /\b(pasta|spaghetti|penne|linguine|fettuccine|shells|macaroni|noodles|rice|quinoa|couscous|oats|gnocchi|orzo|lasagna)\b/],
  ['Bakery & Bread', /\b(bread|buns?|rolls?|tortillas?|pita|naan|bagels?|baguette|brioche|challah|breadcrumbs|panko|croutons)\b/],
  ['Produce', /\b(onions?|garlic|shallots?|lettuce|spinach|kale|cabbage|carrots?|celery|potato(es)?|sweet potato|tomato(es)?|peppers?|jalape|zucchini|squash|broccoli|cauliflower|asparagus|mushrooms?|cucumber|avocado|lemons?|limes?|oranges?|apples?|bananas?|berries|herbs?|parsley|cilantro|basil|chives|green onions?|scallions?|ginger|corn|green beans|peas|arugula|romaine)\b/],
  ['Snacks', /\b(chips|crackers|pretzels|nuts|almonds|peanuts|popcorn)\b/],
  ['Drinks', /\b(juice|soda|wine|beer|coffee|tea)\b/],
]

/** Never put on the list (you always have them). */
const ALWAYS_OFF = /^(salt|kosher salt|sea salt|table salt|pepper|black pepper|ground black pepper|cracked black pepper|white pepper|salt and pepper|salt and black pepper|salt and ground black pepper|salt & pepper|water|ice|olive oil|extra[- ]virgin olive oil|extra[- ]virgin olive oil or canola oil)$/
/** Things most kitchens have; shown separately so you can skip them. */
const STAPLES = /^(vegetable oil|canola oil|cooking spray|oil|cooking oil|avocado oil)$/

export function aisleFor(name: string): Aisle {
  const n = name.toLowerCase()
  for (const [aisle, re] of AISLE_RULES) if (re.test(n)) return aisle
  return 'Other'
}

const DROP_WORDS = /\b(fresh|freshly|large|medium|small|chopped|diced|minced|sliced|grated|shredded|boneless|skinless|optional|divided|packed|thinly|finely|roughly|cubed|peeled|to taste|for serving|for garnish|about)\b/g

/** "Boneless Skinless Chicken Breasts" -> "chicken breast" — the key used to combine items */
export function normalizeName(name: string): string {
  let n = name.toLowerCase().replace(/\(.*?\)/g, ' ').replace(DROP_WORDS, ' ').replace(/[^a-z\s'-]/g, ' ').replace(/\s+/g, ' ').trim()
  // simple plural -> singular on the last word
  n = n.replace(/(\w+)$/, (w) => {
    if (/(ss|us)$/.test(w)) return w
    if (/(tomato|potato)es$/.test(w)) return w.slice(0, -2)
    if (/ies$/.test(w) && w.length > 4) return w.slice(0, -3) + 'y'
    if (/(ches|shes|xes)$/.test(w)) return w.slice(0, -2)
    if (/s$/.test(w) && !/(asparagus|hummus|couscous|molasses|swiss)$/.test(w)) return w.slice(0, -1)
    return w
  })
  return n || name.toLowerCase().trim()
}

// ---- units: add volumes and weights together ----
const VOLUME_TSP: Record<string, number> = { tsp: 1, tbsp: 3, cup: 48, 'fl oz': 6, pint: 96, quart: 192, gallon: 768, ml: 0.2029, l: 202.9 }
const WEIGHT_OZ: Record<string, number> = { oz: 1, lb: 16, g: 0.03527, kg: 35.27 }

type Amount = { kind: 'volume' | 'weight' | 'count'; value: number; unit?: string }

function toAmount(i: Ingredient, factor: number): Amount | undefined {
  if (i.qty === undefined) return undefined
  const q = (i.qtyMax ?? i.qty) * factor // round up to the bigger end of a range when shopping
  if (i.unit && VOLUME_TSP[i.unit]) return { kind: 'volume', value: q * VOLUME_TSP[i.unit] }
  if (i.unit && WEIGHT_OZ[i.unit]) return { kind: 'weight', value: q * WEIGHT_OZ[i.unit] }
  return { kind: 'count', value: q, unit: i.unit && !['large', 'medium', 'small', 'unit'].includes(i.unit) ? i.unit : undefined }
}

function showVolume(tsp: number): string {
  if (tsp >= 12) return `${formatQty(Math.ceil((tsp / 48) * 4) / 4)} cup${tsp > 48 ? 's' : ''}`
  if (tsp >= 3) return `${formatQty(Math.ceil((tsp / 3) * 2) / 2)} tbsp`
  return `${formatQty(Math.ceil(tsp * 4) / 4)} tsp`
}
function showWeight(oz: number): string {
  if (oz >= 16) return `${formatQty(Math.ceil((oz / 16) * 4) / 4)} lb`
  return `${formatQty(Math.ceil(oz * 2) / 2)} oz`
}
function plural(u: string, n: number) {
  if (n <= 1) return u
  if (/(ch|sh|x)$/.test(u)) return u + 'es'
  return u + 's'
}

export interface ShopItem {
  key: string
  name: string
  amounts: string
  aisle: Aisle
  staple: boolean
  /** which recipes it's for */
  recipes: { id: string; title: string }[]
  /** the planned dinners it's for (see mealId) */
  meals?: string[]
  /** the original name, when it was renamed */
  renamedFrom?: string
  custom?: boolean
  /** added by voice (Alexa) */
  voice?: boolean
}

export interface PlannedMeal {
  /** which planned dinner this is (see mealId) */
  id?: string
  recipe: Recipe
  servings?: number
}

/** Your shopping-list-only tweaks; recipes themselves are never changed. */
export interface ListRules {
  /** normalized name -> what to call it instead (e.g. "red pepper crema" -> "Sour cream") */
  renames?: Record<string, string>
  /** recipe id -> normalized names to leave off for that recipe */
  skips?: Record<string, string[]>
  /** normalized names never to put on the list */
  never?: string[]
}

export interface HiddenItem {
  key: string
  name: string
  recipe?: { id: string; title: string }
}

/** `bought` leaves out what was already bought for a given dinner. */
export function shoppingList(meals: PlannedMeal[], rules: ListRules = {}, bought?: (key: string, meal: string) => boolean): { items: ShopItem[]; hidden: HiddenItem[] } {
  type Entry = { name: string; amounts: Amount[]; recipes: Map<string, string>; meals: Set<string>; anyUnmeasured: boolean; renamedFrom?: string }
  const map = new Map<string, Entry>()
  const hidden = new Map<string, HiddenItem>()
  for (const { id, recipe, servings } of meals) {
    const factor = servings && recipe.servings ? servings / recipe.servings : 1
    for (const ing of recipe.ingredients) {
      const origKey = normalizeName(ing.name)
      if (!origKey || ALWAYS_OFF.test(origKey)) continue
      const cleanName = ing.name.replace(/\(.*?\)/g, '').trim()
      if (rules.skips?.[recipe.id]?.includes(origKey)) {
        hidden.set(`${recipe.id}:${origKey}`, { key: origKey, name: cleanName, recipe: { id: recipe.id, title: recipe.title } })
        continue
      }
      const renamed = rules.renames?.[origKey]
      const key = renamed ? normalizeName(renamed) : origKey
      if (rules.never?.includes(key) || ALWAYS_OFF.test(key)) {
        hidden.set(key, { key, name: renamed ?? cleanName })
        continue
      }
      if (id && bought?.(key, id)) continue
      const e: Entry = map.get(key) ?? { name: renamed ?? cleanName, amounts: [], recipes: new Map(), meals: new Set(), anyUnmeasured: false }
      if (renamed) e.renamedFrom = origKey
      const a = toAmount(ing, factor)
      if (a) e.amounts.push(a)
      else e.anyUnmeasured = true
      e.recipes.set(recipe.id, recipe.title)
      if (id) e.meals.add(id)
      map.set(key, e)
    }
  }
  const items: ShopItem[] = []
  for (const [key, e] of map) {
    const vol = e.amounts.filter((a) => a.kind === 'volume').reduce((s, a) => s + a.value, 0)
    const wt = e.amounts.filter((a) => a.kind === 'weight').reduce((s, a) => s + a.value, 0)
    const counts = new Map<string, number>()
    for (const a of e.amounts.filter((a) => a.kind === 'count')) counts.set(a.unit ?? '', (counts.get(a.unit ?? '') ?? 0) + a.value)
    const parts: string[] = []
    for (const [u, n] of counts) parts.push(u ? `${formatQty(n)} ${plural(u, n)}` : formatQty(n))
    if (wt) parts.push(showWeight(wt))
    if (vol) parts.push(showVolume(vol))
    if (!parts.length && e.anyUnmeasured) parts.push('')
    items.push({
      key,
      name: e.name.charAt(0).toUpperCase() + e.name.slice(1),
      amounts: parts.filter(Boolean).join(' + '),
      aisle: aisleFor(e.name),
      staple: STAPLES.test(key),
      recipes: [...e.recipes].map(([id, title]) => ({ id, title })),
      meals: [...e.meals],
      renamedFrom: e.renamedFrom,
    })
  }
  items.sort((a, b) => AISLES.indexOf(a.aisle) - AISLES.indexOf(b.aisle) || a.name.localeCompare(b.name))
  return { items, hidden: [...hidden.values()] }
}

export const buildList = (meals: PlannedMeal[], rules?: ListRules) => shoppingList(meals, rules).items

/** Plain text you can paste into a notes app or a store app's list */
export function listAsText(items: ShopItem[], store: Store): string {
  const lines = [`${store} list`]
  let aisle = ''
  for (const i of items) {
    if (i.aisle !== aisle) {
      aisle = i.aisle
      lines.push('', aisle.toUpperCase())
    }
    lines.push(`- ${i.name}${i.amounts ? ` (${i.amounts})` : ''}`)
  }
  return lines.join('\n')
}
