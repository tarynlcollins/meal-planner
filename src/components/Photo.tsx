import { useState } from 'react'

const EMOJI: [RegExp, string][] = [
  [/salmon|fish|cod|tuna|tilapia/i, '🐟'], [/shrimp|prawn/i, '🍤'], [/pancake|waffle/i, '🥞'],
  [/pizza|flatbread/i, '🍕'], [/pasta|spaghetti|noodle|lasagna|mac/i, '🍝'], [/taco|burrito|enchilada|quesadilla/i, '🌮'],
  [/soup|stew|chili|curry/i, '🍲'], [/salad|bowl/i, '🥗'], [/burger/i, '🍔'], [/steak|beef|pork|lamb/i, '🥩'],
  [/chicken|turkey|skewer/i, '🍗'], [/egg|omelet|frittata/i, '🍳'], [/cookie/i, '🍪'], [/cake|cupcake/i, '🍰'],
  [/pie|tart/i, '🥧'], [/bread|toast|muffin/i, '🍞'], [/smoothie|juice|drink/i, '🥤'], [/rice/i, '🍚'],
]
const TINTS = ['#EAF5EC', '#FFF3E4', '#FDEBEC', '#EEF1FB', '#F4EFFA', '#FFF8DC', '#E7F4F4']

export function emojiFor(title: string) {
  return EMOJI.find(([re]) => re.test(title))?.[1] ?? '🍽️'
}
export function tintFor(title: string) {
  let h = 0
  for (const c of title) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return TINTS[h % TINTS.length]
}

/** Recipe photo with a soft, friendly fallback when there's no photo (or it fails to load). */
export function Photo({ src, title, className }: { src?: string; title: string; className?: string }) {
  const [failed, setFailed] = useState(false)
  if (src && !failed) {
    return <img className={`photo ${className ?? ''}`} src={src} alt="" loading="lazy" onError={() => setFailed(true)} />
  }
  return (
    <div className={`photo photo-fallback ${className ?? ''}`} style={{ background: tintFor(title) }} aria-hidden="true">
      <span>{emojiFor(title)}</span>
    </div>
  )
}
