/**
 * Turns what someone said to Alexa ("milk, eggs and mac and cheese") into separate
 * shopping items. Shared by the Alexa endpoint and its tests.
 */

// Foods whose names contain "and" / "&" and must stay in one piece.
const COMPOUNDS = [
  'mac and cheese', 'macaroni and cheese', 'half and half', 'salt and pepper', 'oil and vinegar',
  'peanut butter and jelly', 'pb and j', 'chips and salsa', 'chips and dip', 'rice and beans',
  'sweet and sour sauce', 'sweet and sour', 'cookies and cream', 'fish and chips', 'franks and beans',
  'pork and beans', 'spaghetti and meatballs', 'bread and butter pickles', 'black and white cookies',
  'surf and turf', 'ham and cheese', 'shake and bake', 'hamburger helper',
]
const GLUE = '\u0001' // stands in for " and " inside a compound while splitting

const LEADING_FILLER = /^(?:(?:please|also|and|then|some|any|a few|a couple of|a couple|a|an|the|more|another|my|our|to)\s+)+/
const TRAILING_FILLER = /\s+(?:please|too|as well|also)$/
const ONLY_FILLER = /^(?:please|thanks|thank you|too|also|and|some|that's it|that is all|nothing)$/
const LIST_TAIL = /\s+(?:to|on|onto|in|into)\s+(?:the|my|our)?\s*(?:shopping|grocery|groceries)?\s*(?:list|cart)$/

/** Split a spoken phrase into items, keeping the speaker's words (lightly cleaned). */
export function parseSpokenItems(spoken: string | undefined | null): string[] {
  let text = ` ${String(spoken ?? '').toLowerCase().replace(/[.!?]+$/g, '').replace(/\s+/g, ' ').trim()} `
  text = text.replace(/\s*&\s*/g, ' and ').replace(/\s*\+\s*/g, ' plus ').replace(/\s*,\s*/g, ' , ')
  for (const c of COMPOUNDS) text = text.split(` ${c} `).join(` ${c.replace(/ and /g, ` ${GLUE} `)} `)
  text = text.trim().replace(LIST_TAIL, '')
  const parts = text
    .split(/\s*,\s*|\s+(?:and then|and also|and|plus|also|then)\s+/)
    .map((p) =>
      p
        .replace(new RegExp(GLUE, 'g'), 'and')
        .trim()
        .replace(LEADING_FILLER, '')
        .replace(TRAILING_FILLER, '')
        .replace(LIST_TAIL, '')
        .trim(),
    )
    .filter((p) => p && /[a-z]/.test(p) && p.length <= 60 && !ONLY_FILLER.test(p))
  // same item said twice -> once
  const seen = new Set<string>()
  return parts.filter((p) => (seen.has(p) ? false : (seen.add(p), true)))
}

/** "milk", "milk and eggs", "milk, eggs and bread" */
export function sayList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? ''
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}
