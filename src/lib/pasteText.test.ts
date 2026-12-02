import { describe, expect, it } from 'vitest'
import { recipeFromText } from './pasteText'

// Shaped like a real copied recipe card: amounts on their own lines, ALL CAPS headings, page junk around it.
const KITCHN_STYLE = `Some article text about why this dish is great.
More Recipes to Try
(163)
READ REVIEWS!
Creamy Lemon Chicken

PREP TIME
15 minutes

COOK TIME
30 minutes to 35 minutes

SERVES
4

NUTRITIONAL INFO
VIEW
INGREDIENTS
2 

large chicken breasts (1 1/2 pounds total)

1 1/2 teaspoons 

kosher salt, divided

3 cloves 

garlic, minced

1 1/4 cups 

heavy cream

INSTRUCTIONS

Season the chicken all over with 1 teaspoon of the salt.

Sear the chicken until browned, 3 to 5 minutes per side.

RECIPE NOTES

Storage: Refrigerate leftovers for up to 4 days.
`

const BLOG_STYLE = `Honey Garlic Chicken
Prep Time: 5 minutes
Cook Time: 10 minutes
Total Time: 15 minutes
Servings: 4 servings
Ingredients
▢ 2 teaspoons olive oil
▢ 1 1/2 pounds chicken breasts, cubed
For the sauce:
▢ 3 tablespoons honey
▢ 1/4 teaspoon red pepper flakes optional
Instructions
1. Heat olive oil in a large skillet.
2. Whisk the honey and pepper flakes.
Notes
Serve with rice.
Nutrition
Calories: 360kcal`

describe('paste recipe text', () => {
  it('handles amounts split onto their own lines', () => {
    const r = recipeFromText(KITCHN_STYLE, 'https://example.com/x')
    expect(r).toMatchObject({ title: 'Creamy Lemon Chicken', servings: 4, prepMinutes: 15, cookMinutes: 30, source: 'link' })
    expect(r.ingredients!.map((i) => [i.qty, i.unit, i.name])).toEqual([
      [2, 'large', 'chicken breasts'], [1.5, 'tsp', 'kosher salt'], [3, 'clove', 'garlic'], [1.25, 'cup', 'heavy cream'],
    ])
    expect(r.steps!.map((s) => s.text)).toEqual([
      'Season the chicken all over with 1 teaspoon of the salt.', 'Sear the chicken until browned, 3 to 5 minutes per side.',
    ])
  })
  it('handles typical blog recipe cards', () => {
    const r = recipeFromText(BLOG_STYLE)
    expect(r).toMatchObject({ title: 'Honey Garlic Chicken', servings: 4, prepMinutes: 5, cookMinutes: 10, totalMinutes: undefined })
    expect(r.ingredients!.map((i) => [i.section, i.name])).toEqual([
      [undefined, 'olive oil'], [undefined, 'chicken breasts'], ['For the sauce', 'honey'], ['For the sauce', 'red pepper flakes'],
    ])
    expect(r.steps!.map((s) => s.text)).toEqual(['Heat olive oil in a large skillet.', 'Whisk the honey and pepper flakes.'])
  })
  it('guesses without headings', () => {
    const r = recipeFromText('Quick Toast\n2 slices bread\n1 tbsp butter\nToast the bread and spread with butter.')
    expect(r.title).toBe('Quick Toast')
    expect(r.ingredients).toHaveLength(2)
    expect(r.steps).toHaveLength(1)
  })
})
