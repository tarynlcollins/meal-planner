import { BROWSER_HEADERS, checkUrl, json, requireUser } from './_lib.js'

/** GET /api/fetch-image?url=… -> the image bytes, so the app can keep its own copy of a photo. */
export async function GET(req: Request) {
  const denied = await requireUser(req)
  if (denied) return denied
  const url = checkUrl(new URL(req.url).searchParams.get('url'))
  if (url instanceof Response) return url
  try {
    const r = await fetch(url, { headers: { ...BROWSER_HEADERS, accept: 'image/*' }, signal: AbortSignal.timeout(15000) })
    const type = r.headers.get('content-type') ?? ''
    if (!r.ok || !type.startsWith('image/')) return json({ error: 'Not an image' }, 502)
    const buf = await r.arrayBuffer()
    if (buf.byteLength > 15_000_000) return json({ error: 'Image too large' }, 413)
    return new Response(buf, { headers: { 'content-type': type, 'cache-control': 'private, max-age=3600' } })
  } catch {
    return json({ error: 'Couldn’t download that photo' }, 502)
  }
}
