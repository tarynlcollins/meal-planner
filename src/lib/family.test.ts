import { describe, expect, it } from 'vitest'
import { DEFAULT_CATEGORIES, estimateStep, gearList, grownUpQuestion, kidsPlates, pullList, scheduleLine, type Dish } from './family'
import { parseIngredientBlock, parseStepBlock } from './ingredients'
import type { Recipe } from './types'

const recipe = (id: string, title: string, ings: string, steps: string): Recipe => ({
  id, title, source: 'manual', tags: [], rating: 0, favorite: false, timesCooked: 0, createdAt: '', updatedAt: '',
  ingredients: parseIngredientBlock(ings), steps: parseStepBlock(steps),
})
const dish = (r: Recipe, i: number): Dish => ({ recipe: r, factor: 1, forWho: ['You'], color: `c${i}` })

const salmon = recipe('s', 'Salmon', '4 salmon fillets\n2 tbsp olive oil\n1/4 tsp black pepper',
  'Preheat the oven to 400°F and line a baking sheet.\nPlace the salmon on the sheet and drizzle with the olive oil.\nSprinkle with pepper.\nBake until the salmon flakes easily, 12 to 15 minutes.')
const mac = recipe('m', 'Mac and cheese', '8 oz macaroni\n2 tbsp butter\n1 cup shredded cheddar\n1/2 cup milk',
  'Cook the macaroni in a large pot of salted water for 8 minutes, then drain.\nMelt the butter in the pot.\nStir in the milk and cheddar until smooth.\nToss in the macaroni.')
const salad = recipe('g', 'Salad', '1 head romaine\n1 cucumber', 'Chop the romaine and cucumber.\nToss together in a bowl.')

describe('estimateStep', () => {
  it('reads times and whether you can walk away', () => {
    expect(estimateStep('Bake until golden, 12 to 15 minutes.')).toEqual({ minutes: 15, passive: true })
    expect(estimateStep('Cook 2 to 3 minutes per side.')).toEqual({ minutes: 6, passive: false })
    expect(estimateStep('Simmer for 1 hour.')).toEqual({ minutes: 60, passive: true })
    expect(estimateStep('Preheat the oven to 425°F.')).toEqual({ minutes: 10, passive: true })
    expect(estimateStep('Stir in the cheese.').passive).toBe(false)
  })
})

describe('scheduleLine', () => {
  const line = scheduleLine([dish(mac, 0), dish(salmon, 1), dish(salad, 2)])
  it('keeps every step, in each recipe’s own order', () => {
    expect(line).toHaveLength(10)
    for (const id of ['s', 'm', 'g']) {
      const ns = line.filter((s) => s.key.startsWith(id + ':')).map((s) => s.n)
      expect(ns).toEqual([...ns].sort((a, b) => a - b))
    }
  })
  it('starts the oven first, and fits other work in while things bake', () => {
    expect(line[0].text).toMatch(/Preheat/)
    const bake = line.find((s) => /Bake/.test(s.text))!
    const during = line.filter((s) => s.at > bake.at && s.at < bake.at + bake.minutes)
    expect(during.length).toBeGreaterThan(0)
  })
  it('puts amounts into the steps', () => {
    const s = line.find((x) => /Melt/.test(x.text))!
    expect(s.parts.map((p) => p.text).join('')).toBe('Melt 2 tbsp butter in the pot.')
  })
})

describe('pull list and gear', () => {
  it('lists every ingredient with each dish’s amount, sorted by where it lives', () => {
    const p = pullList([dish(mac, 0), dish(salmon, 1)])
    const names = p.map((x) => x.name)
    expect(names).toContain('Butter')
    expect(names).toContain('Olive oil') // unlike the shopping list, the pull list keeps oil and pepper
    expect(p[0].spot).toBe('Fridge')
  })
  it('spots the oven temperature and equipment', () => {
    const g = gearList([dish(mac, 0), dish(salmon, 1), dish(salad, 2)])
    expect(g.find((x) => x.name === 'Oven')?.detail).toBe('400°F')
    expect(g.map((x) => x.name)).toEqual(expect.arrayContaining(['Baking sheet', 'Large pot', 'Colander', 'Mixing bowl']))
  })
})

describe('grownUpQuestion', () => {
  it('asks a times table', () => {
    const { q, a } = grownUpQuestion(() => 0.5)
    expect(q).toBe('8 × 8')
    expect(a).toBe(64)
  })
})

describe('kidsPlates', () => {
  const emma = { id: 'e', name: 'Emma', emoji: '🦊' }
  const jack = { id: 'j', name: 'Jack', emoji: '🐻' }
  it('makes each item once for everyone who picked it', () => {
    const r = kidsPlates([{ kid: emma, items: ['bagel', 'apple', 'milk'] }, { kid: jack, items: ['bagel', 'banana'] }], DEFAULT_CATEGORIES)!
    expect(r.steps.map((s) => s.text)).toContain('Bagel ×2 (Emma, Jack): Slice the bagel and toast it.')
    expect(r.steps.map((s) => s.text)).toContain('Banana (Jack): put it on the plate.')
    const bagels = r.ingredients.find((i) => i.name === 'bagel')!
    expect(bagels.qty).toBe(2)
    const line = scheduleLine([{ recipe: r, factor: 1, forWho: [], color: 'x', kids: true }])
    expect(line[0].parts.map((p) => p.text).join('')).toBe('Bagel ×2 (Emma, Jack): Slice the bagel and toast it.')
    const p = pullList([{ recipe: r, factor: 1, forWho: ['Emma', 'Jack'], color: 'x', kids: true }])
    expect(p.map((x) => x.name)).toEqual(expect.arrayContaining(['Bagel', 'Cream cheese', 'Apple', 'Banana', 'Milk']))
  })
  it('is empty with no orders', () => {
    expect(kidsPlates([], DEFAULT_CATEGORIES)).toBeNull()
  })
})
