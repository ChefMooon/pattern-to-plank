import type { Locator, Page } from '@playwright/test'

export type Point = { x: number; y: number }

/** Waits until a scroll has been painted, so touches land on what is on screen. */
export const painted = (page: Page) => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))

/** Waits until the page has stopped scrolling. */
export const settled = (page: Page) => page.evaluate(() => new Promise<void>((done) => {
  let last = window.scrollY
  let still = 0
  requestAnimationFrame(function check() {
    still = window.scrollY === last ? still + 1 : 0
    last = window.scrollY
    if (still > 8) done()
    else requestAnimationFrame(check)
  })
}))

export const scrollY = (page: Page) => page.evaluate(() => window.scrollY)

export const fitsWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)

export async function centre(locator: Locator): Promise<Point> {
  const box = (await locator.boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/** Real touch input through the browser, so touch-action and scrolling apply as on a device. */
export async function swipe(page: Page, from: Point, to: Point, hold?: () => Promise<void>) {
  const session = await page.context().newCDPSession(page)
  const steps = 12
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] })
  for (let step = 1; step <= steps; step++) {
    const at = { x: from.x + ((to.x - from.x) * step) / steps, y: from.y + ((to.y - from.y) * step) / steps }
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [at] })
    // Paced by frames, as a finger is; moves sent all at once read as a fling.
    await painted(page)
  }
  await hold?.()
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await session.detach()
}
