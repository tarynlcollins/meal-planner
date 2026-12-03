import { authHeaders } from './importer'
import { DEFAULT_FEEDS, feedUrlFor, type Idea } from './feeds'
import type { Recipe } from './types'

/** Where ideas come from. Only blogs for now; a recipe service can be added as another kind later. */
export interface Sources {
  feeds: string[]
  /** feeds she took off, including ones Basil suggested from her library */
  removed: string[]
}
export const DEFAULT_SOURCES: Sources = { feeds: DEFAULT_FEEDS, removed: [] }

/** Sites she already saves recipes from (2 or more), as feed addresses. */
export function librarySites(recipes: Recipe[]): string[] {
  const n = new Map<string, number>()
  for (const r of recipes) {
    if (!r.sourceUrl || r.source === 'plantoeat' && !r.sourceUrl) continue
    const f = feedUrlFor(r.sourceUrl)
    if (f && !/plantoeat\.com/.test(f)) n.set(f, (n.get(f) ?? 0) + 1)
  }
  return [...n].filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([f]) => f)
}

export function activeFeeds(s: Sources, recipes: Recipe[]): string[] {
  const host = (f: string) => { try { return new URL(f).hostname.replace(/^www\./, '') } catch { return f } }
  const seen = new Set<string>()
  const out: string[] = []
  for (const f of [...s.feeds, ...librarySites(recipes)]) {
    const h = host(f)
    if (h === 'substack.com') continue // a profile link saved before Substack support; not a feed
    if (seen.has(h) || s.removed.some((r) => host(r) === h)) continue
    seen.add(h)
    out.push(f)
  }
  return out
}

const CACHE = 'basil.discover'
export async function loadIdeas(feeds: string[], fresh = false, q = '', page = 1): Promise<{ ideas: Idea[]; failed: string[] }> {
  const key = feeds.join(',') + (q ? `|${q}` : '') + (page > 1 ? `#${page}` : '')
  if (!fresh) {
    try {
      const c = JSON.parse(sessionStorage.getItem(CACHE) ?? 'null')
      if (c && c.key === key && Date.now() - c.at < 30 * 60_000) return c.data
    } catch {}
  }
  const res = await fetch(`/api/discover?feeds=${encodeURIComponent(feeds.join(','))}${q ? `&q=${encodeURIComponent(q)}` : ''}${page > 1 ? `&page=${page}` : ''}`, { headers: await authHeaders() })
  const body = await res.json().catch(() => ({}))
  if (!res.ok || !Array.isArray(body.ideas)) throw new Error(body.error ?? `Couldn’t load ideas (error ${res.status}).`)
  const data = { ideas: body.ideas as Idea[], failed: (body.failed ?? []) as string[] }
  if (!q && page === 1) try { sessionStorage.setItem(CACHE, JSON.stringify({ key, at: Date.now(), data })) } catch {}
  return data
}

export const sameLink = (a?: string, b?: string) =>
  !!a && !!b && a.replace(/^https?:\/\/(www\.)?/, '').replace(/[?#].*$/, '').replace(/\/$/, '') === b.replace(/^https?:\/\/(www\.)?/, '').replace(/[?#].*$/, '').replace(/\/$/, '')
