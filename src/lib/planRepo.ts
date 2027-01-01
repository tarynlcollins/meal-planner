import { del, get, keys, set } from 'idb-keyval'
import { supabase } from './supabase'
import { newId } from './types'

export type Slot = 'breakfast' | 'lunch' | 'dinner'

export interface PlanEntry {
  id: string
  /** YYYY-MM-DD */
  day: string
  slot: Slot
  recipeId: string
  servings?: number
}

export interface PlanRepo {
  range(from: string, to: string): Promise<PlanEntry[]>
  add(e: Omit<PlanEntry, 'id'>): Promise<PlanEntry>
  update(e: PlanEntry): Promise<void>
  remove(id: string): Promise<void>
  getKv<T>(key: string): Promise<T | undefined>
  setKv<T>(key: string, value: T): Promise<void>
  /** Every saved value whose key starts with `prefix`. */
  listKv(prefix: string): Promise<{ key: string; value: unknown; updatedAt: string }[]>
}

const PLAN_KEY = 'basil.plan.v1'

class LocalPlan implements PlanRepo {
  private async all() {
    return (await get<PlanEntry[]>(PLAN_KEY)) ?? []
  }
  async range(from: string, to: string) {
    return (await this.all()).filter((e) => e.day >= from && e.day <= to)
  }
  async add(e: Omit<PlanEntry, 'id'>) {
    const entry = { ...e, id: newId() }
    await set(PLAN_KEY, [...(await this.all()), entry])
    return entry
  }
  async update(e: PlanEntry) {
    await set(PLAN_KEY, (await this.all()).map((x) => (x.id === e.id ? e : x)))
  }
  async remove(id: string) {
    await set(PLAN_KEY, (await this.all()).filter((x) => x.id !== id))
  }
  async getKv<T>(key: string) {
    return get<T>(`basil.kv.${key}`)
  }
  async setKv<T>(key: string, value: T) {
    if (value === undefined) await del(`basil.kv.${key}`)
    else await set(`basil.kv.${key}`, value)
  }
  async listKv(prefix: string) {
    const full = `basil.kv.${prefix}`
    const found = (await keys()).map(String).filter((k) => k.startsWith(full))
    // no save time is kept in the browser, and these keys end in a day, so use that
    return Promise.all(found.map(async (k) => ({ key: k.slice('basil.kv.'.length), value: await get(k), updatedAt: k.slice(full.length) })))
  }
}

type Row = { id: string; day: string; slot: Slot; recipe_id: string; servings: number | null }
const fromRow = (r: Row): PlanEntry => ({ id: r.id, day: r.day, slot: r.slot, recipeId: r.recipe_id, servings: r.servings ?? undefined })

class SupabasePlan implements PlanRepo {
  private get db() {
    return supabase!
  }
  async range(from: string, to: string) {
    const { data, error } = await this.db.from('meal_plan').select('id,day,slot,recipe_id,servings').gte('day', from).lte('day', to)
    if (error) throw error
    return (data as Row[]).map(fromRow)
  }
  async add(e: Omit<PlanEntry, 'id'>) {
    const { data, error } = await this.db
      .from('meal_plan')
      .insert({ day: e.day, slot: e.slot, recipe_id: e.recipeId, servings: e.servings ?? null })
      .select('id,day,slot,recipe_id,servings')
      .single()
    if (error) throw error
    return fromRow(data as Row)
  }
  async update(e: PlanEntry) {
    const { error } = await this.db.from('meal_plan').update({ day: e.day, slot: e.slot, recipe_id: e.recipeId, servings: e.servings ?? null }).eq('id', e.id)
    if (error) throw error
  }
  async remove(id: string) {
    const { error } = await this.db.from('meal_plan').delete().eq('id', id)
    if (error) throw error
  }
  async getKv<T>(key: string) {
    const { data, error } = await this.db.from('kv').select('value').eq('key', key).maybeSingle()
    if (error) throw error
    return (data?.value as T) ?? undefined
  }
  async setKv<T>(key: string, value: T) {
    const { error } = await this.db.from('kv').upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'owner,key' })
    if (error) throw error
  }
  async listKv(prefix: string) {
    const { data, error } = await this.db.from('kv').select('key,value,updated_at').like('key', `${prefix}%`)
    if (error) throw error
    return (data as { key: string; value: unknown; updated_at: string }[]).map((r) => ({ key: r.key, value: r.value, updatedAt: r.updated_at }))
  }
}

export const planRepo: PlanRepo = supabase ? new SupabasePlan() : new LocalPlan()

// ---------- dates ----------
export const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const parseDay = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export const addDays = (s: string, n: number) => {
  const d = parseDay(s)
  d.setDate(d.getDate() + n)
  return isoDay(d)
}
export const today = () => isoDay(new Date())

/** First day from `from` onwards that isn't taken. */
export function nextOpenDay(from: string, taken: Set<string>): string {
  let day = from
  while (taken.has(day)) day = addDays(day, 1)
  return day
}

const dinnerDays = async (from: string) =>
  new Set((await planRepo.range(from, addDays(from, 365))).filter((e) => e.slot === 'dinner').map((e) => e.day))

/**
 * Where a meal goes when another is dropped on its day. Normally the two trade places, but a
 * leftover from a past day would push tonight's dinner into the past, so that one waits for
 * the next open night instead.
 */
export async function displacedDay(moved: PlanEntry, target: string, now = today()): Promise<string> {
  if (moved.day >= now || target < now) return moved.day
  const from = addDays(target, 1)
  return nextOpenDay(from, await dinnerDays(from))
}

/** Put a dinner on the first night from today that has nothing planned. Returns that day. */
export async function addToNextOpenNight(recipeId: string): Promise<string> {
  const from = today()
  const day = nextOpenDay(from, await dinnerDays(from))
  await planRepo.add({ day, slot: 'dinner', recipeId })
  return day
}
