import { DEFAULT_FEEDS, feedCandidates, notARecipe, parseFeed, type Idea } from '../src/lib/feeds.js'
import { BROWSER_HEADERS, checkUrl, json, requireUser } from './_lib.js'

/** GET /api/discover?feeds=url1,url2 -> { ideas, failed } — newest posts from recipe blogs. */
export const config = { maxDuration: 30 }

export async function GET(req: Request) {
  const denied = await requireUser(req)
  if (denied) return denied
  const params = new URL(req.url).searchParams
  const asked = params.get('feeds')
  const q = params.get('q')?.trim().slice(0, 80)
  const page = Math.min(20, Math.max(1, Number(params.get('page')) || 1))
  const feeds = [...new Set((asked ? asked.split(',') : DEFAULT_FEEDS).map((s) => s.trim()).filter(Boolean))].slice(0, 30)

  const failed: string[] = []
  const headers = { ...BROWSER_HEADERS, accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8' }
  const get = async (u: string, ms: number) => {
    const r = await fetch(u, { headers, redirect: 'follow', signal: AbortSignal.timeout(ms) })
    return r.ok ? (await r.text()).slice(0, 3_000_000) : null
  }
  const read = async (f: string): Promise<Idea[]> => {
    try {
      const xml = await get(f, 7000)
      const ideas = xml ? parseFeed(xml, f) : []
      if (ideas.length) return ideas
    } catch {}
    // not at that address: look at the home page for the feed link, then the usual spots
    try {
      const home = await get(new URL(f).origin + '/', 5000).catch(() => null)
      for (const alt of feedCandidates(f, home ?? undefined).slice(0, 6)) {
        const xml = await get(alt, 4000).catch(() => null)
        const ideas = xml ? parseFeed(xml, f) : []
        if (ideas.length) return ideas
      }
    } catch {}
    return []
  }
  const substack = async (origin: string, extra: string): Promise<Idea[]> => {
    const r = await fetch(`${origin}/api/v1/archive?sort=new&limit=20${extra}`, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(7000) })
    if (!r.ok) return []
    const posts = (await r.json()) as any[]
    const site = new URL(origin).hostname.replace(/^www\./, '')
    return posts.filter((p) => p?.canonical_url && p?.title).map((p) => ({
      url: p.canonical_url, title: p.title, image: p.cover_image ?? undefined, site,
      published: p.post_date, summary: p.subtitle ?? p.description ?? undefined,
    }))
  }
  // older posts: page 2, 3… of the feed (WordPress), or further back in a Substack archive
  const older = async (f: string): Promise<Idea[]> => {
    const u = new URL(f)
    try {
      if (/\.substack\.com$/i.test(u.hostname)) return await substack(u.origin, `&offset=${(page - 1) * 20}`)
      const xml = await get(`${f}${f.includes('?') ? '&' : '?'}paged=${page}`, 7000)
      return xml ? parseFeed(xml, f) : []
    } catch {
      return []
    }
  }
  // search a blog's whole archive: WordPress search feeds, and Substack's archive search
  const search = async (f: string): Promise<Idea[]> => {
    const u = new URL(f)
    try {
      if (/\.substack\.com$/i.test(u.hostname)) {
        const r = await fetch(`${u.origin}/api/v1/archive?sort=new&limit=20&search=${encodeURIComponent(q!)}`, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(7000) })
        if (!r.ok) return []
        const posts = (await r.json()) as any[]
        return posts.filter((p) => p?.canonical_url && p?.title).map((p) => ({
          url: p.canonical_url, title: p.title, image: p.cover_image ?? undefined, site: u.hostname.replace(/^www\./, ''),
          published: p.post_date, summary: p.subtitle ?? p.description ?? undefined,
        }))
      }
      const xml = await get(`${u.origin}/?s=${encodeURIComponent(q!)}&feed=rss2`, 7000)
      return xml ? parseFeed(xml, f) : []
    } catch {
      return []
    }
  }
  const results = await Promise.all(
    feeds.map(async (f): Promise<Idea[]> => {
      if (checkUrl(f) instanceof Response) return (failed.push(f), [])
      if (q) return search(f)
      if (page > 1) return older(f)
      const ideas = await read(f)
      if (!ideas.length) failed.push(f)
      return ideas
    }),
  )
  const ideas = results.flat().filter((i) => !notARecipe(i.title))
  return new Response(JSON.stringify({ ideas, failed }), {
    headers: { 'content-type': 'application/json', 'cache-control': 'private, max-age=900' },
  })
}
