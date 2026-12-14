import { describe, expect, it } from 'vitest'
import { addStaples, planStaples, splitItems } from './staples'

describe('staples', () => {
  it('splits typed items', () => {
    expect(splitItems('Milk, eggs\n- Bread;; ')).toEqual(['Milk', 'eggs', 'Bread'])
  })
  it('does not add the same staple twice', () => {
    const list = addStaples([], ['Eggs', 'milk'])
    expect(addStaples(list, ['egg', 'Bananas']).map((s) => s.name)).toEqual(['Eggs', 'milk', 'Bananas'])
  })
  it('adds new ones, flags ones already on the list, skips ticked/flagged', () => {
    const staples = addStaples([], ['Milk', 'Eggs', 'Bread', 'Bananas', 'Yogurt', 'Butter'])
    const onList = [{ key: 'egg' }, { key: 'extra:bread' }, { key: 'butter' }, { key: 'extra:yogurt' }]
    const plan = planStaples(staples, onList, new Set(['butter', 'extra:banana']), new Set(['extra:yogurt']))
    expect(plan.add).toEqual([{ key: 'extra:milk', name: 'Milk' }])
    expect(plan.flag).toEqual(['extra:milk', 'egg', 'extra:bread'])
    expect(plan.skipped).toBe(3)
  })
})
