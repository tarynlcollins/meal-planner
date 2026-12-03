import type { Recipe } from './types'
import type { Idea } from './feeds'

const STOP = new Set('the a an and or with in on of for to my best easy recipe recipes homemade simple quick from style how make made ever minute minutes one pot pan sheet'.split(' '))
export const keywords = (s: string) =>
  s.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.replace(/(ies)$/, 'y').replace(/(?<!s)s$/, ''))

/** What she likes: words from recipes she rated well, favorited or cooked a lot. */
export function tasteProfile(recipes: Recipe[]): Map<string, number> {
  const w = new Map<string, number>()
  for (const r of recipes) {
    const weight = 1 + (r.favorite ? 2 : 0) + Math.max(0, (r.rating || 0) - 2) + Math.min(3, r.timesCooked || 0) - (r.rating && r.rating <= 2 ? 4 : 0)
    for (const k of new Set([...keywords(r.title), ...r.tags.flatMap(keywords), ...(r.cuisine ? keywords(r.cuisine) : [])])) w.set(k, (w.get(k) ?? 0) + weight)
  }
  return w
}

export function scoreIdea(idea: Idea, taste: Map<string, number>): number {
  let s = 0
  for (const k of new Set(keywords(idea.title))) s += Math.log1p(Math.max(0, taste.get(k) ?? 0))
  if (idea.image) s += 1
  if (idea.published) {
    const days = (Date.now() - Date.parse(idea.published)) / 864e5
    if (days >= 0) s += Math.max(0, 2 - days / 30) // a little boost for new posts
  }
  return s
}

export const IDEA_FILTERS: { id: string; label: string; re?: RegExp }[] = [
  { id: 'all', label: 'For you' },
  { id: 'quick', label: 'Quick', re: /\b(quick|easy|weeknight|15|20|30)[- ]?(minute|min)?|one[- ]pan|sheet[- ]pan|skillet|instant pot|air fryer/i },
  { id: 'chicken', label: 'Chicken', re: /chicken|turkey/i },
  { id: 'beef', label: 'Beef & pork', re: /beef|steak|pork|sausage|meatball|bacon|lamb/i },
  { id: 'seafood', label: 'Seafood', re: /salmon|shrimp|fish|cod|tuna|scallop|halibut|tilapia|crab/i },
  { id: 'veg', label: 'Vegetarian', re: /vegetarian|vegan|veggie|tofu|chickpea|lentil|bean|cauliflower|mushroom|halloumi/i },
  { id: 'pasta', label: 'Pasta', re: /pasta|noodle|spaghetti|gnocchi|lasagna|orzo|penne|rigatoni|ravioli|mac/i },
  { id: 'soup', label: 'Soups', re: /soup|stew|chili|chowder|curry|bisque/i },
  { id: 'sweet', label: 'Sweets', re: /cake|cookie|brownie|pie|dessert|bars?\b|muffin|bread|crisp|cobbler/i },
]
