import { describe, expect, it } from 'vitest'
import { annotateStep, partsToText } from './cookText'
import { parseIngredientBlock } from './ingredients'

const ings = parseIngredientBlock(`2 tbsp olive oil
1 lb boneless skinless chicken breasts
3 cloves garlic, minced
1/4 tsp black pepper
1/2 tsp kosher salt
1 cup heavy cream
1/2 cup grated parmesan cheese
1 red bell pepper, sliced
2 cups fresh spinach`)
const run = (t: string, f = 1) => partsToText(annotateStep(t, ings, f))

describe('annotateStep', () => {
  it('adds amounts to plain mentions', () => {
    expect(run('Add pepper and stir.')).toBe('Add pepper and stir.') // "pepper" is ambiguous (black vs bell)
    expect(run('Season with salt and black pepper.')).toBe('Season with ½ tsp salt and ¼ tsp black pepper.')
    expect(run('Heat the olive oil in a skillet.')).toBe('Heat 2 tbsp olive oil in a skillet.')
  })
  it('uses short names when unambiguous', () => {
    expect(run('Add the chicken and cook 6 minutes.')).toBe('Add 1 lb chicken and cook 6 minutes.')
    expect(run('Stir in the garlic.')).toBe('Stir in 3 cloves garlic.')
    expect(run('Stir in cream and parmesan.')).toBe('Stir in 1 cup cream and ½ cup parmesan.')
    expect(run('Add the spinach until wilted.')).toBe('Add 2 cups spinach until wilted.')
    expect(run('Add the bell pepper.')).toBe('Add 1 bell pepper.')
  })
  it('leaves amounts that are already there', () => {
    expect(run('Add 1 cup heavy cream.')).toBe('Add 1 cup heavy cream.')
    expect(run('Add half of the parmesan, then the rest of the parmesan.')).toBe('Add half of the parmesan, then the rest of the parmesan.')
  })
  it('only the first mention per step, and scales', () => {
    expect(run('Add the cream. Simmer the cream.', 2)).toBe('Add 2 cups cream. Simmer the cream.')
  })
  it('does not guess when an unmeasured ingredient shares the word', () => {
    const ing2 = parseIngredientBlock('1 unit bell pepper\nSalt\nPepper\n2 tsp cooking oil')
    const out = partsToText(annotateStep('Add bell pepper; season with salt and pepper. Cook until cooking through.', ing2))
    expect(out).toBe('Add 1 bell pepper; season with salt and pepper. Cook until cooking through.')
  })
  it('marks added amounts', () => {
    const parts = annotateStep('Add the garlic.', ings)
    expect(parts.filter((p) => p.amount).map((p) => p.text)).toEqual(['3 cloves'])
  })
})
