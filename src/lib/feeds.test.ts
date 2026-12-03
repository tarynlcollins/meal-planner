import { describe, expect, it } from 'vitest'
import { feedUrlFor, notARecipe, parseFeed } from './feeds'
import { scoreIdea, tasteProfile } from './taste'

const rss = `<?xml version="1.0"?><rss xmlns:media="http://search.yahoo.com/mrss/" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel>
<item><title>Creamy Tuscan Chicken &#8211; One Pan</title><link>https://ex.com/tuscan-chicken/</link><pubDate>Mon, 30 Nov 2026 10:00:00 +0000</pubDate>
<content:encoded><![CDATA[<p><img width="1200" src="https://ex.com/big.jpg" srcset="https://ex.com/a-600.jpg 600w, https://ex.com/a-1200.jpg 1200w" /></p><p>So good &amp; easy.</p>]]></content:encoded></item>
<item><title><![CDATA[Lemon Salmon]]></title><link>https://ex.com/salmon/</link><media:content url="https://ex.com/salmon.jpg" medium="image"/><description>Bright.</description></item>
<item><title>25 Best Cookie Recipes</title><link>https://ex.com/cookies/</link></item>
</channel></rss>`
const atom = `<feed><entry><title>Veggie Chili</title><link rel="alternate" href="https://b.com/chili"/><updated>2026-11-01T00:00:00Z</updated><summary>Cozy</summary></entry></feed>`

describe('feeds', () => {
  it('reads RSS with images', () => {
    const items = parseFeed(rss, 'https://www.ex.com/feed/')
    expect(items).toHaveLength(3)
    expect(items[0]).toMatchObject({ title: 'Creamy Tuscan Chicken – One Pan', url: 'https://ex.com/tuscan-chicken/', image: 'https://ex.com/a-600.jpg', site: 'ex.com' })
    expect(items[0].summary).toContain('So good & easy')
    expect(items[1].image).toBe('https://ex.com/salmon.jpg')
    expect(items[1].title).toBe('Lemon Salmon')
  })
  it('reads Atom', () => {
    expect(parseFeed(atom, 'https://b.com/feed')[0]).toMatchObject({ title: 'Veggie Chili', url: 'https://b.com/chili' })
  })
  it('skips roundups', () => {
    expect(notARecipe('25 Best Cookie Recipes')).toBe(true)
    expect(notARecipe('Creamy Tuscan Chicken')).toBe(false)
  })
  it('turns a site into a feed address', () => {
    expect(feedUrlFor('pinchofyum.com')).toBe('https://pinchofyum.com/feed/')
    expect(feedUrlFor('https://x.com/some-recipe/')).toBe('https://x.com/feed/')
    expect(feedUrlFor('https://x.com/rss')).toBe('https://x.com/rss')
    expect(feedUrlFor('cook.substack.com')).toBe('https://cook.substack.com/feed')
    expect(feedUrlFor('https://substack.com/@cook')).toBe('https://cook.substack.com/feed')
    expect(feedUrlFor('https://open.substack.com/pub/cook/p/soup')).toBe('https://cook.substack.com/feed')
  })
  it('ranks by taste', () => {
    const taste = tasteProfile([{ title: 'Tuscan Chicken Pasta', tags: [], favorite: true, rating: 5, timesCooked: 3 } as any])
    const [a, b] = parseFeed(rss, 'https://ex.com/feed/')
    expect(scoreIdea(a, taste)).toBeGreaterThan(scoreIdea({ ...b, image: a.image }, taste))
  })
})
