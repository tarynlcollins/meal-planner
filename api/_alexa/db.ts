/**
 * Basil's database, as seen from the Alexa endpoint. Uses the Supabase service key,
 * which lives only in Vercel's server settings and is never sent to the browser or to Amazon.
 * Everything is written under the owner's account, exactly as if she'd done it in the app.
 */
import type { Recipe } from '../../src/lib/types.js'

export interface PlanRow { day: string; recipe_id: string | null; servings: number | null }

export interface BasilStore {
  getKv<T>(key: string): Promise<T | undefined>
  setKv<T>(key: string, value: T): Promise<void>
  /** Records a request id. false = this exact request was already handled (a duplicate). */
  claimRequest(requestId: string): Promise<boolean>
  releaseRequest(requestId: string): Promise<void>
  plan(from: string, to: string): Promise<PlanRow[]>
  recipes(ids: string[]): Promise<Recipe[]>
}

export class StoreError extends Error {}

export function supabaseStore(): BasilStore {
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new StoreError('Server is missing SUPABASE_SERVICE_ROLE_KEY or the Supabase URL')
  const headers = { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' }
  const rest = `${url}/rest/v1`

  let owner: string | undefined = process.env.BASIL_OWNER_ID || undefined
  async function ownerId(): Promise<string> {
    if (owner) return owner
    // Basil has exactly one account (sign-ups are off), so that account is the owner.
    const r = await fetch(`${url}/auth/v1/admin/users?per_page=2`, { headers })
    if (!r.ok) throw new StoreError(`could not look up the Basil account (${r.status})`)
    const users = ((await r.json()) as { users?: { id: string }[] }).users ?? []
    if (users.length !== 1) throw new StoreError('Basil has more than one account; set BASIL_OWNER_ID')
    return (owner = users[0].id)
  }
  async function call(path: string, init: RequestInit = {}) {
    const r = await fetch(`${rest}${path}`, { ...init, headers: { ...headers, ...(init.headers as Record<string, string>) } })
    return r
  }
  async function must(r: Response, what: string) {
    if (!r.ok) throw new StoreError(`${what} failed (${r.status}): ${(await r.text()).slice(0, 200)}`)
    return r
  }

  return {
    async getKv<T>(k: string) {
      const o = await ownerId()
      const r = await must(await call(`/kv?select=value&owner=eq.${o}&key=eq.${encodeURIComponent(k)}`), 'read')
      const rows = (await r.json()) as { value: T }[]
      return rows[0]?.value
    },
    async setKv<T>(k: string, value: T) {
      const o = await ownerId()
      await must(
        await call('/kv?on_conflict=owner,key', {
          method: 'POST',
          headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify({ owner: o, key: k, value, updated_at: new Date().toISOString() }),
        }),
        'save',
      )
    },
    async claimRequest(id: string) {
      const o = await ownerId()
      const r = await call('/alexa_requests', { method: 'POST', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ request_id: id, owner: o }) })
      if (r.status === 409) return false
      await must(r, 'duplicate check')
      // tidy up old ids now and then (they're only needed for a few minutes)
      if (Math.random() < 0.05) {
        const cutoff = new Date(Date.now() - 2 * 86400_000).toISOString()
        call(`/alexa_requests?created_at=lt.${cutoff}`, { method: 'DELETE' }).catch(() => {})
      }
      return true
    },
    async releaseRequest(id: string) {
      await call(`/alexa_requests?request_id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {})
    },
    async plan(from: string, to: string) {
      const o = await ownerId()
      const r = await must(await call(`/meal_plan?select=day,recipe_id,servings&owner=eq.${o}&day=gte.${from}&day=lte.${to}`), 'plan')
      return (await r.json()) as PlanRow[]
    },
    async recipes(ids: string[]) {
      if (!ids.length) return []
      const o = await ownerId()
      const list = ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id)).join(',')
      if (!list) return []
      const r = await must(await call(`/recipes?select=id,data&owner=eq.${o}&id=in.(${list})`), 'recipes')
      return ((await r.json()) as { id: string; data: Omit<Recipe, 'id'> }[]).map((row) => ({ ...row.data, id: row.id }) as Recipe)
    },
  }
}
