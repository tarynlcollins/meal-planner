import { describe, expect, it } from 'vitest'
import { parsePlanToEatCsv } from './plantoeat'
import { findRecipeJson, findRecipeData, isoMinutes, recipeFromSchema, basicsFromHtml } from './schemaRecipe'
import { recipeFromClip } from './importer'

const CSV = `﻿Title,Course,Cuisine,Main Ingredient,Description,Source,Url,Url Host,Prep Time,Cook Time,Total Time,Servings,Yield,Ingredients,Directions,Tags,Rating,Public Url,Photo Url,Private,Calories,Protein,Created At,Updated At
Test Tacos,Main Course,,Chicken,Tasty.,https://example.com/tacos,https://example.com/tacos,example.com,15.0,240.0,255.0,4,4,"2 lb chicken breasts
1 packet taco seasoning

Slaw:
1/2 head cabbage, shredded","- Put chicken in slow cooker.
- Cook on low 4 hours.","Crock Pot, Delete?",4,https://app.plantoeat.com/recipes/123,https://images.example.com/a.jpg,no,494,29.2 g,2019-06-18,2024-09-27
Bare,,,,,,,,0.0,0.0,0.0,1,,salt,,,,https://app.plantoeat.com/recipes/456,,no,,,2019-06-18,2024-09-27
`

describe('Plan to Eat import', () => {
  const [tacos, bare] = parsePlanToEatCsv(CSV)
  it('maps the basics', () => {
    expect(tacos.draft).toMatchObject({
      title: 'Test Tacos', course: 'dinner', servings: 4, prepMinutes: 15, cookMinutes: 240, totalMinutes: undefined,
      externalId: '123', source: 'plantoeat', sourceUrl: 'https://example.com/tacos', rating: 4, photoUrl: 'https://images.example.com/a.jpg',
      nutrition: { calories: '494', protein: '29.2 g' },
    })
    expect(tacos.draft.tags).toEqual(['crock pot', 'chicken'])
  })
  it('keeps sections and cleans steps', () => {
    expect(tacos.draft.ingredients.map((i) => i.section)).toEqual([undefined, undefined, 'Slaw'])
    expect(tacos.draft.steps.map((s) => s.text)).toEqual(['Put chicken in slow cooker.', 'Cook on low 4 hours.'])
  })
  it('flags Delete? recipes', () => {
    expect(tacos.flaggedDelete).toBe(true)
    expect(bare.flaggedDelete).toBe(false)
    expect(bare.draft.prepMinutes).toBeUndefined()
  })
})

const PAGE = `<html><head><title>Best Soup | Site</title>
<meta property="og:image" content="https://site.com/og.jpg">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebPage"},{"@type":["Recipe"],"name":"Best &amp; Easiest Soup","image":["https://site.com/s-300x300.jpg","https://site.com/s-1200x800.jpg"],
"recipeYield":["4","4 bowls"],"prepTime":"PT10M","cookTime":"PT1H","totalTime":"PT1H10M","recipeCategory":"Dinner","recipeCuisine":"Mexican","keywords":"soup, easy",
"recipeIngredient":["1 lb chicken","2 cups broth","1/4 tsp pepper"],
"recipeInstructions":[{"@type":"HowToSection","name":"Soup","itemListElement":[{"@type":"HowToStep","text":"Simmer the chicken in broth."},{"@type":"HowToStep","text":"Add <b>pepper</b>."}]}],
"nutrition":{"calories":"300 kcal","proteinContent":"20 g"},"publisher":{"name":"Site Kitchen"}}]}</script></head></html>`

describe('link import', () => {
  it('reads schema.org recipes', () => {
    const r = recipeFromSchema(findRecipeJson(PAGE), 'https://www.site.com/soup?utm=x')
    expect(r).toMatchObject({
      title: 'Best & Easiest Soup', servings: 4, prepMinutes: 10, cookMinutes: 60, totalMinutes: undefined, course: 'dinner',
      photoUrl: 'https://site.com/s-1200x800.jpg', sourceName: 'Site Kitchen', externalId: 'https://www.site.com/soup', source: 'link',
      nutrition: { calories: '300', protein: '20 g' },
    })
    expect(r.ingredients[2]).toMatchObject({ qty: 0.25, unit: 'tsp', name: 'pepper' })
    expect(r.steps).toMatchObject([{ section: 'Soup', text: 'Simmer the chicken in broth.' }, { section: 'Soup', text: 'Add pepper.' }])
    expect(r.tags).toEqual(['soup', 'easy', 'mexican'])
  })
  it('handles plain-string instructions and durations', () => {
    expect(isoMinutes('PT1H30M')).toBe(90)
    expect(isoMinutes('P0DT0H45M')).toBe(45)
    expect(isoMinutes('PT900S')).toBe(15)
    expect(isoMinutes('PT2100S')).toBe(35)
    const r = recipeFromSchema({ '@type': 'Recipe', name: 'X', recipeInstructions: '<p>One.</p><p>Two.</p>' }, 'https://a.com/x')
    expect(r.steps.map((s) => s.text)).toEqual(['One.', 'Two.'])
  })
  it('falls back to page basics', () => {
    expect(findRecipeJson('<html></html>')).toBeUndefined()
    expect(basicsFromHtml(PAGE, 'https://site.com/soup')).toMatchObject({ title: 'Best Soup | Site', photoUrl: 'https://site.com/og.jpg' })
  })
})

const MICRO = `<div itemscope itemtype="http://schema.org/Recipe"><div itemprop="name" class="x">Crunchy Chicken</div>
<img itemprop="image" src="https://site.com/c.jpg"><span itemprop="recipeYield">4</span>
<meta itemprop="prepTime" content="PT15M">
<ul><li class="ingredient" itemprop="ingredients">8 chicken drumsticks</li><li itemprop="ingredients">1 cup flour<br></li>
<li itemprop="ingredients">For the sauce:</li><li itemprop="ingredients">&frac14; cup honey</li></ul>
<div itemprop="nutrition" itemscope itemtype="http://schema.org/NutritionInformation"><span itemprop="calories">300</span></div>
<ol><li itemprop="recipeInstructions">Heat oven to 425F.</li><li itemprop="recipeInstructions">Bake <b>50</b> minutes.</li></ol></div>`

describe('older microdata recipes', () => {
  it('reads them', () => {
    const r = recipeFromSchema(findRecipeData(MICRO), 'https://site.com/chicken/')
    expect(r).toMatchObject({ title: 'Crunchy Chicken', servings: 4, prepMinutes: 15, photoUrl: 'https://site.com/c.jpg' })
    expect(r.ingredients.map((i) => [i.section, i.qty, i.name])).toEqual([
      [undefined, 8, 'chicken drumsticks'], [undefined, 1, 'flour'], ['For the sauce', 0.25, 'honey'],
    ])
    expect(r.steps.map((s) => s.text)).toEqual(['Heat oven to 425F.', 'Bake 50 minutes.'])
  })
  it('reads what the Save to Basil button sends', () => {
    const h = PAGE.match(/<script[\s\S]*<\/script>/)![0]
    const hash = '#clip=' + encodeURIComponent(JSON.stringify({ u: 'https://site.com/soup', h }))
    expect(recipeFromClip(hash)?.title).toBe('Best & Easiest Soup')
  })
})
