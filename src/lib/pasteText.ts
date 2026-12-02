/**
 * Turn text copied from a recipe web page into a recipe. Pages differ a lot, so
 * this looks for the usual landmarks ("Ingredients", "Instructions", "Prep time")
 * and makes sensible guesses when they're missing. The result opens in the edit
 * screen so anything odd can be fixed before saving.
 */
import { parseIngredient, parseStepBlock } from './ingredients.js'
import type { Ingredient, RecipeDraft, Step } from './types.js'

const ING_HEAD = /^(ingredients?|what you('|’)ll need|you('|’)ll need)\b[\s:]*$/i
const STEP_HEAD = /^(instructions?|directions?|method|steps|preparation|how to make( it)?)\b[\s:]*$/i
const STOP_HEAD = /^(recipe )?(notes?|tips?|nutrition( facts| information| info)?|video|featured in|reviews?|did you make|more .*recipes|related|storage|equipment|you may also like|keyword|course|cuisine)\b/i
const NOISE = /^(▢|□|☐|print( recipe)?|pin( recipe)?|save|rate( this)?( recipe)?|jump to recipe|read reviews!?|\(\d+\)|\d+x|1x\s*2x\s*3x|us customary|metric|cook mode|prevent your screen from going dark|view|step \d+)$/i
const META = /^(prep(aration)?( time)?|cook(ing)?( time)?|total( time)?|serves|servings?|yield|makes|nutritional info|calories|author|active time)\b/i

const ONLY_QTY = /^(\d+\s+\d+\/\d+|\d+\/\d+|\d*\.?\d+|[½⅓⅔¼¾⅛⅜⅝⅞]|\d+[½⅓⅔¼¾⅛⅜⅝⅞])(\s*(to|-|–)\s*\S+)?(\s+[a-z]{1,12}\.?)?\s*$/i

function minutesIn(s: string): number | undefined {
  const h = s.match(/(\d+(?:\.\d+)?)\s*(hours?|hrs?|h)\b/i)
  const m = s.match(/(\d+)\s*(minutes?|mins?|m)\b/i)
  const total = (h ? parseFloat(h[1]) * 60 : 0) + (m ? parseInt(m[1]) : 0)
  return total > 0 ? Math.round(total) : undefined
}

/** "Prep Time: 15 minutes" or "PREP TIME" followed by "15 minutes" on the next line */
function metaValue(lines: string[], label: RegExp): string | undefined {
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(label)
    if (!m) continue
    const rest = lines[i].slice(m[0].length).replace(/^[\s:]+/, '')
    if (/\d/.test(rest)) return rest
    if (lines[i + 1] && /\d/.test(lines[i + 1]) && lines[i + 1].length < 40) return lines[i + 1]
  }
  return undefined
}

const isSection = (l: string) => l.length < 50 && (/:$/.test(l) || /^for (the )?\w/i.test(l)) && !/^\d/.test(l)

export function recipeFromText(text: string, sourceUrl?: string): Partial<RecipeDraft> {
  const lines = text
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.replace(/^[▢□☐•*\-–]\s*/, '').replace(/\s+/g, ' ').trim())
    .filter((l) => l && !NOISE.test(l))

  const ingAt = lines.findIndex((l) => ING_HEAD.test(l))
  const stepAt = lines.findIndex((l, i) => i > ingAt && STEP_HEAD.test(l))

  let ingLines: string[] = []
  let stepLines: string[] = []

  if (ingAt >= 0) {
    const end = stepAt > ingAt ? stepAt : lines.findIndex((l, i) => i > ingAt && (STOP_HEAD.test(l) || l.length > 140))
    ingLines = lines.slice(ingAt + 1, end > 0 ? end : undefined)
  }
  if (stepAt >= 0) {
    const stop = lines.findIndex((l, i) => i > stepAt && STOP_HEAD.test(l) && l.length < 60)
    stepLines = lines.slice(stepAt + 1, stop > 0 ? stop : undefined)
  }
  if (ingAt < 0 && stepAt < 0) {
    // No headings at all: amounts-first lines are ingredients, sentences are steps.
    for (const l of lines.slice(1)) {
      if (/^[\d½⅓⅔¼¾⅛]/.test(l) && l.length < 120) ingLines.push(l)
      else if (l.length > 30 && /[.!]$/.test(l)) stepLines.push(l)
    }
  }

  // Some pages split "2 cups" and "flour" onto separate lines
  const joined: string[] = []
  for (let i = 0; i < ingLines.length; i++) {
    const l = ingLines[i]
    if (ONLY_QTY.test(l) && ingLines[i + 1] && !ONLY_QTY.test(ingLines[i + 1])) {
      joined.push(`${l} ${ingLines[++i]}`)
    } else if (!META.test(l)) joined.push(l)
  }

  let section: string | undefined
  const ingredients: Ingredient[] = []
  for (const l of joined) {
    if (isSection(l)) {
      section = l.replace(/:$/, '')
      continue
    }
    ingredients.push(parseIngredient(l, section))
  }

  section = undefined
  const steps: Step[] = []
  for (const l of stepLines) {
    if (/^\d+\.?$/.test(l)) continue // step numbers on their own line
    if (isSection(l) && l.length < 40) {
      section = l.replace(/:$/, '')
      continue
    }
    for (const s of parseStepBlock(l)) steps.push({ ...s, section })
  }

  // Title: walk back from the ingredients (or the first detail line) past
  // "Prep time / 15 minutes / Serves / 4" to the recipe's name.
  const anchor = ingAt >= 0 ? ingAt : lines.findIndex((l) => META.test(l))
  let title: string | undefined
  for (let i = (anchor > 0 ? anchor : 1) - 1; i >= 0; i--) {
    const l = lines[i]
    if (META.test(l) || /^\d/.test(l) || /\b(minutes?|mins?|hours?|hrs?|servings?|people)\b/i.test(l)) continue
    if (l.length <= 90 && !/[.!?]$/.test(l)) title = l
    break
  }
  title ??= lines[0]?.length <= 90 ? lines[0] : undefined

  const serv = metaValue(lines, /^(serves|servings?|yield|makes)\b/i)
  const prep = metaValue(lines, /^prep(aration)?( time)?\b/i)
  const cook = metaValue(lines, /^cook(ing)?( time)?\b/i)
  const total = metaValue(lines, /^total( time)?\b/i)
  const prepMinutes = prep ? minutesIn(prep) : undefined
  const cookMinutes = cook ? minutesIn(cook) : undefined
  const totalMinutes = total ? minutesIn(total) : undefined

  return {
    title,
    servings: serv ? parseFloat(serv.match(/\d+/)?.[0] ?? '') || undefined : undefined,
    prepMinutes,
    cookMinutes,
    totalMinutes: totalMinutes && totalMinutes !== (prepMinutes ?? 0) + (cookMinutes ?? 0) ? totalMinutes : undefined,
    ingredients,
    steps,
    sourceUrl: sourceUrl || undefined,
    source: sourceUrl ? 'link' : 'manual',
  }
}
