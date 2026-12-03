import { DEFAULT_FEEDS, notARecipe, parseFeed, type Idea } from '../src/lib/feeds.js'
import { BROWSER_HEADERS, checkUrl, json, requireUser } from './_lib.js'

/** GET /api/discover?feeds=url1,url2 -> { ideas, failed } — newest posts from recipe blogs. */
export async function GET(req: Request) {
  const denied = await requireUser(req)
  if (denied) return denied
  const asked = new URL(req.url).searchParams.get('feeds')
  const feeds = [...new Set((asked ? asked.split(',') : DEFAULT_FEEDS).map((s) => s.trim()).filter(Boolean))].slice(0, 30)

  const failed: string[] = []
  const results = await Promise.all(
    feeds.map(async (f): Promise<Idea[]> => {
      const url = checkUrl(f)
      if (url instanceof Response) return (failed.push(f), [])
      try {
        const r = await fetch(url, {
          headers: { ...BROWSER_HEADERS, accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8' },
          redirect: 'follow',
          signal: AbortSignal.timeout(8000),
        })
        if (!r.ok) return (failed.push(f), [])
        const ideas = parseFeed((await r.text()).slice(0, 3_000_000), f)
        if (!ideas.length) failed.push(f)
        return ideas
      } catch {
        failed.push(f)
        return []
      }
    }),
  )
  const ideas = results.flat().filter((i) => !notARecipe(i.title))
  return new Response(JSON.stringify({ ideas, failed }), {
    headers: { 'content-type': 'application/json', 'cache-control': 'private, max-age=900' },
  })
}
