import { describe, expect, it } from 'vitest'
import { parseIngredient, formatQty, parseIngredientBlock, displayIngredient } from './ingredients'

describe('parseIngredient', () => {
  const cases: [string, Partial<ReturnType<typeof parseIngredient>>][] = [
    ['1 1/2 cups chopped onion', { qty: 1.5, unit: 'cup', name: 'chopped onion' }],
    ['¼ tsp black pepper', { qty: 0.25, unit: 'tsp', name: 'black pepper' }],
    ['1½ tablespoons olive oil', { qty: 1.5, unit: 'tbsp', name: 'olive oil' }],
    ['2-3 cloves garlic, minced', { qty: 2, qtyMax: 3, unit: 'clove', name: 'garlic', note: 'minced' }],
    ['1 (14 oz) can diced tomatoes', { qty: 1, unit: 'can', name: 'diced tomatoes', note: '14 oz' }],
    ['2 large eggs', { qty: 2, unit: 'large', name: 'eggs' }],
    ['salt to taste', { qty: undefined, name: 'salt', note: 'to taste' }],
    ['1 lb boneless skinless chicken thighs', { qty: 1, unit: 'lb', name: 'boneless skinless chicken thighs' }],
    ['3 T butter', { qty: 3, unit: 'tbsp', name: 'butter' }],
    ['3 t sugar', { qty: 3, unit: 'tsp', name: 'sugar' }],
    ['a pinch of salt', { qty: 1, unit: 'pinch', name: 'salt' }],
    ['0.5 cup milk', { qty: 0.5, unit: 'cup', name: 'milk' }],
    ['1 tomato', { qty: 1, unit: undefined, name: 'tomato' }],
    ['1-1/2 pounds chicken breasts, or thighs', { qty: 1.5, unit: 'lb', name: 'chicken breasts', note: 'or thighs' }],
    ['1-10.5 ounce can cream of chicken soup', { qty: 1, qtyMax: undefined, unit: 'can', name: 'cream of chicken soup', note: '10.5 oz' }],
    ['1 can (14-ounce) coconut milk', { qty: 1, unit: 'can', name: 'coconut milk', note: '14-ounce' }],
    ['Info ½ oz. Smoked Almonds', { qty: 0.5, unit: 'oz', name: 'Smoked Almonds' }],
    ['1 box mini potato gnocchi, (16-ounce)', { qty: 1, unit: 'box', name: 'mini potato gnocchi', note: '16-ounce' }],
    ['1⁄2 tsp paprika', { qty: 0.5, unit: 'tsp', name: 'paprika' }],
    ['1 cup cilantro (optional)', { qty: 1, unit: 'cup', name: 'cilantro', note: 'optional' }],
  ]
  for (const [input, want] of cases) {
    it(input, () => expect(parseIngredient(input)).toMatchObject(want))
  }
})

describe('sections and display', () => {
  it('reads section headings', () => {
    const list = parseIngredientBlock('For the sauce:\n1 cup tomato sauce\n\nTopping:\n1 cup cheese')
    expect(list.map((i) => i.section)).toEqual(['For the sauce', 'Topping'])
  })
  it('formats nicely', () => {
    expect(formatQty(1.5)).toBe('1½')
    expect(formatQty(0.3333)).toBe('⅓')
    expect(formatQty(2)).toBe('2')
  })
  it('scales', () => {
    expect(displayIngredient(parseIngredient('1/2 cup rice'), 2)).toEqual({ amount: '1 cup', text: 'rice' })
    expect(displayIngredient(parseIngredient('1 cup rice'), 2)).toEqual({ amount: '2 cups', text: 'rice' })
  })
})
