import { expect, test, type Page } from '@playwright/test'
import { centre, fitsWidth, settled, scrollY, swipe } from './touch'

const PREP = 'Walnut & Maple Prep Board'
const STORAGE_KEY = 'pattern-to-plank-designs-v1'

const strips = (page: Page) => page.getByRole('list', { name: 'Board strips' }).getByRole('listitem')
const widths = (page: Page) => page.locator('.strip__width')
const controls = (page: Page) => page.locator('.inspector__strip')
const heading = (page: Page) => page.locator('.inspector__strip h2')

async function startPrep(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: PREP }).tap()
  await expect(strips(page)).toHaveCount(9)
}

/** Buttons, fields and handles smaller than a finger, and ones that another control covers. */
const targetProblems = (page: Page) => page.evaluate(() => {
  const root = document.querySelector('dialog[open]') ?? document
  const problems: string[] = []
  for (const element of root.querySelectorAll<HTMLElement>('button, .button, .nav-link, input, select, summary, .strip__grip')) {
    if (!element.checkVisibility() || element.closest('.TanStackRouterDevtools')) continue
    const name = element.getAttribute('aria-label') ?? element.textContent ?? element.className
    element.scrollIntoView({ block: 'center', behavior: 'instant' })
    const { left, top, width, height } = element.getBoundingClientRect()
    if (width < 43 || height < 43) problems.push(`${name}: ${width.toFixed(1)}x${height.toFixed(1)}`)
    if ((element as HTMLButtonElement).disabled) continue
    const hit = document.elementFromPoint(left + width / 2, top + height / 2)
    if (!hit || !(element.contains(hit) || hit.contains(element))) problems.push(`${name}: covered by ${hit?.className}`)
  }
  window.scrollTo({ top: 0, behavior: 'instant' })
  return problems
})

for (const [width, height] of [[320, 640], [375, 667], [390, 844], [768, 1024], [844, 390]] as const) {
  test.describe(`touch at ${width}x${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true })

    test('every page fits, with targets big enough for a finger', async ({ page }) => {
      await page.goto('/')
      await expect(page.getByRole('heading', { level: 1, name: 'Design a cutting board and print the shop plan' })).toBeVisible()
      await expect(page.getByRole('heading', { level: 2, name: 'Start a new board' })).toBeVisible()
      expect(await targetProblems(page)).toEqual([])
      await startPrep(page)
      await page.getByText('Allowances', { exact: true }).tap()
      await page.getByText('Lumber stock', { exact: true }).tap()
      expect(await targetProblems(page)).toEqual([])
      expect(await fitsWidth(page)).toBe(true)

      await page.getByRole('button', { name: 'Designs' }).tap()
      await page.getByRole('button', { name: 'New from example / blank' }).tap()
      expect(await targetProblems(page)).toEqual([])
      expect(await page.getByRole('dialog').evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth)).toBe(true)

      for (const [path, title] of [['/recipe', PREP], ['/updates', 'Updates'], ['/about', 'About'], ['/missing', 'Page not found']] as const) {
        await page.goto(path)
        await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
        expect(await targetProblems(page), path).toEqual([])
        expect(await fitsWidth(page), path).toBe(true)
      }
    })

    test('strips can be added, edited, moved, resized and removed by touch', async ({ page }) => {
      await startPrep(page)
      // The strips keep their proportions while they are stretched to fit a finger.
      const [first, second] = await strips(page).evaluateAll((items) => items.map((item) => item.getBoundingClientRect().height))
      expect(first! / second!).toBeCloseTo(1.5 / 1.25, 1)

      await page.getByRole('button', { name: 'Add strip' }).tap()
      await expect(strips(page)).toHaveCount(10)
      await expect(heading(page)).toHaveText('Selected strip #10')
      // The new strip is in view and so are its controls, which do not cover it.
      await expect(strips(page).nth(9)).toBeInViewport({ ratio: 1 })
      await expect(controls(page).getByRole('button', { name: 'Delete' })).toBeInViewport({ ratio: 1 })

      await controls(page).getByRole('combobox', { name: 'Species' }).selectOption('wenge')
      await controls(page).getByRole('button', { name: '- 1/8"' }).tap()
      await expect(widths(page).nth(9)).toHaveText('1 3/8"')
      const field = controls(page).getByRole('textbox', { name: 'Width' })
      await field.tap()
      await field.fill('1 1/4')
      await field.press('Enter')
      await expect(widths(page).nth(9)).toHaveText('1 1/4"')
      await controls(page).getByRole('button', { name: 'Move up' }).tap()
      await expect(heading(page)).toHaveText('Selected strip #9')
      await controls(page).getByRole('button', { name: 'Duplicate' }).tap()
      await expect(strips(page)).toHaveCount(11)
      await controls(page).getByRole('button', { name: 'Delete' }).tap()
      await expect(strips(page)).toHaveCount(10)

      // Dragging: the handle follows the finger, and the page stays where it is.
      await strips(page).nth(3).getByRole('button').tap()
      await settled(page)
      const start = await scrollY(page)
      const handle = await centre(strips(page).nth(3).locator('.strip__resize'))
      const strip = (await strips(page).nth(3).boundingBox())!
      await swipe(page, handle, { x: handle.x, y: handle.y + (strip.height / 1.25) * 0.26 }, async () => expect(await scrollY(page)).toBe(start))
      await expect(widths(page).nth(3)).toHaveText('1 1/2"')
      // Away from the edges of the screen, where a reorder scrolls.
      await strips(page).nth(3).evaluate((item) => item.scrollIntoView({ block: 'center', behavior: 'instant' }))
      await settled(page)
      const middle = await scrollY(page)
      const grip = await centre(strips(page).nth(3).locator('.strip__grip'))
      const above = (await strips(page).nth(2).boundingBox())!
      await swipe(page, grip, { x: grip.x, y: above.y + above.height * 0.2 }, async () => expect(await scrollY(page)).toBe(middle))
      await expect(heading(page)).toHaveText('Selected strip #3')
    })
  })
}

test.describe('on a phone', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true })

  test('holding a strip at the edge of the screen scrolls to the strips beyond it', async ({ page }) => {
    await startPrep(page)
    const grip = await centre(strips(page).nth(0).locator('.strip__grip'))
    const dock = (await controls(page).boundingBox())!
    await swipe(page, grip, { x: grip.x, y: dock.y - 10 }, async () => {
      await expect(strips(page).nth(8)).toHaveClass(/strip--drop-after/)
    })
    await expect(heading(page)).toHaveText('Selected strip #9')
    await expect(strips(page).nth(8)).toBeInViewport({ ratio: 1 })
  })

  test('very different widths stay usable, and the ruler does not claim a scale they break', async ({ page }) => {
    await startPrep(page)
    const field = controls(page).getByRole('textbox', { name: 'Width' })
    await field.fill('1/4')
    await field.press('Enter')
    for (const strip of await strips(page).all()) expect((await strip.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await expect(page.locator('.ruler--width .ruler__scale')).toBeHidden()
    await expect(page.locator('.ruler--width .ruler__total')).toContainText('11 1/4"')

    // Strips above the least height still resize under the finger.
    await strips(page).nth(2).getByRole('button').tap()
    await settled(page)
    const handle = await centre(strips(page).nth(2).locator('.strip__resize'))
    const before = (await strips(page).nth(2).boundingBox())!
    await swipe(page, handle, { x: handle.x, y: handle.y + 40 })
    const after = (await strips(page).nth(2).boundingBox())!
    expect(await widths(page).nth(2).textContent()).not.toBe('1 1/2"')
    expect(after.height).toBeGreaterThan(before.height + 25)
  })

  test('designs can be copied, renamed, exported, deleted, imported and opened by touch', async ({ page }) => {
    await startPrep(page)
    await page.getByRole('button', { name: 'Designs' }).tap()
    const dialog = page.getByRole('dialog', { name: 'Designs' })
    const titles = dialog.getByRole('list', { name: 'Saved designs' }).getByRole('heading', { level: 4 })
    const row = (name: string) => dialog.getByRole('listitem', { name, exact: true })

    await row(PREP).getByRole('button', { name: 'Duplicate' }).tap()
    await row(`${PREP} (copy)`).getByRole('button', { name: 'Rename' }).tap()
    await dialog.getByLabel('Design name').fill('Shop copy')
    await dialog.getByRole('button', { name: 'Save' }).tap()
    await expect(titles).toHaveText([PREP, 'Shop copy'])

    const downloading = page.waitForEvent('download')
    await row('Shop copy').getByRole('button', { name: 'Export JSON' }).tap()
    const file = await (await downloading).path()
    await row('Shop copy').getByRole('button', { name: 'Delete' }).tap()
    await dialog.getByRole('button', { name: 'Confirm' }).tap()
    await expect(titles).toHaveText([PREP])

    const choosing = page.waitForEvent('filechooser')
    await dialog.getByRole('button', { name: 'Import design (.p2p.json)' }).tap()
    await (await choosing).setFiles(file)
    await row('Shop copy').getByRole('button', { name: 'Open' }).tap()
    await expect(dialog).toBeHidden()
    await expect(page.getByRole('heading', { level: 1, name: 'Shop copy' })).toBeVisible()
  })

  test('the recipe tables fit and the drawings say they can be swiped', async ({ page }) => {
    await startPrep(page)
    // A second walnut width, so walnut is milled to two thicknesses.
    const field = controls(page).getByRole('textbox', { name: 'Width' })
    await field.fill('1 1/4')
    await field.press('Enter')
    await page.goto('/recipe')
    await expect(page.getByRole('table', { name: 'Thickness to mill' }).locator('tbody tr')).toHaveCount(4)
    for (const unit of ['in', 'mm']) {
      await page.getByRole('button', { name: unit, exact: true }).tap()
      for (const name of ['Strip list', 'Material needed', 'Thickness to mill']) {
        expect(await page.getByRole('region', { name }).evaluate((region) => region.scrollWidth - region.clientWidth), `${name} in ${unit}`).toBeLessThanOrEqual(0)
      }
    }
    await expect(page.getByText('Swipe a drawing sideways')).toBeVisible()
    await page.emulateMedia({ media: 'print' })
    await expect(page.getByText('Swipe a drawing sideways')).toBeHidden()
  })
})

test('a new page opens at its top with focus on it, and going back returns to the same place', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 400 })
  await page.goto('/')
  await page.getByRole('button', { name: PREP }).click()
  await page.evaluate(() => window.scrollTo({ top: 120, behavior: 'instant' }))
  await page.getByRole('link', { name: 'View & print recipe' }).press('Enter')
  await expect(page.getByRole('heading', { name: 'Build steps' })).toBeVisible()
  await expect.poll(() => scrollY(page)).toBe(0)
  await expect(page.getByRole('main')).toBeFocused()
  await page.goBack()
  await expect(strips(page)).toHaveCount(9)
  await expect.poll(() => scrollY(page)).toBeGreaterThan(0)
})

test('a design file with an absurd size opens without freezing the page', async ({ page }) => {
  await startPrepWithMouse(page)
  const design = JSON.parse((await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY))!).designs[0]
  const text = JSON.stringify({ format: 'pattern-to-plank-design', schemaVersion: 1, design: { ...design, id: 'huge', name: 'Huge', finishedLengthUm: 6e11 } })
  await page.getByRole('button', { name: 'Designs' }).click()
  await page.getByLabel('Design file').setInputFiles({ name: 'huge.json', mimeType: 'application/json', buffer: Buffer.from(text) })
  await page.getByRole('listitem', { name: 'Huge' }).getByRole('button', { name: 'Open' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Huge' })).toBeVisible()
  await expect(page.getByText('Board cannot be built yet', { exact: true })).toBeVisible()
  expect(await page.locator('.ruler__tick').count()).toBeLessThan(100)
})

async function startPrepWithMouse(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: PREP }).click()
  await expect(strips(page)).toHaveCount(9)
}
