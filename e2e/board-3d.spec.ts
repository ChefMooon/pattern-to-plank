import { expect, test, type Page } from '@playwright/test'
import { fitsWidth } from './touch'

const PREP = 'Walnut & Maple Prep Board'

const strips = (page: Page) => page.getByRole('list', { name: 'Board strips' }).getByRole('listitem')
const inspector = (page: Page) => page.getByRole('complementary', { name: 'Inspector' })
const view2D = (page: Page) => page.getByRole('button', { name: '2D', exact: true })
const view3D = (page: Page) => page.getByRole('button', { name: '3D', exact: true })
const preview3D = (page: Page) => page.getByRole('region', { name: '3D board preview' })
const presetsGroup = (page: Page) => page.getByRole('group', { name: '3D camera views' })
const undoButton = (page: Page) => page.getByRole('button', { name: 'Undo' })

async function startPrep(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: PREP }).click()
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

test('initial / load and 2D editing issue zero 3D network requests; switching to 3D loads the chunk on demand', async ({ page }) => {
  const requests3D: string[] = []
  page.on('request', (request) => {
    const url = request.url()
    if (/three|board-3d-viewport/i.test(url)) {
      requests3D.push(url)
    }
  })

  await startPrep(page)
  await strips(page).nth(0).getByRole('button').click()
  await inspector(page).getByRole('button', { name: '+ 1/8"' }).click()
  await expect(page.locator('.strip__width').nth(0)).toHaveText('1 5/8"')
  expect(requests3D).toEqual([])

  await view3D(page).click()
  await expect.poll(() => requests3D.length).toBeGreaterThan(0)
  await expect(preview3D(page)).toBeVisible()
  await expect(presetsGroup(page)).toBeVisible()
})

test('3D presets, keyboard orbit/preset shortcuts, and live StripInspector edits sync back to 2D and Undo', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await startPrep(page)
  await view3D(page).click()
  await expect(preview3D(page)).toBeVisible()

  const benchBtn = presetsGroup(page).getByRole('button', { name: '3/4 Bench' })
  const topBtn = presetsGroup(page).getByRole('button', { name: 'Top' })
  const endBtn = presetsGroup(page).getByRole('button', { name: 'End' })
  const sideBtn = presetsGroup(page).getByRole('button', { name: 'Side' })
  const resetBtn = presetsGroup(page).getByRole('button', { name: 'Reset' })

  await expect(benchBtn).toHaveAttribute('aria-pressed', 'true')
  await topBtn.click()
  await expect(topBtn).toHaveAttribute('aria-pressed', 'true')
  await expect(benchBtn).toHaveAttribute('aria-pressed', 'false')

  await endBtn.click()
  await expect(endBtn).toHaveAttribute('aria-pressed', 'true')
  await expect(topBtn).toHaveAttribute('aria-pressed', 'false')

  await sideBtn.click()
  await expect(sideBtn).toHaveAttribute('aria-pressed', 'true')
  await expect(endBtn).toHaveAttribute('aria-pressed', 'false')

  await resetBtn.click()
  await expect(benchBtn).toHaveAttribute('aria-pressed', 'true')

  // Keyboard navigation when the 3D stage is focused
  await preview3D(page).focus()
  await expect(preview3D(page)).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(benchBtn).toHaveAttribute('aria-pressed', 'false')
  await expect(topBtn).toHaveAttribute('aria-pressed', 'false')
  await expect(endBtn).toHaveAttribute('aria-pressed', 'false')
  await expect(sideBtn).toHaveAttribute('aria-pressed', 'false')

  await page.keyboard.press('2')
  await expect(topBtn).toHaveAttribute('aria-pressed', 'true')

  await page.keyboard.press('0')
  await expect(benchBtn).toHaveAttribute('aria-pressed', 'true')

  // Edit species (swatch picker), finished thickness, and grain while in 3D view
  const initialThickness = await inspector(page).getByLabel('Finished thickness').inputValue()
  await inspector(page).getByRole('radiogroup', { name: 'Quick species' }).getByRole('radio', { name: 'American Cherry' }).click()
  const thicknessField = inspector(page).getByLabel('Finished thickness')
  await thicknessField.fill('1 1/4')
  await thicknessField.press('Enter')
  await page.getByRole('button', { name: 'Face grain' }).click()
  await expect(page.getByRole('button', { name: 'Face grain' })).toHaveAttribute('aria-pressed', 'true')

  // Switch back to 2D and verify BoardCanvas and inspector reflect all edits
  await view2D(page).click()
  await expect(strips(page)).toHaveCount(9)
  await expect(page.locator('.strip__name').nth(0)).toHaveText('American Cherry')
  await expect(inspector(page).getByLabel('Finished thickness')).toHaveValue('1 1/4"')
  await expect(page.getByRole('button', { name: 'Face grain' })).toHaveAttribute('aria-pressed', 'true')

  // Undo reverts each edit made while in 3D
  await undoButton(page).click()
  await expect(page.getByRole('button', { name: 'Edge grain' })).toHaveAttribute('aria-pressed', 'true')
  await undoButton(page).click()
  await expect(inspector(page).getByLabel('Finished thickness')).toHaveValue(initialThickness)
  await undoButton(page).click()
  await expect(page.locator('.strip__name').nth(0)).toHaveText('Black Walnut')
})

test('dark theme with reduced motion renders 3D preview without console or page errors', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => {
    errors.push(error.message)
  })

  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1280, height: 800 })
  await startPrep(page)
  await expect(page.locator('html')).toHaveClass(/\bdark\b/)

  await view3D(page).click()
  await expect(preview3D(page)).toBeVisible()
  await expect(presetsGroup(page)).toBeVisible()
  await expect(presetsGroup(page).getByRole('button', { name: '3/4 Bench' })).toHaveAttribute('aria-pressed', 'true')
  expect(errors).toEqual([])
})

test('WebGL-blocked fallback shows warning and static SVG preview, then returns focus to 2D', async ({ page }) => {
  await page.addInitScript(() => {
    const originalGetContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      contextId: string,
      options?: unknown,
    ) {
      if (contextId === 'webgl' || contextId === 'webgl2' || contextId === 'experimental-webgl') {
        return null
      }
      return originalGetContext.call(this, contextId as never, options as never)
    } as typeof HTMLCanvasElement.prototype.getContext
  })

  await startPrep(page)
  await view3D(page).click()

  await expect(page.getByText('3D preview is not available in this browser')).toBeVisible()
  await expect(page.getByRole('img', { name: 'Axonometric drawing of the cutting board strips' })).toBeVisible()

  await page.getByRole('button', { name: 'Return to 2D board' }).click()
  await expect(view2D(page)).toBeFocused()
  await expect(strips(page)).toHaveCount(9)
})

test('3D view fits 320x480 fine pointer with no horizontal overflow and Lumber stock reachable', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 })
  await startPrep(page)
  await view3D(page).click()
  await expect(preview3D(page)).toBeVisible()
  expect(await fitsWidth(page)).toBe(true)

  const lumberStock = page.getByText('Lumber stock', { exact: true })
  await lumberStock.scrollIntoViewIfNeeded()
  await expect(lumberStock).toBeInViewport()
})

test.describe('touch 3D at 320x640', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true })

  test('3D view fits 320x640 touch with 44px targets, no overflow, and Lumber stock reachable', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: PREP }).tap()
    await expect(strips(page)).toHaveCount(9)

    await view3D(page).tap()
    await expect(preview3D(page)).toBeVisible()
    expect(await fitsWidth(page)).toBe(true)
    expect(await targetProblems(page)).toEqual([])

    const lumberStock = page.getByText('Lumber stock', { exact: true })
    await lumberStock.scrollIntoViewIfNeeded()
    await expect(lumberStock).toBeInViewport()
  })
})
