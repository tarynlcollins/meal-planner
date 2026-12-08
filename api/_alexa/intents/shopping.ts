/** Shopping list by voice: "Alexa, ask my basil to add milk and eggs". */
import { normalizeName, shoppingList, type ListRules } from '../../../src/lib/shopping.js'
import { parseSpokenItems, sayList } from '../../../src/lib/voiceItems.js'
import { ask, say, type AlexaReply } from '../response.js'
import type { IntentContext } from './types.js'

/** Items added by voice. Not tied to a week: they stay on the list until ticked off. */
export const VOICE_KEY = 'voiceExtras'
export interface VoiceExtra { key: string; name: string; addedAt: string; doneOn?: string }

export const voiceKey = (name: string) => `extra:${normalizeName(name)}`
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Keys of everything this week's planned recipes already put on the list. */
async function recipeKeys(ctx: IntentContext): Promise<Set<string>> {
  const rows = (await ctx.store.plan(ctx.today, ctx.addDays(ctx.today, 6))).filter((r) => r.recipe_id)
  const recipes = await ctx.store.recipes([...new Set(rows.map((r) => r.recipe_id as string))])
  const byId = new Map(recipes.map((r) => [r.id, r]))
  const meals = rows.flatMap((r) => (byId.has(r.recipe_id!) ? [{ recipe: byId.get(r.recipe_id!)!, servings: r.servings ?? undefined }] : []))
  const rules = (await ctx.store.getKv<ListRules>('listRules')) ?? {}
  return new Set(shoppingList(meals, rules).items.map((i) => i.key))
}

export async function addItems(ctx: IntentContext): Promise<AlexaReply> {
  const items = parseSpokenItems(ctx.slot('items'))
  if (!items.length) return ask('What should I add to your shopping list?', 'You can say, add milk and eggs.')

  const [voice, fromRecipes] = await Promise.all([ctx.store.getKv<VoiceExtra[]>(VOICE_KEY).then((v) => v ?? []), recipeKeys(ctx)])
  const added: string[] = []
  const already: string[] = []
  const next = [...voice]
  for (const item of items) {
    const key = voiceKey(item)
    const existing = next.findIndex((x) => x.key === key)
    const stillOnList = existing >= 0 && !next[existing].doneOn
    if (fromRecipes.has(normalizeName(item)) || stillOnList || added.some((a) => voiceKey(a) === key)) {
      already.push(item)
      continue
    }
    const entry: VoiceExtra = { key, name: capital(item), addedAt: ctx.now.toISOString() }
    if (existing >= 0) next[existing] = entry // bought before, needed again
    else next.push(entry)
    added.push(item)
  }
  if (added.length) await ctx.store.setKv(VOICE_KEY, next)

  const parts: string[] = []
  if (added.length) parts.push(`Added ${sayList(added)} to your shopping list.`)
  if (already.length) {
    const one = already.length === 1
    parts.push(added.length ? `${capital(sayList(already))} ${one ? 'was' : 'were'} already on it.` : `${capital(sayList(already))} ${one ? 'is' : 'are'} already on your list.`)
  }
  return say(parts.join(' '), 'Shopping list')
}

export const shoppingIntents = {
  AddItemsIntent: addItems,
}
