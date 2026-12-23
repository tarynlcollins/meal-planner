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
  it('adds new ones, flags ones already on the list, skips flagged and ticked today', () => {
    const staples = addStaples([], ['Milk', 'Eggs', 'Bread', 'Bananas', 'Yogurt', 'Butter'])
    const onList = [{ key: 'egg' }, { key: 'extra:bread' }, { key: 'butter' }, { key: 'extra:yogurt' }]
    const plan = planStaples(staples, onList, { butter: '2026-12-23', 'extra:banana': '2026-12-23' }, new Set(['extra:yogurt']), '2026-12-23')
    expect(plan.add).toEqual([{ key: 'extra:milk', name: 'Milk' }])
    expect(plan.flag).toEqual(['extra:milk', 'egg', 'extra:bread'])
    expect(plan.skipped).toBe(3)
  })
  it('brings back staples ticked off on an earlier day', () => {
    const staples = addStaples([], ['Milk', 'Eggs', 'Bread'])
    const onList = [{ key: 'extra:milk' }, { key: 'extra:egg' }, { key: 'extra:bread' }]
    // all 3 flagged at some point; milk + eggs bought on the 20th, bread on an old-style list
    const plan = planStaples(staples, onList, { 'extra:milk': '2026-12-20', 'extra:egg': '2026-12-20', 'extra:bread': '' }, new Set(['extra:milk', 'extra:egg', 'extra:bread']), '2026-12-23')
    expect(plan.flag).toEqual(['extra:milk', 'extra:egg', 'extra:bread'])
    expect(plan.untick).toEqual(['extra:milk', 'extra:egg', 'extra:bread'])
    expect(plan.add).toEqual([])
  })
})
