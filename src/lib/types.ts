/**
 * Core data model. Designed with later steps in mind:
 *  - Ingredients are stored structured (qty/unit/name) so the shopping list can
 *    combine amounts across recipes and cooking mode can insert amounts into steps.
 *  - `source` + `sourceUrl` + `externalId` let Plan to Eat / link imports de-duplicate.
 *  - `timesCooked`, `rating`, `lastCookedAt` feed auto-planning variety and taste suggestions.
 */

export type Course = 'breakfast' | 'lunch' | 'dinner' | 'side' | 'snack' | 'dessert' | 'drink' | 'other'

export const COURSES: { id: Course; label: string }[] = [
  { id: 'breakfast', label: 'Breakfast' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'dinner', label: 'Dinner' },
  { id: 'side', label: 'Sides' },
  { id: 'snack', label: 'Snacks' },
  { id: 'dessert', label: 'Desserts' },
  { id: 'drink', label: 'Drinks' },
  { id: 'other', label: 'Other' },
]

export interface Ingredient {
  id: string
  /** Optional sub-heading, e.g. "For the sauce" */
  section?: string
  /** Exactly what the recipe said, e.g. "1 1/2 cups chopped onion, divided" */
  raw: string
  qty?: number
  qtyMax?: number
  unit?: string
  /** The thing you buy, e.g. "onion" */
  name: string
  /** Extra detail, e.g. "chopped", "divided", "to taste" */
  note?: string
}

export interface Step {
  id: string
  section?: string
  text: string
}

export type RecipeSource = 'manual' | 'link' | 'plantoeat'

/** Per serving, as text with units, e.g. { calories: '494', protein: '29.2 g' } */
export interface Nutrition {
  calories?: string
  fat?: string
  saturatedFat?: string
  cholesterol?: string
  sodium?: string
  carbohydrate?: string
  fiber?: string
  sugar?: string
  protein?: string
}

export interface Recipe {
  id: string
  title: string
  description?: string
  photoUrl?: string
  source: RecipeSource
  sourceUrl?: string
  sourceName?: string
  /** Id from the place it was imported from, used to avoid duplicates */
  externalId?: string
  servings?: number
  prepMinutes?: number
  cookMinutes?: number
  totalMinutes?: number
  course?: Course
  cuisine?: string
  tags: string[]
  /** 0 = not rated, 1–5 stars */
  rating: number
  favorite: boolean
  /** saved from Discover and not cooked yet; lives in the To try list, one gets planned each week */
  toTry?: boolean
  notes?: string
  nutrition?: Nutrition
  ingredients: Ingredient[]
  steps: Step[]
  timesCooked: number
  lastCookedAt?: string
  createdAt: string
  updatedAt: string
}

export type RecipeDraft = Omit<Recipe, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }

export function newId(): string {
  return crypto.randomUUID()
}

export function totalTime(r: Pick<Recipe, 'prepMinutes' | 'cookMinutes' | 'totalMinutes'>): number | undefined {
  if (r.totalMinutes) return r.totalMinutes
  const t = (r.prepMinutes ?? 0) + (r.cookMinutes ?? 0)
  return t || undefined
}

export function formatMinutes(min?: number): string {
  if (!min) return ''
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m ? `${h} hr ${m} min` : `${h} hr`
}
