// Captures the Designer reached from the home page in both themes. Run: npm run capture:readme-screenshots
// Outputs: docs/images/home-light.png and home-dark.png. Edit SCREEN to change the view.
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { chromium } from '@playwright/test'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SCREEN = { route: '/', heading: 'Walnut & Maple Prep Board' }
const server = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', hmr: false } })
let browser
const images = []
try {
  await new Promise((resolve, reject) => { server.httpServer.once('error', reject); server.httpServer.listen({ port: 0, host: '127.0.0.1' }, resolve) })
  const port = server.httpServer.address().port
  const origin = `http://127.0.0.1:${port}`
  console.log(`Vite port: ${port}`)
  browser = await chromium.launch({ channel: 'msedge', headless: true })
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport: { width: 620, height: 400 }, colorScheme: theme, reducedMotion: 'reduce' })
    await context.route('**/*', route => { const url = route.request().url(); return url.startsWith(`${origin}/`) || url.startsWith('data:') || url.startsWith('blob:') ? route.continue() : route.abort() })
    await context.addInitScript(value => localStorage.setItem('pattern-to-plank-theme', value), theme)
    const page = await context.newPage()
    await page.clock.setFixedTime(new Date('2026-01-01T12:00:00Z'))
    await page.goto(`${origin}${SCREEN.route}`, { waitUntil: 'domcontentloaded', timeout: 90000 })
    // An empty device opens on the home page; pick a starter to reach the Designer.
    await page.getByRole('button', { name: SCREEN.heading }).click()
    await page.waitForURL('**/design')
    await page.getByRole('heading', { name: SCREEN.heading }).waitFor()
    await page.evaluate(() => document.fonts.ready)
    const actual = await page.evaluate(() => document.documentElement.style.colorScheme)
    if (actual !== theme) throw new Error(`Expected ${theme}, got ${actual}`)
    const reject = page.getByRole('button', { name: /reject|decline/i })
    if (await reject.count() && await reject.first().isVisible()) await reject.first().click()
    await page.addStyleTag({ content: 'footer.TanStackRouterDevtools, .tsqd-parent-container { display: none !important }' })
    await page.mouse.move(0, 0)
    images.push([theme, await page.screenshot()])
    await context.close()
  }
  const [light, dark] = images.map(([, image]) => [image.readUInt32BE(16), image.readUInt32BE(20)])
  if (light[0] !== dark[0] || light[1] !== dark[1]) throw new Error('Screenshot dimensions differ')
} finally { await browser?.close(); await server.close() }
await mkdir(path.join(root, 'docs/images'), { recursive: true })
for (const [theme, image] of images) await writeFile(path.join(root, `docs/images/home-${theme}.png`), image)
