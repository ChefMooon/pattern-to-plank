import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { centre, fitsWidth, scrollY, settled, swipe } from './touch'

const STORAGE_KEY = 'pattern-to-plank-designs-v1'
const PREP = 'Walnut & Maple Prep Board'
const SERVING = 'Classic Striped Serving Board'
/** The prep board's species, top to bottom. */
const PREP_ORDER = ['Black Walnut', 'Hard Maple', 'American Cherry', 'Hard Maple', 'Black Walnut', 'Hard Maple', 'American Cherry', 'Hard Maple', 'Black Walnut']

const strips = (page: Page) => page.getByRole('list', { name: 'Board strips' }).getByRole('listitem')
const stripButton = (page: Page, index: number) => strips(page).nth(index).getByRole('button')
const stripNames = (page: Page) => page.locator('.strip__name')
const stripWidths = (page: Page) => page.locator('.strip__width')
const boardWidth = (page: Page) => page.locator('.inspector__readout .mono')
const inspector = (page: Page) => page.getByRole('complementary', { name: 'Inspector' })
const widthField = (page: Page) => inspector(page).getByLabel('Width', { exact: true })
const undoButton = (page: Page) => page.getByRole('button', { name: 'Undo' })

const saved = (page: Page) => page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY)

async function startExample(page: Page, name: string) {
  await page.goto('/')
  await page.getByRole('button', { name }).click()
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
}

/** Screen pixels for a width of strip, on a board that is 12 1/2" wide. */
async function prepPixels(page: Page, inches: number) {
  const box = (await page.getByRole('list', { name: 'Board strips' }).boundingBox())!
  return (box.height / 12.5) * inches
}

test('first open offers the starter picker, and the picked board persists across a reload', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'Design a cutting board and print the shop plan' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: 'Start a new board' })).toBeVisible()
  expect(await saved(page)).toBeNull()

  await page.getByRole('button', { name: PREP }).click()
  await expect(stripNames(page)).toHaveText(PREP_ORDER)
  await expect(boardWidth(page)).toHaveText('12 1/2"')
  const library = JSON.parse((await saved(page))!)
  expect(library.schemaVersion).toBe(1)
  expect(library.designs.map((design: { name: string }) => design.name)).toEqual([PREP])

  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: PREP })).toBeVisible()
  await expect(stripNames(page)).toHaveText(PREP_ORDER)
  expect(JSON.parse((await saved(page))!)).toEqual(library)
})

test('a pointer drag resizes a strip, and one undo restores it', async ({ page }) => {
  await startExample(page, PREP)
  await stripButton(page, 1).click()
  await expect(undoButton(page)).toBeDisabled()

  const from = await centre(strips(page).nth(1).locator('.strip__resize'))
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x, from.y + await prepPixels(page, 0.25), { steps: 12 })
  // Live, before the pointer is released.
  await expect(boardWidth(page)).toHaveText('12 3/4"')
  await page.mouse.up()
  await expect(stripWidths(page).nth(1)).toHaveText('1 1/2"')

  await page.keyboard.press('Control+z')
  await expect(stripWidths(page).nth(1)).toHaveText('1 1/4"')
  await expect(boardWidth(page)).toHaveText('12 1/2"')
  // The whole drag was one history entry.
  await expect(undoButton(page)).toBeDisabled()
})

test('a pointer drag reorders the strips, and one undo restores the order', async ({ page }) => {
  await startExample(page, PREP)

  const from = await centre(strips(page).nth(0).locator('.strip__grip'))
  const third = await centre(strips(page).nth(2))
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x, third.y + 4, { steps: 12 })
  await page.mouse.up()
  await expect(stripNames(page)).toHaveText(['Hard Maple', 'American Cherry', 'Black Walnut', ...PREP_ORDER.slice(3)])

  await page.keyboard.press('Control+z')
  await expect(stripNames(page)).toHaveText(PREP_ORDER)
  await expect(undoButton(page)).toBeDisabled()
})

for (const colorScheme of ['light', 'dark'] as const) {
  for (const viewport of [{ width: 320, height: 480 }, { width: 1440, height: 900 }]) {
    test(`keyboard and typed editing fits ${viewport.width}x${viewport.height} in ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
      await page.setViewportSize(viewport)
      await page.goto('/')
      await expect.poll(() => fitsWidth(page)).toBe(true)
      // A face-grain board: a 2 1/4" strip cannot be built from 1 1/2" stock in edge grain.
      await page.getByRole('button', { name: SERVING }).click()
      await expect(page.locator('html')).toHaveClass(colorScheme === 'dark' ? /\bdark\b/ : /^(?!.*\bdark\b)/)

      await stripButton(page, 0).focus()
      await page.keyboard.press('ArrowDown')
      await expect(stripButton(page, 1)).toBeFocused()
      await expect(stripButton(page, 1)).toHaveAttribute('aria-pressed', 'true')
      await page.keyboard.press('+')
      await expect(stripWidths(page).nth(1)).toHaveText('1 3/8"')
      await page.keyboard.press('Alt+ArrowUp')
      await expect(stripButton(page, 0)).toBeFocused()
      await expect(stripNames(page).nth(0)).toHaveText('Black Walnut')
      await expect(stripWidths(page).nth(0)).toHaveText('1 3/8"')

      await widthField(page).fill('2 1/4')
      await widthField(page).press('Enter')
      await expect(stripWidths(page).nth(0)).toHaveText('2 1/4"')
      await expect(boardWidth(page)).toHaveText('11"')
      await expect(page.locator('.editor__summary')).toContainText('Buildable')

      await page.getByRole('button', { name: 'mm', exact: true }).click()
      await expect(widthField(page)).toHaveValue('57.2 mm')
      await expect(boardWidth(page)).toHaveText('279.4 mm')
      await inspector(page).getByText('Allowances', { exact: true }).click()
      await inspector(page).getByText('Lumber stock', { exact: true }).click()
      await expect(inspector(page).getByLabel('Saw kerf')).toBeVisible()
      await expect.poll(() => fitsWidth(page)).toBe(true)

      await page.getByRole('button', { name: 'in', exact: true }).click()
      await expect(widthField(page)).toHaveValue('2 1/4"')
      await expect.poll(() => fitsWidth(page)).toBe(true)
      // Switching units never changed the stored size: 2 1/4" exactly.
      expect(JSON.parse((await saved(page))!).designs[0].strips[0].widthUm).toBe(57_150)

      await page.getByRole('link', { name: 'View & print recipe' }).click()
      await expect(page.getByRole('heading', { name: 'Build steps' })).toBeVisible()
      await expect.poll(() => fitsWidth(page)).toBe(true)
    })
  }
}

test('stock that is too thin warns in the designer and withholds the build plan', async ({ page }) => {
  await startExample(page, PREP)
  await inspector(page).getByText('Lumber stock', { exact: true }).click()
  const thickness = inspector(page).getByRole('group', { name: 'Black Walnut' }).getByLabel('Stock thickness')
  await thickness.fill('1')
  await thickness.press('Enter')

  const message = 'Strip 1 (Black Walnut, 1 1/2" wide) needs 1 9/16" thick stock, but Black Walnut stock is 1" thick.'
  const banner = page.locator('.editor__bench .alert')
  await expect(banner).toContainText('Board cannot be built yet')
  await expect(banner).toContainText(message)
  await expect(page.getByText('Not buildable', { exact: true })).toBeVisible()
  await expect(strips(page)).toHaveCount(9)

  await page.goto('/recipe')
  await expect(page.getByText('Not buildable yet')).toBeVisible()
  await expect(page.getByRole('main')).toContainText(message)
  await expect(page.getByRole('link', { name: 'Return to Designer' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Print recipe' })).toBeDisabled()
  for (const heading of ['Strip list', 'Material needed', 'Stock layouts', 'Build steps']) {
    await expect(page.getByRole('heading', { name: heading })).toHaveCount(0)
  }
  await expect(page.locator('.stock-layout__svg')).toHaveCount(0)
})

test('saved designs can be copied, renamed, exported, deleted and imported without losing any', async ({ page }) => {
  await startExample(page, PREP)
  await page.getByRole('button', { name: 'Designs' }).click()
  const dialog = page.getByRole('dialog', { name: 'Designs' })
  const titles = dialog.getByRole('list', { name: 'Saved designs' }).getByRole('heading', { level: 4 })
  const row = (name: string) => dialog.getByRole('listitem').filter({ has: page.getByRole('heading', { level: 4, name, exact: true }) })

  await row(PREP).getByRole('button', { name: 'Duplicate' }).click()
  await expect(titles).toHaveText([PREP, `${PREP} (copy)`])

  await row(`${PREP} (copy)`).getByRole('button', { name: 'Rename' }).click()
  await dialog.getByLabel('Design name').fill('Shop copy')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(titles).toHaveText([PREP, 'Shop copy'])

  const downloading = page.waitForEvent('download')
  await row('Shop copy').getByRole('button', { name: 'Export JSON' }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toBe('shop-copy.p2p.json')
  const exported = await readFile(await download.path(), 'utf8')
  const envelope = JSON.parse(exported)
  expect(envelope).toMatchObject({ format: 'pattern-to-plank-design', schemaVersion: 1, design: { name: 'Shop copy' } })
  expect(envelope.design.strips).toHaveLength(9)

  await row('Shop copy').getByRole('button', { name: 'Delete' }).click()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(titles).toHaveText([PREP, 'Shop copy'])
  await row('Shop copy').getByRole('button', { name: 'Delete' }).click()
  await dialog.getByRole('button', { name: 'Confirm' }).click()
  await expect(titles).toHaveText([PREP])

  const before = (await saved(page))!
  const file = dialog.getByLabel('Design file')
  const importText = (text: string) => file.setInputFiles({ name: 'design.p2p.json', mimeType: 'application/json', buffer: Buffer.from(text) })

  await importText('{"format":')
  await expect(dialog.getByRole('alert')).toContainText('This file is not valid JSON.')
  await expect(titles).toHaveText([PREP])
  expect(await saved(page)).toBe(before)

  await importText(JSON.stringify({ ...envelope, schemaVersion: 2 }))
  await expect(dialog.getByRole('alert')).toContainText('This file was made by a newer version of Pattern to Plank.')
  await expect(titles).toHaveText([PREP])
  expect(await saved(page)).toBe(before)

  await importText(exported)
  await expect(titles).toHaveText([PREP, 'Shop copy'])
  await expect(dialog.getByRole('alert')).toHaveCount(0)

  await page.reload()
  await page.getByRole('button', { name: 'Designs' }).click()
  await expect(titles).toHaveText([PREP, 'Shop copy'])
})

test('a buildable recipe lists strips, material, layouts and steps, and prints without chrome from dark mode', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await startExample(page, PREP)
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Recipe' }).click()
  await expect(page.getByRole('heading', { level: 1, name: PREP })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Print recipe' })).toBeEnabled()

  const stripRows = page.getByRole('table', { name: 'Strip list' }).locator('tbody tr')
  await expect(stripRows.locator('td:nth-child(2)')).toHaveText(PREP_ORDER)
  await expect(stripRows.nth(0).locator('td')).toHaveText(['Black Walnut', '1 1/2"', '1 5/8"', '19"', '1 9/16"'])

  const material = page.getByRole('table', { name: 'Material needed' })
  await expect(material.locator('tbody th')).toHaveText(['Black Walnut', 'Hard Maple', 'American Cherry'])
  await expect(material.locator('tbody tr').nth(0).locator('td')).toHaveText(['48" × 6" × 1 3/4"', '1', 'Price not set', '3.50'])
  await expect(material.locator('tfoot td')).toHaveText(['', '3', 'Price not set', '10.50'])
  await expect(page.getByRole('table', { name: 'Thickness to mill' }).locator('tbody tr')).toHaveText([
    /Black Walnut\s*1\s9\/16"\s*1/, /Hard Maple\s*1\s5\/16"\s*1/, /American Cherry\s*1\s9\/16"\s*1/,
  ])

  const drawings = page.getByRole('img', { name: /board 1 of 1/ })
  await expect(drawings).toHaveCount(3)
  for (const [index, [name, count, mill]] of ([['Black Walnut', 3, '1 9/16"'], ['Hard Maple', 4, '1 5/16"'], ['American Cherry', 2, '1 9/16"']] as const).entries()) {
    await expect(drawings.nth(index)).toHaveAccessibleName(`${name} board 1 of 1: ${count} strips placed on 48" by 6" stock planed to ${mill}`)
    await expect(drawings.nth(index).locator('.stock-layout__part')).toHaveCount(count)
  }

  await expect(page.getByRole('list', { name: 'Build steps' }).getByRole('heading', { level: 3 })).toHaveText([
    'Mill stock to thickness',
    'Crosscut to rough length',
    'Rip strips',
    'Dry-fit and alternate grain',
    'Glue and clamp',
    'Flatten long-grain faces',
    'Square the ends',
    'Finish',
  ])

  const navigation = page.getByRole('navigation', { name: 'Main navigation' })
  const chrome = [navigation, page.locator('footer.site-footer'), page.locator('.recipe-toolbar'), page.locator('.skip-link')]
  await expect(page.locator('html')).toHaveClass(/\bdark\b/)
  await expect(navigation).toBeVisible()
  await page.emulateMedia({ media: 'print', colorScheme: 'dark' })
  for (const element of chrome) await expect(element).toBeHidden()
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await expect(page.locator('body')).toHaveCSS('color', 'rgb(0, 0, 0)')
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'light')
  await expect(drawings).toHaveCount(3)
  await expect(drawings.first()).toBeVisible()
  await expect(stripRows.first()).toBeVisible()
})

test('mixed widths of one species are cut from boards of their own thickness, in inches and millimetres', async ({ page }) => {
  await startExample(page, PREP)
  await stripButton(page, 0).click()
  await widthField(page).fill('1 1/4')
  await widthField(page).press('Enter')
  await expect(page.locator('.editor__summary')).toContainText('4 boards')
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Recipe' }).click()

  const material = page.getByRole('table', { name: 'Material needed' })
  const milled = page.getByRole('table', { name: 'Thickness to mill' }).getByRole('row').filter({ hasText: 'Black Walnut' }).getByRole('cell')
  const walnut = page.getByRole('figure').filter({ has: page.getByRole('heading', { name: /^Black Walnut board/ }) })
  const millStep = page.getByRole('list', { name: 'Build steps' }).getByRole('listitem').first()
  for (const [unit, thin, thick] of [['in', '1 5/16"', '1 9/16"'], ['mm', '33.3 mm', '39.7 mm']] as const) {
    await page.getByRole('button', { name: unit, exact: true }).click()
    await expect(milled).toHaveText([thin, '1', thick, '1'])
    await expect(material.locator('tbody tr').nth(0).locator('td').nth(1)).toHaveText('2')
    await expect(material.locator('tfoot td')).toHaveText(['', '4', 'Price not set', '14.00'])
    await expect(walnut).toHaveCount(2)
    await expect(walnut.nth(0)).toContainText(`Plane to ${thin} thick before cutting`)
    await expect(walnut.nth(0).locator('.stock-layout__part')).toHaveCount(1)
    await expect(walnut.nth(0).getByRole('listitem')).toContainText('(strip list #1)')
    await expect(walnut.nth(1)).toContainText(`Plane to ${thick} thick before cutting`)
    await expect(walnut.nth(1).locator('.stock-layout__part')).toHaveCount(2)
    await expect(walnut.nth(1).getByRole('listitem')).toContainText('(strip list #5, #9)')
    await expect(millStep).toContainText(`1 Black Walnut board to ${thin}; 1 Black Walnut board to ${thick}`)
  }
})

test('a 31.8 mm strip shares its board with 1 1/4" strips, planed to the thicker size', async ({ page }) => {
  await startExample(page, PREP)
  await page.getByRole('button', { name: 'mm', exact: true }).click()
  await stripButton(page, 1).click()
  await widthField(page).fill('31.8')
  await widthField(page).press('Enter')
  await expect(page.locator('.editor__summary')).toContainText('3 boards')
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Recipe' }).click()

  const maple = (name: string) => page.getByRole('table', { name }).getByRole('row').filter({ hasText: 'Hard Maple' })
  await expect(maple('Material needed').getByRole('cell').nth(1)).toHaveText('1')
  await expect(maple('Thickness to mill').getByRole('cell')).toHaveText(['33.4 mm', '1'])
  await expect(maple('Strip list').locator('td:last-child')).toHaveText(Array(4).fill('33.4 mm'))
  await expect(page.getByRole('img', { name: /^Hard Maple board 1 of 1: 4 strips .* planed to 33\.4 mm$/ })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Build steps' }).getByRole('listitem').first()).toContainText('1 Hard Maple board to 33.4 mm')
})

for (const colorScheme of ['light', 'dark'] as const) {
  test(`stock layouts fill their cards on screen and on Letter and A4 paper from ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme })
    await page.setViewportSize({ width: 1440, height: 900 })
    await startExample(page, PREP)
    await page.goto('/recipe')
    await expect(page.locator('.stock-layout__svg')).toHaveCount(3)

    const fill = () => page.locator('.stock-layout').first().evaluate((card) =>
      card.querySelector('svg')!.getBoundingClientRect().width / card.querySelector('.recipe__scroll')!.clientWidth)
    expect(await fill()).toBeGreaterThanOrEqual(0.95)
    await page.setViewportSize({ width: 768, height: 1024 })
    expect(await fill()).toBeGreaterThanOrEqual(0.95)

    await page.emulateMedia({ media: 'print', colorScheme })
    // Letter and A4 at 96 dots per inch, less the 12mm page margins.
    for (const width of [816 - 91, 794 - 91]) {
      await page.setViewportSize({ width, height: 1056 })
      expect(await fill()).toBeGreaterThanOrEqual(0.95)
      expect(await fitsWidth(page)).toBe(true)
      await expect(page.locator('.stock-layout__hatch').first()).toHaveCSS('stroke', 'rgb(102, 102, 102)')
      await expect(page.locator('.stock-layout__part').first()).toHaveCSS('stroke', 'rgb(0, 0, 0)')
      await expect(page.locator('.recipe__facts > div').first()).toHaveCSS('break-inside', 'avoid')
      await expect(page.locator('.recipe-toolbar')).toBeHidden()
    }
  })
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the narrow designer keeps the board high on the screen and the handle off its edge in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 320, height: 640 })
    await startExample(page, PREP)
    await stripButton(page, 1).click()
    await page.evaluate(() => window.scrollTo(0, 0))

    const box = async (selector: string) => (await page.locator(selector).boundingBox())!
    const header = await box('.site-header')
    const toolbar = await box('.editor__toolbar')
    expect(header.height + toolbar.height).toBeLessThanOrEqual(240)
    expect((await box('.drawing')).y).toBeLessThanOrEqual(300)
    expect((await box('.board')).y).toBeLessThanOrEqual(340)
    for (const control of await page.locator('.editor__toolbar .button').all()) {
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(32)
    }
    const handle = await box('.strip__resize')
    expect(320 - (handle.x + handle.width)).toBeGreaterThanOrEqual(4)
    for (const label of await page.locator('.strip__width').all()) {
      const text = (await label.boundingBox())!
      expect(text.x + text.width).toBeLessThanOrEqual(handle.x)
    }
    await expect.poll(() => fitsWidth(page)).toBe(true)

    // The numbers take their natural width, so the gaps around each × match.
    const parts = await page.locator('.editor__size > span').evaluateAll((spans) => spans.map((span) => {
      const { left, right, width } = span.getBoundingClientRect()
      return { left, right, width }
    }))
    expect(parts[0]!.width).toBeLessThan(40)
    for (const cross of [1, 3]) {
      expect(Math.abs((parts[cross]!.left - parts[cross - 1]!.right) - (parts[cross + 1]!.left - parts[cross]!.right))).toBeLessThanOrEqual(2)
    }

    // The wider badge wraps the name, and the toolbar still keeps its height budget.
    await inspector(page).getByText('Lumber stock', { exact: true }).click()
    const thickness = inspector(page).getByRole('group', { name: 'Black Walnut' }).getByLabel('Stock thickness')
    await thickness.fill('1')
    await thickness.press('Enter')
    const badge = page.locator('.editor__title .badge')
    await expect(badge).toHaveText('Not buildable')
    expect((await box('.site-header')).height + (await box('.editor__toolbar')).height).toBeLessThanOrEqual(240)

    const name = 'Extraordinarilylongunbrokenboardname'.repeat(3)
    await page.getByRole('button', { name: 'Designs' }).click()
    const dialog = page.getByRole('dialog', { name: 'Designs' })
    await dialog.getByRole('button', { name: 'Rename' }).click()
    await dialog.getByLabel('Design name').fill(name)
    await dialog.getByRole('button', { name: 'Save' }).click()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
    // One 20px line of text and its border: the long name never squeezes the badge.
    expect((await badge.boundingBox())!.height).toBeLessThanOrEqual(24)
    await expect.poll(() => fitsWidth(page)).toBe(true)
  })
}

test.describe('touch', () => {
  test.use({ viewport: { width: 390, height: 640 }, hasTouch: true, isMobile: true })

  test('dragging the handles edits the board without scrolling the page', async ({ page }) => {
    await startExample(page, PREP)
    await strips(page).first().scrollIntoViewIfNeeded()
    await settled(page)
    const start = await scrollY(page)

    const grip = await centre(strips(page).nth(0).locator('.strip__grip'))
    const third = (await strips(page).nth(2).boundingBox())!
    // Well inside the lower half of the third strip, which drops below it.
    await swipe(page, grip, { x: grip.x, y: third.y + third.height * 0.8 }, async () => expect(await scrollY(page)).toBe(start))
    await expect(stripNames(page)).toHaveText(['Hard Maple', 'American Cherry', 'Black Walnut', ...PREP_ORDER.slice(3)])
    await undoButton(page).tap()
    await expect(stripNames(page)).toHaveText(PREP_ORDER)

    await stripButton(page, 1).tap()
    await strips(page).nth(1).scrollIntoViewIfNeeded()
    await settled(page)
    const beforeResize = await scrollY(page)
    const handle = await centre(strips(page).nth(1).locator('.strip__resize'))
    await swipe(page, handle, { x: handle.x, y: handle.y + await prepPixels(page, 0.27) })
    await expect(stripWidths(page).nth(1)).toHaveText('1 1/2"')
    expect(await scrollY(page)).toBe(beforeResize)
  })

  test('swiping up across a strip away from its handles scrolls the page and edits nothing', async ({ page }) => {
    await startExample(page, PREP)
    await strips(page).first().scrollIntoViewIfNeeded()
    const start = await scrollY(page)
    const from = await centre(strips(page).nth(4).locator('.strip__name'))

    await swipe(page, from, { x: from.x, y: from.y - 200 })
    await expect.poll(() => scrollY(page)).toBeGreaterThan(start + 50)
    await expect(stripNames(page)).toHaveText(PREP_ORDER)
    await expect(undoButton(page)).toBeDisabled()
  })
})

test('two open tabs share saved designs without overwriting each other', async ({ page, context }) => {
  await startExample(page, PREP)
  const other = await context.newPage()
  await other.goto('/')
  await expect(other.getByRole('heading', { level: 1, name: PREP })).toBeVisible()

  await page.getByRole('button', { name: 'Designs' }).click()
  await page.getByRole('dialog', { name: 'Designs' }).getByRole('button', { name: 'Duplicate' }).click()

  await stripButton(other, 0).focus()
  await other.keyboard.press('+')
  await expect(stripWidths(other).nth(0)).toHaveText('1 5/8"')
  const library = JSON.parse((await saved(other))!)
  expect(library.designs.map((design: { name: string }) => design.name)).toEqual([PREP, `${PREP} (copy)`])

  // The first tab shows the change made in the second without a reload.
  await page.keyboard.press('Escape')
  await expect(stripWidths(page).nth(0)).toHaveText('1 5/8"')
  await expect(undoButton(page)).toBeDisabled()
})

test('at 320px the drawing scrolls inside its region while the page does not, and Preview sample recipe opens /recipe without saving', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/')
  const preview = page.getByRole('region', { name: 'What the shop recipe includes' })
  await expect(preview).toBeVisible()
  expect(await fitsWidth(page)).toBe(true)

  const scrollRegion = preview.locator('.recipe__scroll')
  const overflows = await scrollRegion.evaluate((el) => el.scrollWidth > el.clientWidth)
  expect(overflows).toBe(true)
  expect(await saved(page)).toBeNull()

  await preview.getByRole('link', { name: 'Preview sample recipe' }).click()
  await expect(page).toHaveURL(/\/recipe$/)
  await expect(page.getByRole('heading', { level: 1, name: PREP })).toBeVisible()
  expect(await saved(page)).toBeNull()
})

test('a 1/8" strip on Serving at 1440x900 uses thin mode with miniature, stays clickable and draggable, while Prep stays normal', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await startExample(page, PREP)
  await expect(page.locator('.drawing')).not.toHaveClass(/\bdrawing--thin\b/)
  await expect(page.locator('.board-miniature')).toBeHidden()

  await page.evaluate(() => localStorage.clear())
  await startExample(page, SERVING)
  await stripButton(page, 1).click()
  await widthField(page).fill('1/8')
  await widthField(page).press('Enter')

  await expect(page.locator('.drawing')).toHaveClass(/\bdrawing--thin\b/)
  await expect(page.locator('.board-miniature')).toBeVisible()
  await expect(page.locator('.ruler--width .ruler__scale')).toBeHidden()
  await expect(strips(page).nth(1)).toHaveAttribute('title', '#2 Black Walnut 1/8"')
  const thinBox = (await strips(page).nth(1).boundingBox())!
  expect(thinBox.height).toBeGreaterThanOrEqual(10)

  await stripButton(page, 1).click()
  await expect(stripButton(page, 1)).toHaveAttribute('aria-pressed', 'true')

  const from = await centre(strips(page).nth(1).locator('.strip__grip'))
  const target = await centre(strips(page).nth(3))
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x, target.y + 4, { steps: 12 })
  await page.mouse.up()
  await expect(stripNames(page).nth(3)).toHaveText('Black Walnut')
})
