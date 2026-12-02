import { get, set } from 'idb-keyval'
import { supabase } from './supabase'
import type { Recipe, RecipeDraft } from './types'
import { newId } from './types'
import { demoRecipes } from './demo'

/** Everything the screens need to read and write recipes. */
export interface RecipeRepo {
  list(): Promise<Recipe[]>
  get(id: string): Promise<Recipe | undefined>
  save(draft: RecipeDraft): Promise<Recipe>
  remove(id: string): Promise<void>
  /** Upload a photo and get back a URL to store on the recipe */
  uploadPhoto(file: File): Promise<string>
}

// ---------- Demo mode: stored in this browser only ----------
const KEY = 'basil.recipes.v1'

class LocalRepo implements RecipeRepo {
  /** Writes go one at a time so parallel saves (bulk import) don't overwrite each other. */
  private lock: Promise<unknown> = Promise.resolve()
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.lock.then(fn, fn)
    this.lock = next.catch(() => {})
    return next
  }
  private async all(): Promise<Recipe[]> {
    let list = await get<Recipe[]>(KEY)
    if (!list) {
      list = demoRecipes()
      await set(KEY, list)
    }
    return list
  }
  async list() {
    return (await this.all()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }
  async get(id: string) {
    return (await this.all()).find((r) => r.id === id)
  }
  save(draft: RecipeDraft) {
    return this.serial(() => this.saveNow(draft))
  }
  private async saveNow(draft: RecipeDraft) {
    const list = await this.all()
    const now = new Date().toISOString()
    const existing = draft.id ? list.find((r) => r.id === draft.id) : undefined
    const recipe: Recipe = {
      ...draft,
      id: existing?.id ?? newId(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }
    await set(KEY, existing ? list.map((r) => (r.id === recipe.id ? recipe : r)) : [recipe, ...list])
    return recipe
  }
  remove(id: string) {
    return this.serial(async () => set(KEY, (await this.all()).filter((r) => r.id !== id)))
  }
  async uploadPhoto(file: File) {
    return resizeToDataUrl(file, 1200)
  }
}

// ---------- Real mode: Supabase (database + photo storage) ----------
type Row = { id: string; data: Omit<Recipe, 'id' | 'createdAt' | 'updatedAt'>; created_at: string; updated_at: string }

const fromRow = (r: Row): Recipe => ({ ...r.data, id: r.id, createdAt: r.created_at, updatedAt: r.updated_at })

/** Columns we copy out of the JSON so the database can search/sort/filter on them. */
function columns(d: RecipeDraft) {
  const { id: _id, ...data } = d as RecipeDraft & { createdAt?: string; updatedAt?: string }
  delete (data as any).createdAt
  delete (data as any).updatedAt
  return {
    title: d.title,
    course: d.course ?? null,
    rating: d.rating,
    favorite: d.favorite,
    source: d.source,
    source_url: d.sourceUrl ?? null,
    external_id: d.externalId ?? null,
    times_cooked: d.timesCooked,
    last_cooked_at: d.lastCookedAt ?? null,
    data,
  }
}

class SupabaseRepo implements RecipeRepo {
  private get db() {
    return supabase!
  }
  async list() {
    const { data, error } = await this.db.from('recipes').select('id,data,created_at,updated_at').order('updated_at', { ascending: false })
    if (error) throw error
    return (data as Row[]).map(fromRow)
  }
  async get(id: string) {
    const { data, error } = await this.db.from('recipes').select('id,data,created_at,updated_at').eq('id', id).maybeSingle()
    if (error) throw error
    return data ? fromRow(data as Row) : undefined
  }
  async save(draft: RecipeDraft) {
    const row = { ...columns(draft), updated_at: new Date().toISOString() }
    const q = draft.id
      ? this.db.from('recipes').update(row).eq('id', draft.id)
      : this.db.from('recipes').insert(row)
    const { data, error } = await q.select('id,data,created_at,updated_at').single()
    if (error) throw error
    return fromRow(data as Row)
  }
  async remove(id: string) {
    const { error } = await this.db.from('recipes').delete().eq('id', id)
    if (error) throw error
  }
  async uploadPhoto(file: File) {
    const blob = await resizeToBlob(file, 1600)
    const { data: u } = await this.db.auth.getUser()
    const path = `${u.user?.id}/${newId()}.jpg`
    const { error } = await this.db.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg' })
    if (error) throw error
    return this.db.storage.from('photos').getPublicUrl(path).data.publicUrl
  }
}

export const repo: RecipeRepo = supabase ? new SupabaseRepo() : new LocalRepo()

// ---------- photo helpers ----------
async function drawResized(file: File, max: number): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * scale)
  c.height = Math.round(bmp.height * scale)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  return c
}
async function resizeToDataUrl(file: File, max: number) {
  return (await drawResized(file, max)).toDataURL('image/jpeg', 0.82)
}
async function resizeToBlob(file: File, max: number): Promise<Blob> {
  const c = await drawResized(file, max)
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not read photo'))), 'image/jpeg', 0.85))
}
