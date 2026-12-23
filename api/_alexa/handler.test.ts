import { describe, expect, it } from 'vitest'
import type { BasilStore, PlanRow } from './db'
import { handleAlexa, FAILED, NOT_ALLOWED, type AlexaDeps } from './handler'
import { VerifyError } from './verify'
import type { Recipe } from '../../src/lib/types'

const SKILL = 'amzn1.ask.skill.basil'
const TARYN = 'amzn1.ask.account.TARYN'
const OTHER = 'amzn1.ask.account.OTHER_HOUSEHOLD_ADULT'

function memoryStore(seed: Record<string, unknown> = {}, plan: PlanRow[] = [], recipes: Recipe[] = []) {
  const kv = new Map<string, unknown>(Object.entries(seed))
  const seen = new Set<string>()
  const store: BasilStore & { kv: typeof kv; failWrites?: boolean } = {
    kv,
    async getKv<T>(k: string) { return structuredClone(kv.get(k)) as T | undefined },
    async setKv(k, v) { if (store.failWrites) throw new Error('db down'); kv.set(k, structuredClone(v)) },
    async claimRequest(id) { if (seen.has(id)) return false; seen.add(id); return true },
    async releaseRequest(id) { seen.delete(id) },
    async plan() { return plan },
    async recipes(ids) { return recipes.filter((r) => ids.includes(r.id)) },
  }
  return store
}

let n = 0
function alexaRequest(opts: { user?: string; skill?: string; intent?: string; items?: string; type?: string; requestId?: string } = {}) {
  const body = {
    version: '1.0',
    context: { System: { application: { applicationId: opts.skill ?? SKILL }, user: { userId: opts.user ?? TARYN } } },
    request: {
      type: opts.type ?? 'IntentRequest',
      requestId: opts.requestId ?? `req-${++n}`,
      timestamp: new Date().toISOString(),
      ...(opts.type && opts.type !== 'IntentRequest' ? {} : { intent: { name: opts.intent ?? 'AddItemsIntent', slots: { items: { name: 'items', value: opts.items } } } }),
    },
  }
  return new Request('https://basil.test/api/alexa', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
}

function deps(store: BasilStore, over: Partial<AlexaDeps> = {}): AlexaDeps {
  return { verify: async () => {}, store: () => store, skillId: SKILL, timeZone: 'America/Los_Angeles', log: () => {}, ...over }
}
const allowed = () => ({ alexaAccess: { allowed: [{ userId: TARYN, at: '2026-12-08T00:00:00Z' }] } })
async function speech(res: Response) {
  const j = await res.json()
  return j.response?.outputSpeech?.text as string
}

describe('Alexa: adding to the shopping list', () => {
  it('adds a single item and says so', async () => {
    const store = memoryStore(allowed())
    const res = await handleAlexa(alexaRequest({ items: 'milk' }), deps(store))
    expect(await speech(res)).toBe('Added milk to your shopping list.')
    expect(store.kv.get('voiceExtras')).toMatchObject([{ key: 'extra:milk', name: 'Milk' }])
  })

  it('adds several items at once', async () => {
    const store = memoryStore(allowed())
    const res = await handleAlexa(alexaRequest({ items: 'eggs, bread and half and half' }), deps(store))
    expect(await speech(res)).toBe('Added eggs, bread and half and half to your shopping list.')
    expect((store.kv.get('voiceExtras') as { name: string }[]).map((x) => x.name)).toEqual(['Eggs', 'Bread', 'Half and half'])
  })

  it('says which items were already on the list, including from planned recipes', async () => {
    const recipe = { id: '11111111-1111-1111-1111-111111111111', title: 'Leek soup', servings: 4, ingredients: [{ raw: '2 leeks', name: 'leeks', qty: 2 }], steps: [] } as unknown as Recipe
    const store = memoryStore({ ...allowed(), voiceExtras: [{ key: 'extra:milk', name: 'Milk', addedAt: 'x' }] }, [{ day: '2026-12-09', recipe_id: recipe.id, servings: null }], [recipe])
    const res = await handleAlexa(alexaRequest({ items: 'milk, leeks and butter' }), deps(store))
    expect(await speech(res)).toBe('Added butter to your shopping list. Milk and leeks were already on it.')
  })

  it('adds an item again once it was bought', async () => {
    const store = memoryStore({ ...allowed(), voiceExtras: [{ key: 'extra:milk', name: 'Milk', addedAt: 'x', doneOn: '2026-12-01' }] })
    expect(await speech(await handleAlexa(alexaRequest({ items: 'milk' }), deps(store)))).toBe('Added milk to your shopping list.')
    const [milk] = store.kv.get('voiceExtras') as { key: string; doneOn?: string }[]
    expect(milk.key).toBe('extra:milk')
    expect(milk.doneOn).toBeUndefined()
  })

  it('asks when no item was heard', async () => {
    const res = await handleAlexa(alexaRequest({ items: '' }), deps(memoryStore(allowed())))
    const j = await res.json()
    expect(j.response.outputSpeech.text).toBe('What should I add to your shopping list?')
    expect(j.response.shouldEndSession).toBe(false)
  })

  it('handles the same request only once', async () => {
    const store = memoryStore(allowed())
    await handleAlexa(alexaRequest({ items: 'milk', requestId: 'same' }), deps(store))
    const again = await handleAlexa(alexaRequest({ items: 'milk', requestId: 'same' }), deps(store))
    expect(await speech(again)).toBe('That’s already done.')
    expect(store.kv.get('voiceExtras')).toHaveLength(1)
  })

  it('says so when saving fails, and the request can be retried', async () => {
    const store = memoryStore(allowed())
    store.failWrites = true
    expect(await speech(await handleAlexa(alexaRequest({ items: 'milk', requestId: 'r1' }), deps(store)))).toBe(FAILED)
    store.failWrites = false
    expect(await speech(await handleAlexa(alexaRequest({ items: 'milk', requestId: 'r1' }), deps(store)))).toBe('Added milk to your shopping list.')
  })
})

describe('Alexa: security', () => {
  it('turns away another Amazon account and lists it for approval, adding nothing', async () => {
    const store = memoryStore(allowed())
    const res = await handleAlexa(alexaRequest({ user: OTHER, items: 'beer' }), deps(store))
    expect(await speech(res)).toBe(NOT_ALLOWED)
    expect(store.kv.get('voiceExtras')).toBeUndefined()
    expect((store.kv.get('alexaAccess') as { pending: { userId: string }[] }).pending[0].userId).toBe(OTHER)
  })

  it('keeps a blocked account out', async () => {
    const store = memoryStore({ alexaAccess: { allowed: [], blocked: [{ userId: OTHER, at: 'x' }] } })
    expect(await speech(await handleAlexa(alexaRequest({ user: OTHER, items: 'beer' }), deps(store)))).toBe(NOT_ALLOWED)
    expect((store.kv.get('alexaAccess') as { pending?: unknown[] }).pending).toBeUndefined()
  })

  it('rejects requests that fail Amazon signature checks', async () => {
    const store = memoryStore(allowed())
    const res = await handleAlexa(alexaRequest({ items: 'milk' }), deps(store, { verify: async () => { throw new VerifyError('bad signature') } }))
    expect(res.status).toBe(400)
    expect(store.kv.get('voiceExtras')).toBeUndefined()
  })

  it('rejects requests meant for a different skill', async () => {
    const res = await handleAlexa(alexaRequest({ skill: 'amzn1.ask.skill.someone-else', items: 'milk' }), deps(memoryStore(allowed())))
    expect(res.status).toBe(400)
  })
})

describe('Alexa: add my staples', () => {
  const staples = [{ key: 'milk', name: 'Milk' }, { key: 'egg', name: 'Eggs' }, { key: 'banana', name: 'Bananas' }]
  it('adds every staple, flagged to check at home, instead of an item called "staples"', async () => {
    const store = memoryStore({ ...allowed(), staples, voiceExtras: [{ key: 'extra:egg', name: 'Eggs', addedAt: 'x' }] })
    const res = await handleAlexa(alexaRequest({ items: 'all my staples' }), deps(store))
    expect(await speech(res)).toBe('Added all 3 of your staples to check at home.')
    const voice = store.kv.get('voiceExtras') as { key: string }[]
    expect(voice.map((v) => v.key).sort()).toEqual(['extra:banana', 'extra:egg', 'extra:milk'])
    expect(Object.keys(store.kv.get('checkAtHome') as object).sort()).toEqual(['extra:banana', 'extra:egg', 'extra:milk'])
  })
  it('says so when there are no staples yet', async () => {
    const store = memoryStore(allowed())
    const res = await handleAlexa(alexaRequest({ items: 'my staples' }), deps(store))
    expect(await speech(res)).toMatch(/don't have any staples/)
    expect(store.kv.get('voiceExtras')).toBeUndefined()
  })
})
