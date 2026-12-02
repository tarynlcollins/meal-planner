// Renders public/icon.svg into the PNG sizes phones need. Run: npm run icons
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')
import { readFileSync } from 'node:fs'

const svg = readFileSync(new URL('../public/icon.svg', import.meta.url), 'utf8')
const browser = await chromium.launch()
const page = await browser.newPage()
const shots = [
  ['icon-192.png', 192, 0],
  ['icon-512.png', 512, 0],
  ['apple-touch-icon.png', 180, 0],
  ['icon-maskable-512.png', 512, 0.12],
]
for (const [name, size, pad] of shots) {
  const inner = Math.round(size * (1 - pad * 2))
  const body = pad
    ? `<div style="width:${size}px;height:${size}px;background:#2E9F5E;display:grid;place-items:center">${svg.replace('<svg', `<svg width="${inner}" height="${inner}"`).replace(/rx="120"/, 'rx="0"')}</div>`
    : `<div style="width:${size}px;height:${size}px">${svg.replace('<svg', `<svg width="${size}" height="${size}"`).replace(/rx="120"/, name.startsWith('apple') ? 'rx="0"' : 'rx="120"')}</div>`
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<html><body style="margin:0;background:transparent">${body}</body></html>`)
  await page.screenshot({ path: new URL(`../public/${name}`, import.meta.url).pathname, omitBackground: true })
}
await browser.close()
console.log('icons written')
