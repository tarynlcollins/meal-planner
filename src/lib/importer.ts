import { supabase } from './supabase'
import type { RecipeDraft } from './types'
import { repo } from './repo'
import { findRecipeData, recipeFromSchema } from './schemaRecipe'

export async function authHeaders(): Promise<Record<string, string>> {
  const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } }
  return data.session ? { authorization: `Bearer ${data.session.access_token}` } : {}
}

export class ImportError extends Error {
  constructor(message: string, public partial?: Partial<RecipeDraft>, public blocked = false) {
    super(message)
  }
}

/** Ask our server to read a recipe page and hand back a recipe. */
export async function fetchRecipeFromUrl(url: string): Promise<RecipeDraft> {
  if (!supabase) throw new ImportError('Link import works once the app is online (not in demo mode).')
  let res: Response
  try {
    res = await fetch(`/api/import-url?url=${encodeURIComponent(url)}`, { headers: await authHeaders() })
  } catch {
    throw new ImportError('Couldn’t connect. Check your internet and try again.')
  }
  const body = await res.json().catch(() => ({}))
  if (!res.ok || !body.recipe)
    throw new ImportError(body.error ?? `Something went wrong reading that page (error ${res.status}).`, body.partial, !!body.blocked)
  return body.recipe
}

/**
 * Save our own copy of a photo, so pictures keep working even if the original
 * site (or Plan to Eat) goes away. Falls back to the original link if it can't.
 */
export async function keepPhoto(url?: string): Promise<string | undefined> {
  if (!url || !supabase || url.includes('/storage/v1/object/')) return url
  try {
    const res = await fetch(`/api/fetch-image?url=${encodeURIComponent(url)}`, { headers: await authHeaders() })
    if (!res.ok) return url
    const blob = await res.blob()
    return await repo.uploadPhoto(new File([blob], 'photo', { type: blob.type }))
  } catch {
    return url
  }
}

/** Pull the first web link out of shared text like "Try this! https://…" */
export function firstUrl(text: string): string | undefined {
  return text.match(/https?:\/\/[^\s<>"']+/)?.[0]?.replace(/[).,]+$/, '')
}

let copying = false
/**
 * Quietly copy any photos that still point at other websites (e.g. Plan to Eat)
 * into our own storage. Runs once per app start, a few at a time.
 */
export async function copyOutsidePhotos(recipes: { id: string; photoUrl?: string }[], onSaved: (id: string, url: string) => Promise<void>) {
  if (copying || !supabase) return
  copying = true
  const todo = recipes.filter((r) => r.photoUrl && !r.photoUrl.includes('/storage/v1/object/') && !r.photoUrl.startsWith('data:'))
  const worker = async () => {
    for (let r = todo.shift(); r; r = todo.shift()) {
      const url = await keepPhoto(r.photoUrl)
      if (url && url !== r.photoUrl) await onSaved(r.id, url).catch(() => {})
    }
  }
  await Promise.all([worker(), worker()])
}

/**
 * The "Save to Basil" browser button: it runs on the recipe page in your own
 * browser (so sites that block apps still work) and sends just the recipe data here.
 */
export function clipperCode(origin: string): string {
  return `javascript:(()=>{const l=[...document.querySelectorAll('script[type="application/ld+json"]')].map(s=>s.textContent).filter(t=>/Recipe/.test(t));const m=document.querySelector('[itemtype*="schema.org/Recipe"]');const h=l.map(t=>'<script type="application/ld+json">'+t+'</'+'script>').join('')+(l.length||!m?'':m.outerHTML);if(!h){alert('Basil could not find a recipe on this page.');return}location.href='${origin}/add#clip='+encodeURIComponent(JSON.stringify({u:location.href,h:h}))})()`
}

/** Read what the browser button sent (from the #clip=… part of the address). */
export function recipeFromClip(hash: string): RecipeDraft | undefined {
  const raw = hash.match(/clip=(.*)$/)?.[1]
  if (!raw) return undefined
  try {
    const { u, h } = JSON.parse(decodeURIComponent(raw))
    const data = findRecipeData(h)
    return data ? recipeFromSchema(data, u) : undefined
  } catch {
    return undefined
  }
}
