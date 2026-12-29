import { expect, test, type Locator, type Page } from '@playwright/test'

const STORAGE_KEY = 'pattern-to-plank-designs-v1'
const THEME_KEY = 'pattern-to-plank-theme'

async function openHome(page: Page) {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'Design a cutting board and print the shop plan' })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
}

async function seedDesigns(page: Page, designs: Record<string, unknown>[], activeDesignId: string | null = String(designs[0]?.['id'] ?? '')) {
  await page.addInitScript(
    ([key, value]) => {
      localStorage.setItem(key!, value!)
    },
    [STORAGE_KEY, JSON.stringify({ schemaVersion: 1, activeDesignId, designs })],
  )
}

function makeSeedDesign(id: string, name: string, updatedAt: string, stripCount = 3) {
  const strips = Array.from({ length: stripCount }, (_, i) => ({
    id: `${id}-s${i}`,
    speciesId: i % 2 === 0 ? 'walnut' : 'maple',
    widthUm: 31750,
  }))
  return {
    id,
    name,
    grain: 'edge',
    unit: 'in',
    finishedLengthUm: 457200,
    finishedThicknessUm: 38100,
    allowances: { kerfUm: 3175, jointingUm: 1588, flatteningUm: 1588, endTrimUm: 6350, offsetUm: 0 },
    stockBySpecies: {
      walnut: { lengthUm: 1219200, widthUm: 152400, thicknessUm: 44450 },
      maple: { lengthUm: 1219200, widthUm: 152400, thicknessUm: 44450 },
    },
    strips,
    createdAt: updatedAt,
    updatedAt,
  }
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

test.describe('home layout at 390x844 touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('starter cards keep top-aligned mats, visible arrows, card 3 above 760, and stacked equal-width actions', async ({ page }) => {
    await openHome(page)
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

test.describe('home layout at 320x640 touch', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true })

  test('fits without overflow, keeps card 1 high, arrows clear of names, and units on the heading row', async ({ page }) => {
    await openHome(page)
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

    const heading = page.locator('.home__row h2')
    const units = page.locator('.home__units')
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

test.describe('home to designer at 390x844 touch without reduced motion', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'no-preference' })

  test('starting from a scrolled home page opens the designer at scroll 0 with main focused', async ({ page }) => {
    await openHome(page)
    await page.evaluate(() => window.scrollTo({ top: 300, behavior: 'instant' }))
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0)

    const starter = page.locator('.starter__option').last()
    const starterName = (await starter.locator('.starter__name').innerText()).trim()
    await starter.tap()

    await expect(page).toHaveURL(/\/design$/)
    await expect(page.getByRole('heading', { level: 1, name: starterName })).toBeVisible()
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
    await expect(page.getByRole('main')).toBeFocused()
  })
})

test.describe('returning home view', () => {
  test('Continue opens /design in one click, and reload stays on /design', async ({ page }) => {
    await seedDesigns(page, [
      makeSeedDesign('d1', 'Walnut Prep', '2026-03-01T10:00:00.000Z'),
      makeSeedDesign('d2', 'Maple Serving', '2026-04-01T10:00:00.000Z'),
    ], 'd1')
    await openHome(page)

    const continueLink = page.getByRole('link', { name: 'Continue' })
    await expect(continueLink).toHaveAccessibleDescription('Walnut Prep')
    await continueLink.click()

    await expect(page).toHaveURL(/\/design$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Walnut Prep' })).toBeVisible()

    await page.reload()
    await expect(page).toHaveURL(/\/design$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Walnut Prep' })).toBeVisible()
  })

  for (const theme of ['light', 'dark'] as const) {
    test(`at 320x480 in ${theme} theme with a long unbroken name, fits width and Continue is visible without scrolling`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 480 })
      await page.addInitScript(
        ([key, value]) => {
          localStorage.setItem(key!, value!)
        },
        [THEME_KEY, theme],
      )
      await seedDesigns(page, [
        makeSeedDesign('long', 'SupercalifragilisticexpialidociousCuttingBoardDesign', '2026-05-01T10:00:00.000Z'),
      ], 'long')

      await openHome(page)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

      const continueLink = page.getByRole('link', { name: 'Continue' })
      await expect(continueLink).toBeVisible()
      const box = (await continueLink.boundingBox())!
      expect(box.y + box.height).toBeLessThanOrEqual(480)
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(320)
    })
  }

  test('keyboard Tab reaches Continue, recent rows, All designs, units and starters in order', async ({ page }) => {
    await seedDesigns(page, [
      makeSeedDesign('a1', 'Active Board', '2026-05-01T10:00:00.000Z'),
      makeSeedDesign('r1', 'Recent One', '2026-04-01T10:00:00.000Z'),
      makeSeedDesign('r2', 'Recent Two', '2026-03-01T10:00:00.000Z'),
    ], 'a1')
    await openHome(page)

    const order: string[] = []
    await page.getByRole('link', { name: 'Continue' }).focus()
    const recordFocus = async () =>
      page.evaluate(() => {
        const el = document.activeElement
        return el?.textContent?.trim().replace(/\s+/g, ' ') ?? ''
      })

    order.push(await recordFocus())
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab')
      order.push(await recordFocus())
    }

    expect(order[0]).toBe('Continue')
    expect(order[1]).toContain('Recent One')
    expect(order[2]).toContain('Recent Two')
    expect(order[3]).toBe('All designs')
    expect(order[4]).toBe('in')
    expect(order[5]).toBe('mm')
    expect(order[6]).toContain('Walnut & Maple Prep Board')
  })
})

test('/design on empty storage redirects to /', async ({ page }) => {
  await page.goto('/design')
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Design a cutting board and print the shop plan' })).toBeVisible()
  expect(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY)).toBeNull()
})

test.describe('stock drawing scroll-edge marker on /recipe', () => {
  test('marks right edge on /recipe at 390 wide until scrolled, hides in print, and omits at 1440', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/recipe')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const recipeViewport = page.locator('.stock-layout__viewport').first()
    await expect(recipeViewport).toHaveAttribute('data-more', '')
    await recipeViewport.locator('.recipe__scroll').evaluate((el) => {
      el.scrollLeft = el.scrollWidth
    })
    await expect(recipeViewport).not.toHaveAttribute('data-more')

    await recipeViewport.locator('.recipe__scroll').evaluate((el) => {
      el.scrollLeft = 0
    })
    await expect(recipeViewport).toHaveAttribute('data-more', '')
    await page.emulateMedia({ media: 'print' })
    const printAfterContent = await recipeViewport.evaluate((el) => getComputedStyle(el, '::after').content)
    expect(printAfterContent).toBe('none')

    await page.emulateMedia({ media: 'screen' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/recipe')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.locator('.stock-layout__viewport').first()).not.toHaveAttribute('data-more')
  })
})
