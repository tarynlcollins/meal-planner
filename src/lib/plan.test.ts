import { describe, expect, it } from 'vitest'
import { buildList, normalizeName, aisleFor, shoppingList } from './shopping'
import { planDays, proteinOf } from './autoplan'
import { parseIngredientBlock } from './ingredients'
import { displacedDay, nextOpenDay } from './planRepo'
import type { Recipe } from './types'

const R = (title: string, ing: string, extra: Partial<Recipe> = {}): Recipe => ({
  id: title, title, tags: [], rating: 0, favorite: false, timesCooked: 0, source: 'manual', steps: [],
  ingredients: parseIngredientBlock(ing), createdAt: '', updatedAt: '', course: 'dinner', servings: 4, ...extra,
})

describe('shopping list', () => {
  it('normalizes names', () => {
    expect(normalizeName('Boneless Skinless Chicken Breasts')).toBe('chicken breast')
    expect(normalizeName('tomatoes')).toBe('tomato')
    expect(normalizeName('garlic')).toBe('garlic')
  })
  it('adds amounts across recipes and units', () => {
    const items = buildList([
      { recipe: R('A', '1 lb chicken breasts\n2 tbsp olive oil\n1 cup heavy cream\nsalt') },
      { recipe: R('B', '8 oz boneless skinless chicken breasts\n1 tbsp olive oil\n3 cloves garlic\n2 cloves garlic, minced') },
    ])
    const by = Object.fromEntries(items.map((i) => [i.key, i]))
    expect(by['chicken breast'].amounts).toBe('1½ lb')
    expect(by['olive oil']).toBeUndefined() // always left off
    expect(by['garlic'].amounts).toBe('5 cloves')
    expect(by['heavy cream'].aisle).toBe('Dairy & Eggs')
    expect(by['salt']).toBeUndefined()
    expect(by['heavy cream'].amounts).toBe('1 cup')
    expect(by['chicken breast'].recipes.map((r) => r.title)).toEqual(['A', 'B'])
  })
  it('applies renames, per-recipe skips and never-list', () => {
    const a = R('A', '1/2 cup red pepper crema\n1 cup ricotta\n1 tbsp vanilla')
    const b = R('B', '1 cup sour cream\n1 cup ricotta')
    const { items, hidden } = shoppingList([{ recipe: a }, { recipe: b }], {
      renames: { 'red pepper crema': 'Sour cream' },
      skips: { A: ['ricotta'] },
      never: ['vanilla'],
    })
    const by = Object.fromEntries(items.map((i) => [i.key, i]))
    expect(by['sour cream'].amounts).toBe('1½ cups')
    expect(by['sour cream'].recipes).toHaveLength(2)
    expect(by['ricotta'].recipes.map((r) => r.title)).toEqual(['B'])
    expect(by['vanilla']).toBeUndefined()
    expect(hidden.map((h) => h.key).sort()).toEqual(['ricotta', 'vanilla'])
  })
  it('scales by servings', () => {
    const items = buildList([{ recipe: R('A', '1 cup rice'), servings: 8 }])
    expect(items[0].amounts).toBe('2 cups')
  })
  it('guesses aisles', () => {
    expect(aisleFor('yellow onion')).toBe('Produce')
    expect(aisleFor('diced tomato')).toBe('Canned & Jarred')
    expect(aisleFor('frozen peas')).toBe('Frozen')
    expect(aisleFor('spaghetti')).toBe('Pasta, Rice & Grains')
  })
})

describe('auto plan', () => {
  const recipes = [
    R('Chicken Tacos', '1 lb chicken'), R('Chicken Pasta', '1 lb chicken'), R('Beef Stew', '2 lb beef', { cookMinutes: 180 }),
    R('Salmon Bowl', '1 lb salmon'), R('Pork Chops', '4 pork chops'), R('Veggie Curry', '1 can chickpeas'),
    R('Turkey Meatloaf', '1 lb ground turkey'), R('Pancakes', '2 cups flour', { course: 'breakfast' }),
  ]
  it('fills a week with variety and no repeats', () => {
    let seed = 1
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    const days = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']
    const out = planDays(recipes, days, [], new Set(), rand)
    expect(out).toHaveLength(7)
    expect(new Set(out.map((o) => o.recipe.id)).size).toBe(7)
    expect(out.some((o) => o.recipe.title === 'Pancakes')).toBe(false)
    expect(proteinOf(recipes[2])).toBe('beef')
  })
  it('avoids recent meals', () => {
    const out = planDays(recipes, ['2026-12-12'], [], new Set(recipes.filter((r) => r.title !== 'Salmon Bowl').map((r) => r.id)))
    expect(out[0].recipe.title).toBe('Salmon Bowl')
  })
  it('adds exactly one To try recipe a week, on the weekend', () => {
    const withTry = [...recipes, R('New Gnocchi', '1 lb gnocchi', { toTry: true, createdAt: '2026-12-01' }), R('New Soup', '1 qt broth', { toTry: true, createdAt: '2026-12-02' })]
    const days = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']
    const out = planDays(withTry, days, [], new Set())
    const tries = out.filter((o) => o.recipe.toTry)
    expect(tries.map((o) => [o.recipe.title, o.day])).toEqual([['New Gnocchi', '2026-12-12']])
    expect(out).toHaveLength(7)
    // already has one this week: no second
    expect(planDays(withTry, ['2026-12-13'], [withTry[8]], new Set()).some((o) => o.recipe.toTry)).toBe(false)
  })
})

describe('moving dinners', () => {
  const meal = (day: string) => ({ id: 'm', day, slot: 'dinner' as const, recipeId: 'r' })
  it('finds the next open day, across a month end', () => {
    expect(nextOpenDay('2026-12-30', new Set(['2026-12-30', '2026-12-31']))).toBe('2027-01-01')
    expect(nextOpenDay('2026-12-30', new Set())).toBe('2026-12-30')
  })
  it('trades places between upcoming nights, and when moving back to a past day', async () => {
    expect(await displacedDay(meal('2026-12-23'), '2026-12-25', '2026-12-22')).toBe('2026-12-23')
    expect(await displacedDay(meal('2026-12-23'), '2026-12-20', '2026-12-22')).toBe('2026-12-23')
    expect(await displacedDay(meal('2026-12-19'), '2026-12-20', '2026-12-22')).toBe('2026-12-19')
  })
})
