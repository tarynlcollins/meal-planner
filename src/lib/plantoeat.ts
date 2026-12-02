import Papa from 'papaparse'
import { parseIngredientBlock, parseStepBlock } from './ingredients'
import type { Course, Nutrition, RecipeDraft } from './types'

const COURSE_MAP: Record<string, Course> = {
  'main course': 'dinner', 'main dish': 'dinner', dinner: 'dinner', entree: 'dinner',
  lunch: 'lunch', breakfast: 'breakfast', brunch: 'breakfast',
  'side dishes': 'side', 'side dish': 'side', side: 'side', salad: 'side', salads: 'side', soup: 'dinner',
  snacks: 'snack', snack: 'snack', appetizer: 'snack', appetizers: 'snack',
  dessert: 'dessert', desserts: 'dessert', drinks: 'drink', beverages: 'drink',
}

type Row = Record<string, string>

const mins = (s?: string) => {
  const n = Math.round(parseFloat(s ?? ''))
  return n > 0 ? n : undefined
}

/** Recipe id from "https://app.plantoeat.com/recipes/20422950" */
const pteId = (r: Row) => r['Public Url']?.match(/recipes\/(\d+)/)?.[1] || r['Title']

export interface PlanToEatRecipe {
  draft: RecipeDraft
  /** Tagged "Delete?" in Plan to Eat, so we suggest leaving it out */
  flaggedDelete: boolean
}

export function parsePlanToEatCsv(text: string): PlanToEatRecipe[] {
  const { data } = Papa.parse<Row>(text.replace(/^﻿/, ''), { header: true, skipEmptyLines: true })
  return data
    .filter((r) => r['Title']?.trim())
    .map((r) => {
      const rawTags = (r['Tags'] ?? '').split(',').map((t) => t.trim()).filter(Boolean)
      const flaggedDelete = rawTags.some((t) => /^delete\??$/i.test(t))
      const courseKey = (r['Course'] ?? '').trim().toLowerCase()
      const tags = new Set(
        [...rawTags.filter((t) => !/^delete\??$/i.test(t)), r['Main Ingredient'], courseKey === 'salad' ? 'salad' : '']
          .map((t) => (t ?? '').trim().toLowerCase())
          .filter((t) => t && t !== courseKey),
      )
      const nutrition: Nutrition = {
        calories: r['Calories'] || undefined,
        fat: r['Fat'] || undefined,
        saturatedFat: r['Saturated Fat'] || undefined,
        cholesterol: r['Cholesterol'] || undefined,
        sodium: r['Sodium'] || undefined,
        carbohydrate: r['Carbohydrate'] || undefined,
        fiber: r['Fiber'] || undefined,
        sugar: r['Sugar'] || undefined,
        protein: r['Protein'] || undefined,
      }
      const hasNutrition = Object.values(nutrition).some(Boolean)
      const url = r['Url'] || (r['Source']?.startsWith('http') ? r['Source'] : '')
      const total = mins(r['Total Time'])
      const prep = mins(r['Prep Time'])
      const cook = mins(r['Cook Time'])
      const rating = Math.round(parseFloat(r['Rating'] ?? '')) || 0
      const draft: RecipeDraft = {
        title: r['Title'].trim(),
        description: r['Description']?.trim() || undefined,
        photoUrl: r['Photo Url']?.trim() || undefined,
        source: 'plantoeat',
        externalId: pteId(r),
        sourceUrl: url || undefined,
        sourceName: r['Url Host'] || (!url && r['Source'] ? r['Source'] : undefined),
        servings: parseFloat(r['Servings']) || undefined,
        prepMinutes: prep,
        cookMinutes: cook,
        totalMinutes: total && total !== (prep ?? 0) + (cook ?? 0) ? total : undefined,
        course: COURSE_MAP[courseKey],
        cuisine: r['Cuisine']?.trim() || undefined,
        tags: [...tags],
        rating: Math.min(5, Math.max(0, rating)),
        favorite: rating >= 5,
        nutrition: hasNutrition ? nutrition : undefined,
        ingredients: parseIngredientBlock(r['Ingredients'] ?? ''),
        steps: parseStepBlock(r['Directions'] ?? ''),
        timesCooked: 0,
      }
      return { draft, flaggedDelete }
    })
}
