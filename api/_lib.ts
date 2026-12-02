// Shared helpers for the server functions (Vercel runs every file in /api as an endpoint;
// files starting with "_" are not endpoints).

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL
const SUPABASE_KEY = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** Only the signed-in owner may use these endpoints. Returns an error Response, or null if OK. */
export async function requireUser(req: Request): Promise<Response | null> {
  if (!SUPABASE_URL || !SUPABASE_KEY) return json({ error: 'Server is missing Supabase settings' }, 500)
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return json({ error: 'Not signed in' }, 401)
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SUPABASE_KEY, authorization: `Bearer ${token}` } })
  return r.ok ? null : json({ error: 'Not signed in' }, 401)
}

/** Reject anything that isn't a normal public web address. */
export function checkUrl(raw: string | null): URL | Response {
  let u: URL
  try {
    u = new URL(raw ?? '')
  } catch {
    return json({ error: 'That doesn’t look like a web link' }, 400)
  }
  const h = u.hostname
  if (
    !/^https?:$/.test(u.protocol) ||
    h === 'localhost' ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[)/.test(h)
  ) {
    return json({ error: 'That link can’t be opened' }, 400)
  }
  return u
}

export const BROWSER_HEADERS = {
  'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'accept-language': 'en-US,en;q=0.9',
  'upgrade-insecure-requests': '1',
}
