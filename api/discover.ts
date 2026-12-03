import { DEFAULT_FEEDS, feedCandidates, notARecipe, parseFeed, type Idea } from '../src/lib/feeds.js'
import { BROWSER_HEADERS, checkUrl, json, requireUser } from './_lib.js'

/** GET /api/discover?feeds=url1,url2 -> { ideas, failed } — newest posts from recipe blogs. */
export const config = { maxDuration: 30 }

export async function GET(req: Request) {
  const denied = await requireUser(req)
  if (denied) return denied
  const asked = new URL(req.url).searchParams.get('feeds')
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
  const results = await Promise.all(
    feeds.map(async (f): Promise<Idea[]> => {
      if (checkUrl(f) instanceof Response) return (failed.push(f), [])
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
