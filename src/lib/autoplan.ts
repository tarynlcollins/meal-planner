/**
 * Picks dinners for you. Rules of thumb:
 *  - prefer recipes you rated well or marked favorite
 *  - don't repeat anything from the last couple of weeks
 *  - mix up the main protein across the week
 *  - keep Monday–Thursday on the quicker side
 *  - a little randomness so "plan again" gives something different
 */
import type { Recipe } from './types'
import { totalTime } from './types'
import { parseDay } from './planRepo'

const PROTEINS: [string, RegExp][] = [
  ['chicken', /chicken/i],
  ['turkey', /turkey/i],
  ['beef', /\b(beef|steak|chuck|brisket|meatball|burger)/i],
  ['pork', /\b(pork|ham|bacon|sausage|chorizo|carnitas)/i],
  ['seafood', /\b(fish|salmon|cod|tilapia|tuna|shrimp|prawn|scallop|halibut)/i],
]

export function proteinOf(r: Recipe): string {
  const head = `${r.title} ${r.tags.join(' ')}`
  for (const [k, re] of PROTEINS) if (re.test(head)) return k
  const ing = r.ingredients.map((i) => i.name).join(' ')
  for (const [k, re] of PROTEINS) if (re.test(ing)) return k
  return 'veg'
}

/** Recipes that make sense for dinner */
export function dinnerCandidates(recipes: Recipe[]): Recipe[] {
  return recipes.filter(
    (r) => !r.toTry && r.ingredients.length > 0 && !['breakfast', 'dessert', 'snack', 'drink', 'side'].includes(r.course ?? '') && !r.tags.includes('delete?'),
  )
}

function score(r: Recipe, day: string, chosen: Recipe[], recentIds: Set<string>, rand: () => number): number {
  if (recentIds.has(r.id) || chosen.some((c) => c.id === r.id)) return -Infinity
  let s = 1
  s += r.rating ? (r.rating - 3) * 0.5 : 0
  if (r.favorite) s += 1
  s += Math.min(r.timesCooked, 5) * 0.1
  const p = proteinOf(r)
  const sameProtein = chosen.filter((c) => proteinOf(c) === p).length
  s -= sameProtein * (p === 'chicken' ? 0.6 : 1) // chicken shows up a lot; allow it a bit more
  const dow = parseDay(day).getDay()
  const t = totalTime(r)
  if (dow >= 1 && dow <= 4 && t && t > 50) s -= 1.2 // weeknight: keep it quick
  if ((dow === 0 || dow === 6) && t && t > 50) s += 0.3
  return s + rand() * 2.5 // enough shuffle that the same favorites don't win every time
}

/** Pick one dinner for `day`, avoiding what's already chosen and recently eaten. */
export function pickDinner(
  recipes: Recipe[],
  day: string,
  chosen: Recipe[],
  recentIds: Set<string>,
  rand: () => number = Math.random,
): Recipe | undefined {
  const pool = dinnerCandidates(recipes)
  let best: Recipe | undefined
  let bestScore = -Infinity
  for (const r of pool) {
    const s = score(r, day, chosen, recentIds, rand)
    if (s > bestScore) {
      best = r
      bestScore = s
    }
  }
  if (best) return best
  // Fewer recipes than days: allow repeats from the recent list rather than leave a gap
  return pool.filter((r) => !chosen.some((c) => c.id === r.id))[0] ?? pool[Math.floor(rand() * pool.length)]
}

/** The new recipe to try this week: the one waiting longest, on the least busy night. */
export function pickToTry(recipes: Recipe[], days: string[], chosen: Recipe[]): { day: string; recipe: Recipe } | undefined {
  if (!days.length || chosen.some((r) => r.toTry)) return
  const waiting = recipes
    .filter((r) => r.toTry && r.ingredients.length > 0 && !chosen.some((c) => c.id === r.id))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const recipe = waiting[0]
  if (!recipe) return
  // new recipes take more attention, so put it on a weekend night when there is one
  const day = days.find((d) => [0, 6].includes(parseDay(d).getDay())) ?? days[0]
  return { day, recipe }
}

export function planDays(recipes: Recipe[], days: string[], alreadyChosen: Recipe[], recentIds: Set<string>, rand: () => number = Math.random) {
  const chosen = [...alreadyChosen]
  const out: { day: string; recipe: Recipe }[] = []
  const tryOne = pickToTry(recipes, days, chosen)
  if (tryOne) {
    chosen.push(tryOne.recipe)
    out.push(tryOne)
  }
  for (const day of days) {
    if (tryOne?.day === day) continue
    const r = pickDinner(recipes, day, chosen, recentIds, rand)
    if (!r) break
    chosen.push(r)
    out.push({ day, recipe: r })
  }
  return out
}
