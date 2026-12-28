import { expect, test, type Locator, type Page } from '@playwright/test'

async function openWelcome(page: Page) {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'Design a cutting board and print the shop plan' })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
}

async function textRects(locator: Locator) {
  return locator.evaluate((element) => {
    const range = document.createRange()
    range.selectNodeContents(element)
    return Array.from(range.getClientRects()).map(({ x, y, width, height }) => ({ x, y, width, height }))
  })
}

function rectsOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
}

test.describe('welcome layout at 1440x900', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('the allowances row finishes above the fold', async ({ page }) => {
    await openWelcome(page)
    const allowances = page.locator('.recipe__allowances dd')
    await expect(allowances).toBeVisible()
    const box = (await allowances.boundingBox())!
    expect(box.y + box.height).toBeLessThanOrEqual(900)
  })
})

test.describe('welcome layout at 390x844 touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('starter cards keep top-aligned mats, visible arrows, card 3 above 760, and stacked equal-width actions', async ({ page }) => {
    await openWelcome(page)
    const cards = page.locator('.starter__option')
    await expect(cards).toHaveCount(3)

    const arrows = page.locator('.starter__arrow')
    await expect(arrows).toHaveCount(3)
    for (let i = 0; i < 3; i++) {
      await expect(arrows.nth(i)).toBeVisible()
      const cardBox = (await cards.nth(i).boundingBox())!
      const matBox = (await cards.nth(i).locator('.starter__mat').boundingBox())!
      expect(matBox.y - cardBox.y, `mat ${i + 1} top offset`).toBeLessThanOrEqual(16)
      expect(matBox.y - cardBox.y, `mat ${i + 1} top offset`).toBeGreaterThanOrEqual(0)
    }

    const card3Box = (await cards.nth(2).boundingBox())!
    expect(card3Box.y).toBeLessThanOrEqual(760)

    const actions = page.locator('.starter > .action-row').getByRole('button')
    await expect(actions).toHaveCount(2)
    const first = (await actions.nth(0).boundingBox())!
    const second = (await actions.nth(1).boundingBox())!
    expect(Math.abs(first.width - second.width)).toBeLessThanOrEqual(1)
    expect(Math.abs(first.x - second.x)).toBeLessThanOrEqual(1)
    expect(second.y).toBeGreaterThanOrEqual(first.y + first.height)
  })
})

test.describe('welcome layout at 320x640 touch', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true })

  test('fits without overflow, keeps card 1 high, arrows clear of names, and units on the heading row', async ({ page }) => {
    await openWelcome(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

    const cards = page.locator('.starter__option')
    await expect(cards).toHaveCount(3)
    const card1Box = (await cards.nth(0).boundingBox())!
    expect(card1Box.y).toBeLessThanOrEqual(520)

    for (let i = 0; i < 3; i++) {
      const arrow = cards.nth(i).locator('.starter__arrow')
      const name = cards.nth(i).locator('.starter__name')
      await expect(arrow).toBeVisible()
      const arrowBox = (await arrow.boundingBox())!
      const nameLineRects = await textRects(name)
      for (const rect of nameLineRects) {
        expect(rectsOverlap(arrowBox, rect), `arrow ${i + 1} overlaps name text`).toBe(false)
      }
    }

    const heading = page.locator('.editor__welcome-row h2')
    const units = page.locator('.editor__welcome-units')
    const unitsLabel = units.getByText('Units', { exact: true })
    const unitsGroup = units.getByRole('group', { name: 'Units' })

    const headingBox = (await heading.boundingBox())!
    const labelBox = (await unitsLabel.boundingBox())!
    const groupBox = (await unitsGroup.boundingBox())!
    const unitsBox = (await units.boundingBox())!

    const labelCenter = labelBox.y + labelBox.height / 2
    const groupCenter = groupBox.y + groupBox.height / 2
    expect(Math.abs(labelCenter - groupCenter)).toBeLessThanOrEqual(4)
    expect(unitsBox.x).toBeGreaterThanOrEqual(headingBox.x + headingBox.width - 1)
    expect(unitsBox.y).toBeLessThan(headingBox.y + headingBox.height)
    expect(unitsBox.y + unitsBox.height).toBeGreaterThan(headingBox.y)
  })
})

test.describe('welcome to designer at 390x844 touch without reduced motion', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'no-preference' })

  test('starting from a scrolled welcome view opens the designer at the top with instant scroll behavior and focused heading', async ({ page }) => {
    await openWelcome(page)

    await page.evaluate(() => window.scrollTo({ top: 500, behavior: 'instant' }))
    expect(await page.evaluate(() => window.scrollY)).toBe(500)

    await page.evaluate(() => {
      const calls: unknown[][] = []
      const original = window.scrollTo.bind(window)
      ;(window as unknown as { __scrollToCalls: unknown[][] }).__scrollToCalls = calls
      window.scrollTo = ((...args: unknown[]) => {
        calls.push(args)
        return (original as (...a: unknown[]) => void)(...args)
      }) as typeof window.scrollTo
    })

    const starter = page.locator('.starter__option').last()
    const starterName = (await starter.locator('.starter__name').innerText()).trim()
    await starter.tap()

    const heading = page.getByRole('heading', { level: 1, name: starterName })
    await expect(heading).toBeVisible()
    const scrollToCalls = await page.evaluate(() => (window as unknown as { __scrollToCalls: unknown[][] }).__scrollToCalls)
    expect(scrollToCalls).toContainEqual([{ top: 0, behavior: 'instant' }])
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
    await expect(heading).toBeFocused()
    await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'auto')
  })
})

test.describe('stock drawing scroll-edge marker', () => {
  test('marks right edge on / and /recipe at 390 wide until scrolled, hides in print, and omits at 1440', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openWelcome(page)

    const welcomeViewport = page.locator('.stock-layout__viewport').first()
    await expect(welcomeViewport).toHaveAttribute('data-more', '')
    await welcomeViewport.locator('.recipe__scroll').evaluate((el) => {
      el.scrollLeft = el.scrollWidth
    })
    await expect(welcomeViewport).not.toHaveAttribute('data-more')

    await page.goto('/recipe')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const recipeViewport = page.locator('.stock-layout__viewport').first()
    await expect(recipeViewport).toHaveAttribute('data-more', '')
    await recipeViewport.locator('.recipe__scroll').evaluate((el) => {
      el.scrollLeft = el.scrollWidth
    })
    await expect(recipeViewport).not.toHaveAttribute('data-more')

    // Reset scroll so data-more is active again, then verify print suppresses the overlay.
    await recipeViewport.locator('.recipe__scroll').evaluate((el) => {
      el.scrollLeft = 0
    })
    await expect(recipeViewport).toHaveAttribute('data-more', '')
    await page.emulateMedia({ media: 'print' })
    const printAfterContent = await recipeViewport.evaluate((el) => getComputedStyle(el, '::after').content)
    expect(printAfterContent).toBe('none')

    await page.emulateMedia({ media: 'screen' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await openWelcome(page)
    await expect(page.locator('.stock-layout__viewport').first()).not.toHaveAttribute('data-more')
    await page.goto('/recipe')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.locator('.stock-layout__viewport').first()).not.toHaveAttribute('data-more')
  })
})
