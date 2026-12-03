// Reading recipe-blog feeds (RSS/Atom) for the Discover page. Used by the server (api/discover.ts) and tests.

export interface Idea {
  url: string
  title: string
  image?: string
  site: string
  published?: string
  summary?: string
}

/** Well-known recipe blogs with feeds. Taryn can add or remove her own on the Discover page. */
export const DEFAULT_FEEDS = [
  'https://www.budgetbytes.com/feed/',
  'https://pinchofyum.com/feed/',
  'https://cookieandkate.com/feed/',
  'https://www.halfbakedharvest.com/feed/',
  'https://www.skinnytaste.com/feed/',
  'https://damndelicious.net/feed/',
  'https://www.recipetineats.com/feed/',
  'https://natashaskitchen.com/feed/',
  'https://www.gimmesomeoven.com/feed/',
  'https://www.wellplated.com/feed/',
]

/** Turn whatever she typed ("pinchofyum.com", a recipe link…) into a feed address. */
export function feedUrlFor(input: string): string | null {
  let s = input.trim()
  if (!s) return null
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s
  try {
    const u = new URL(s)
    // Substack: substack.com/@name, open.substack.com/pub/name, name.substack.com/...
    const sub = /^\/@([\w-]+)/.exec(u.pathname) ?? /^\/pub\/([\w-]+)/.exec(u.pathname)
    if (/(^|\.)substack\.com$/i.test(u.hostname) && sub) return `https://${sub[1]}.substack.com/feed`
    if (/\.substack\.com$/i.test(u.hostname)) return `${u.origin}/feed`
    if (/\/(feed|rss)\/?$|\.xml$|\/atom\/?$/i.test(u.pathname)) return u.href
    return `${u.origin}/feed/`
  } catch {
    return null
  }
}

export const siteName = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#039;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')

const tag = (block: string, name: string) => {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i').exec(block)
  return m ? decode(m[1]).trim() : undefined
}
const attr = (block: string, name: string, a: string, where?: RegExp) => {
  const re = new RegExp(`<${name}\\s[^>]*>`, 'gi')
  let m: RegExpExecArray | null
  while ((m = re.exec(block))) {
    if (where && !where.test(m[0])) continue
    const v = new RegExp(`\\b${a}=["']([^"']+)["']`, 'i').exec(m[0])
    if (v) return decode(v[1])
  }
  return undefined
}
const stripHtml = (s: string) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

function firstImage(html?: string): string | undefined {
  if (!html) return
  const html2 = decode(html)
  // prefer a big image from srcset, else src
  const img = /<img\s[^>]*>/i.exec(html2)?.[0]
  if (!img) return
  const srcset = /\bsrcset=["']([^"']+)["']/i.exec(img)?.[1]
  if (srcset) {
    const best = srcset
      .split(',')
      .map((p) => p.trim().split(/\s+/))
      .map(([u, w]) => ({ u, w: parseInt(w) || 0 }))
      .filter((x) => x.w <= 900)
      .sort((a, b) => b.w - a.w)[0]
    if (best?.u) return best.u
  }
  return /\bsrc=["']([^"']+)["']/i.exec(img)?.[1]
}

/** Read an RSS or Atom feed into ideas. */
export function parseFeed(xml: string, feedUrl: string): Idea[] {
  const site = siteName(feedUrl)
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) ?? []
  const out: Idea[] = []
  for (const b of blocks) {
    const title = stripHtml(tag(b, 'title') ?? '')
    const url = (tag(b, 'link') || attr(b, 'link', 'href', /rel=["']alternate["']|^(?!.*rel=)/i) || '').trim()
    if (!title || !/^https?:/.test(url)) continue
    const content = tag(b, 'content:encoded') ?? tag(b, 'content') ?? tag(b, 'description') ?? tag(b, 'summary')
    const image =
      attr(b, 'media:content', 'url', /medium=["']image|type=["']image|\.(jpe?g|png|webp)/i) ??
      attr(b, 'media:thumbnail', 'url') ??
      attr(b, 'enclosure', 'url', /type=["']image/i) ??
      firstImage(content)
    const summary = content ? stripHtml(decode(content)).slice(0, 220) : undefined
    out.push({ url, title, image, site, published: tag(b, 'pubDate') ?? tag(b, 'published') ?? tag(b, 'updated'), summary })
  }
  return out
}

/** Other places a site's feed might live, plus any feed the home page points to. */
export function feedCandidates(feed: string, homeHtml?: string): string[] {
  const u = new URL(feed)
  const out = [`${u.origin}/feed`, `${u.origin}/feed/`, `${u.origin}/rss`, `${u.origin}/rss.xml`, `${u.origin}/feed.xml`, `${u.origin}/atom.xml`, `${u.origin}/index.xml`]
  if (homeHtml) {
    const links = homeHtml.match(/<link\s[^>]*type=["']application\/(rss|atom)\+xml["'][^>]*>/gi) ?? []
    for (const l of links) {
      const href = /href=["']([^"']+)["']/i.exec(l)?.[1]
      if (href) try { out.unshift(new URL(decode(href), u.origin).href) } catch {}
    }
  }
  return [...new Set(out)].filter((x) => x !== feed)
}

/** Posts that are lists of recipes, gift guides etc. rather than one recipe. */
export const notARecipe = (title: string) =>
  /^\d+\+?\s|\b(round-?up|recipes for|ideas|gift guide|what i ate|meal plan|weekly|giveaway|favorite things|my week|shop|sale|podcast|q&a|tour|cookbook|holiday menu|links?\b)/i.test(title)
