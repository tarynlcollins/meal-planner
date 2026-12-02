/**
 * Reads the schema.org "Recipe" data that almost every recipe website embeds
 * (it's what Google uses for recipe cards). Pure functions: runs on the server
 * (api/import-url.ts) and in tests, no browser needed.
 */
import { parseIngredientBlock, parseStepBlock } from './ingredients.js'
import type { Course, Ingredient, Nutrition, RecipeDraft, Step } from './types.js'
import { newId } from './types.js'

type J = any

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', frac12: '½', frac14: '¼', frac34: '¾', deg: '°', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', eacute: 'é' }

export function cleanText(s: unknown): string {
  if (typeof s !== 'string') return ''
  return s
    .replace(/<\/?(b|i|em|strong|a|span|u|sup|sub)\b[^>]*>/gi, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => {
      if (e[0] === '#') return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))
      return ENTITIES[e.toLowerCase()] ?? m
    })
    .replace(/[ \t ]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim()
}

/** "PT1H30M" -> 90 */
export function isoMinutes(s: unknown): number | undefined {
  if (typeof s !== 'string') return undefined
  const m = s.match(/P(?:(\d+)D)?T?(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?/i)
  if (!m) return undefined
  const total = Math.round((+(m[1] ?? 0)) * 1440 + (+(m[2] ?? 0)) * 60 + (+(m[3] ?? 0)) + (+(m[4] ?? 0)) / 60)
  return total > 0 ? total : undefined
}

const isRecipe = (n: J) => n && (n['@type'] === 'Recipe' || (Array.isArray(n['@type']) && n['@type'].includes('Recipe')))

function findRecipe(node: J): J | undefined {
  if (!node || typeof node !== 'object') return undefined
  if (Array.isArray(node)) {
    for (const x of node) {
      const r = findRecipe(x)
      if (r) return r
    }
    return undefined
  }
  if (isRecipe(node)) return node
  for (const key of ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement', 'item']) {
    const r = findRecipe(node[key])
    if (r) return r
  }
  return undefined
}

export function findRecipeJson(html: string): J | undefined {
  const re = /<script[^>]*type=["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi
  for (const m of html.matchAll(re)) {
    try {
      const r = findRecipe(JSON.parse(m[1].trim()))
      if (r) return r
    } catch {
      // some sites put several objects or stray characters in one block; skip it
    }
  }
  return undefined
}

/**
 * Older recipe plugins mark the recipe up with "microdata" attributes
 * (itemprop="recipeIngredient" etc.) instead of a JSON block. Turn that into
 * the same shape as the JSON version.
 */
export function findRecipeMicrodata(html: string): J | undefined {
  const start = html.search(/itemtype=["']https?:\/\/schema\.org\/Recipe["']/i)
  if (start < 0) return undefined
  const part = html.slice(start, start + 300_000)
  const out: Record<string, J> = { '@type': 'Recipe' }
  const many = new Set(['recipeIngredient', 'ingredients', 'recipeInstructions', 'recipeCategory', 'keywords'])
  const re = /<(\w+)\b([^>]*\bitemprop=["']([^"']+)["'][^>]*)>/gi
  for (const m of part.matchAll(re)) {
    const [, tag, attrs, prop] = m
    if (/\bitemscope\b/i.test(attrs)) continue // nested things like nutrition/author blocks
    const attr = (n: string) => attrs.match(new RegExp(`\\b${n}=["']([^"']*)["']`, 'i'))?.[1]
    let value = attr('content') ?? attr('datetime') ?? (tag.toLowerCase() === 'img' ? attr('src') ?? attr('data-src') : undefined)
    if (value === undefined) {
      const from = m.index! + m[0].length
      const end = part.indexOf(`</${tag}`, from)
      if (end < 0) continue
      value = part.slice(from, end).replace(/<\/(li|p)>|<br\s*\/?>/gi, '\n')
    }
    const key = prop === 'ingredients' ? 'recipeIngredient' : prop
    if (many.has(prop)) (out[key] ??= []).push(value)
    else out[key] ??= value
  }
  return out.name || out.recipeIngredient ? out : undefined
}

/** Any recipe data on the page, in either format. */
export function findRecipeData(html: string): J | undefined {
  return findRecipeJson(html) ?? findRecipeMicrodata(html)
}

function imageUrl(img: J): string | undefined {
  if (!img) return undefined
  if (typeof img === 'string') return img
  if (Array.isArray(img)) {
    // prefer the biggest / first usable one
    const urls = img.map(imageUrl).filter(Boolean) as string[]
    return urls.sort((a, b) => sizeHint(b) - sizeHint(a))[0]
  }
  return img.url || img.contentUrl || img['@id']
}
const sizeHint = (u: string) => +(u.match(/(\d{3,4})x\d{3,4}/)?.[1] ?? 0)

function steps(instr: J): Step[] {
  if (!instr) return []
  if (typeof instr === 'string') return parseStepBlock(cleanText(instr.replace(/<\/(p|li)>|<br\s*\/?>/gi, '\n')))
  const out: Step[] = []
  const walk = (n: J, section?: string) => {
    if (!n) return
    if (typeof n === 'string') {
      for (const s of parseStepBlock(cleanText(n))) out.push({ ...s, section })
      return
    }
    if (Array.isArray(n)) return n.forEach((x) => walk(x, section))
    const type = Array.isArray(n['@type']) ? n['@type'][0] : n['@type']
    if (type === 'HowToSection') return walk(n.itemListElement, cleanText(n.name) || section)
    const text = cleanText(n.text || n.name || n.description)
    if (text) out.push({ id: newId(), section, text })
  }
  walk(instr)
  return out
}

function yieldNumber(y: J): number | undefined {
  const s = Array.isArray(y) ? y.find((x) => /\d/.test(String(x))) : y
  const n = parseFloat(String(s ?? '').match(/\d+(\.\d+)?/)?.[0] ?? '')
  return n > 0 ? n : undefined
}

const COURSES: [RegExp, Course][] = [
  [/breakfast|brunch/i, 'breakfast'], [/lunch/i, 'lunch'], [/dinner|main|entr[eé]e/i, 'dinner'],
  [/side|salad/i, 'side'], [/snack|appetizer/i, 'snack'], [/dessert|baking|cookie|cake/i, 'dessert'],
  [/drink|beverage|cocktail|smoothie/i, 'drink'],
]

const list = (v: J, splitCommas = true): string[] =>
  (Array.isArray(v) ? v : typeof v === 'string' ? (splitCommas ? v.split(',') : [v]) : []).map((x) => cleanText(String(x))).filter(Boolean)

export function recipeFromSchema(r: J, pageUrl: string): RecipeDraft {
  // lines like "For the sauce:" become section headings
  const ingredients: Ingredient[] = parseIngredientBlock(list(r.recipeIngredient ?? r.ingredients, false).join('\n'))
  const category = list(r.recipeCategory).join(' ')
  const course = COURSES.find(([re]) => re.test(category))?.[1]
  const prep = isoMinutes(r.prepTime)
  const cook = isoMinutes(r.cookTime)
  const total = isoMinutes(r.totalTime)
  const n = r.nutrition ?? {}
  const nutrition: Nutrition = {
    calories: cleanText(n.calories)?.replace(/\s*(kcal|calories)$/i, '') || undefined,
    fat: cleanText(n.fatContent) || undefined,
    saturatedFat: cleanText(n.saturatedFatContent) || undefined,
    cholesterol: cleanText(n.cholesterolContent) || undefined,
    sodium: cleanText(n.sodiumContent) || undefined,
    carbohydrate: cleanText(n.carbohydrateContent) || undefined,
    fiber: cleanText(n.fiberContent) || undefined,
    sugar: cleanText(n.sugarContent) || undefined,
    protein: cleanText(n.proteinContent) || undefined,
  }
  const host = new URL(pageUrl).hostname.replace(/^www\./, '')
  const publisher = cleanText(r.publisher?.name) || cleanText(Array.isArray(r.author) ? r.author[0]?.name : r.author?.name)
  const tags = [...new Set([...list(r.keywords), ...list(r.recipeCuisine)].map((t) => t.toLowerCase()).filter((t) => t.length < 30))].slice(0, 8)
  return {
    title: cleanText(r.name) || 'Untitled recipe',
    description: cleanText(r.description) || undefined,
    photoUrl: imageUrl(r.image),
    source: 'link',
    sourceUrl: pageUrl,
    sourceName: publisher || host,
    externalId: pageUrl.replace(/[?#].*$/, ''),
    servings: yieldNumber(r.recipeYield),
    prepMinutes: prep,
    cookMinutes: cook,
    totalMinutes: total && total !== (prep ?? 0) + (cook ?? 0) ? total : undefined,
    course,
    cuisine: list(r.recipeCuisine)[0],
    tags,
    rating: 0,
    favorite: false,
    nutrition: Object.values(nutrition).some(Boolean) ? nutrition : undefined,
    ingredients,
    steps: steps(r.recipeInstructions),
    timesCooked: 0,
  }
}

/** Fallback when a page has no recipe data: at least grab the title and photo. */
export function basicsFromHtml(html: string, pageUrl: string): Partial<RecipeDraft> {
  const meta = (p: string) =>
    html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${p}["'][^>]*content=["']([^"']+)`, 'i'))?.[1] ??
    html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${p}["']`, 'i'))?.[1]
  return {
    title: cleanText(meta('og:title') ?? html.match(/<title>([^<]*)/i)?.[1]) || undefined,
    description: cleanText(meta('og:description') ?? meta('description')) || undefined,
    photoUrl: meta('og:image'),
    sourceUrl: pageUrl,
  }
}
