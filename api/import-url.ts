import { basicsFromHtml, findRecipeJson, recipeFromSchema } from '../src/lib/schemaRecipe.js'
import { BROWSER_HEADERS, checkUrl, json, requireUser } from './_lib.js'

/** GET /api/import-url?url=https://… -> { recipe } or { partial, error } */
export async function GET(req: Request) {
  const denied = await requireUser(req)
  if (denied) return denied
  const url = checkUrl(new URL(req.url).searchParams.get('url'))
  if (url instanceof Response) return url

  let html: string
  try {
    const r = await fetch(url, { headers: BROWSER_HEADERS, redirect: 'follow', signal: AbortSignal.timeout(15000) })
    if (!r.ok) return json({ error: `That site answered with an error (${r.status}).` }, 502)
    html = (await r.text()).slice(0, 5_000_000)
  } catch {
    return json({ error: 'Couldn’t reach that site.' }, 502)
  }

  const data = findRecipeJson(html)
  if (!data) {
    return json({ error: 'No recipe found on that page.', partial: basicsFromHtml(html, url.href) }, 422)
  }
  return json({ recipe: recipeFromSchema(data, url.href) })
}
