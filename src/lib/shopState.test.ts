import { describe, expect, it } from 'vitest'
import { addExtras, fromLegacy, mealId, tick, untick, type ShopState } from './shopState'
import { shoppingList } from './shopping'
import type { Recipe } from './types'

const empty: ShopState = { extras: [], checked: {} }
const milk = { key: 'extra:milk', name: 'Milk' }
const soap = { key: 'extra:soap', name: 'Soap' }
const entry = (id: string, day: string, recipeId = 'r1') => ({ id, day, slot: 'dinner' as const, recipeId })

describe('shopping list state', () => {
  it('re-adding something bought before puts it back; undo restores the earlier tick', () => {
    const bought = tick(addExtras(empty, [milk]), milk.key, '2026-12-20')
    expect(addExtras(bought, [milk])).toEqual({ extras: [milk], checked: {} })
    const before = { day: '2026-12-20', meals: ['a:r1'] }
    const s = { ...empty, checked: { onion: before } }
    expect(untick(tick(s, 'onion', '2026-12-31', ['b:r1']), 'onion', before)).toEqual(s)
  })

  it('a ticked ingredient stays ticked, but shows again for a dinner planned later', () => {
    const recipe = { id: 'r1', title: 'Soup', ingredients: [{ raw: '2 onions', name: 'onions', qty: 2 }] } as unknown as Recipe
    const s = tick(empty, 'onion', '2026-12-31', ['a:r1'])
    const bought = (k: string, m: string) => !!s.checked[k]?.meals.includes(m)
    expect(shoppingList([{ id: 'a:r1', recipe }], {}, bought).items).toEqual([])
    const [onion] = shoppingList([{ id: 'a:r1', recipe }, { id: 'b:r1', recipe }], {}, bought).items
    expect([onion.amounts, onion.meals]).toEqual(['2', ['b:r1']])
  })
})

describe('bringing over the old per-week lists', () => {
  const plan = [entry('a', '2026-12-31'), entry('b', '2027-01-03'), entry('c', '2027-01-07')]
  const rows = [
    { key: 'extras:2026-12-10', value: [{ key: 'extra:old', name: 'Old' }], updatedAt: '2026-12-10T20:00:00Z' },
    { key: 'extras:2026-12-31', value: [milk, soap], updatedAt: '2027-01-01T04:00:00+00:00' },
    { key: 'checked:2026-12-31', value: { onion: '2026-12-31', 'extra:milk': '2026-12-31' }, updatedAt: '2027-01-01T05:00:00+00:00' },
  ]
  it("brings back last night's items and ticks, not weeks-old ones", () => {
    const s = fromLegacy(rows, plan)
    expect(s.extras).toEqual([milk, soap])
    expect(s.checked).toEqual({
      'extra:milk': { day: '2026-12-31', meals: [] },
      // Jan 7 wasn't on that list yet, so its onions still need buying
      onion: { day: '2026-12-31', meals: [mealId(plan[0]), mealId(plan[1])] },
    })
  })
  it('also keeps what was added after the reset', () => {
    const s = fromLegacy([...rows, { key: 'extras:2027-01-01', value: [milk], updatedAt: '2027-01-01T22:00:00Z' }], plan)
    expect(s.extras).toEqual([milk, soap])
    expect(Object.keys(s.checked)).toEqual(['onion'])
  })
  it('works with nothing saved', () => expect(fromLegacy([], [])).toEqual(empty))
})
