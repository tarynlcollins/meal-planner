/** Shopping list by voice: "Alexa, ask my basil to add milk and eggs". */
import { normalizeName, shoppingList, type ListRules } from '../../../src/lib/shopping.js'
import { parseSpokenItems, sayList } from '../../../src/lib/voiceItems.js'
import { planStaples, STAPLES_KV, type Staple } from '../../../src/lib/staples.js'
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
  if (items.length === 1 && STAPLES_PHRASE.test(items[0])) return addStaplesByVoice(ctx)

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

/** "add my staples", "add all my staples", "add the usual" -> the Staples list, not an item called "staples" */
const STAPLES_PHRASE = /^(?:(?:all|all of|the|my|our)\s+)*(?:staples?|staple items|regular items|regulars|usual items|usuals|usual)$/

/** Same as the "Add my staples" button: every staple goes on the list, flagged to check at home. */
async function addStaplesByVoice(ctx: IntentContext): Promise<AlexaReply> {
  const [staples, voice, fromRecipes, flags] = await Promise.all([
    ctx.store.getKv<Staple[]>(STAPLES_KV).then((v) => v ?? []),
    ctx.store.getKv<VoiceExtra[]>(VOICE_KEY).then((v) => v ?? []),
    recipeKeys(ctx),
    ctx.store.getKv<Record<string, string>>('checkAtHome').then((v) => v ?? {}),
  ])
  if (!staples.length) return say("You don't have any staples yet. Add them on the Staples tab in Basil.", 'Staples')
  const active = voice.filter((v) => !v.doneOn)
  const onList = [...[...fromRecipes].map((key) => ({ key })), ...active]
  const doneToday = Object.fromEntries(voice.filter((v) => v.doneOn === ctx.today).map((v) => [v.key, ctx.today]))
  const plan = planStaples(staples, onList, doneToday, new Set(Object.keys(flags)), ctx.today)

  const next = [...voice]
  for (const a of plan.add) {
    const entry: VoiceExtra = { key: a.key, name: capital(a.name), addedAt: ctx.now.toISOString() }
    const i = next.findIndex((x) => x.key === a.key)
    if (i >= 0) next[i] = entry // bought on an earlier day, needed again
    else next.push(entry)
  }
  if (plan.add.length) await ctx.store.setKv(VOICE_KEY, next)
  if (plan.flag.length) await ctx.store.setKv('checkAtHome', { ...flags, ...Object.fromEntries(plan.flag.map((k) => [k, ctx.today])) })

  const n = plan.flag.length
  if (!n) return say('Your staples are already on your shopping list.', 'Staples')
  const all = n === staples.length
  return say(`Added ${all ? 'all ' : ''}${n} of your staples to check at home.${plan.skipped ? ` ${plan.skipped} were already on your list.` : ''}`, 'Staples')
}

export const shoppingIntents = {
  AddItemsIntent: addItems,
}
