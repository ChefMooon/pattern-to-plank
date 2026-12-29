import { expect, test } from '@playwright/test'

test('main navigation links work and aria-current follows the page', async ({ page }) => {
  await page.goto('/')
  const navigation = page.getByRole('navigation', { name: 'Main navigation' })
  await expect(navigation.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
  await expect(navigation.getByRole('link', { name: 'Designer' })).not.toHaveAttribute('aria-current', 'page')
  // Create a design so /design stays open instead of redirecting back to /.
  await page.getByRole('button', { name: 'Start blank board' }).click()
  await expect(page).toHaveURL('/design')
  await navigation.getByRole('link', { name: 'Home' }).click()
  await expect(page).toHaveURL('/')
  await navigation.getByRole('link', { name: 'Designer' }).click()
  await expect(page).toHaveURL('/design')
  await expect(navigation.getByRole('link', { name: 'Designer' })).toHaveAttribute('aria-current', 'page')
  await expect(navigation.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current', 'page')
  await navigation.getByRole('link', { name: 'Updates' }).click()
  await expect(page).toHaveURL('/updates')
  await expect(navigation.getByRole('link', { name: 'Updates' })).toHaveAttribute('aria-current', 'page')
  await expect(navigation.getByRole('link', { name: 'Designer' })).not.toHaveAttribute('aria-current', 'page')
  await navigation.getByRole('link', { name: 'About' }).click()
  await expect(page).toHaveURL('/about')
  await expect(navigation.getByRole('link', { name: 'About' })).toHaveAttribute('aria-current', 'page')
  await expect(navigation.getByRole('link', { name: 'Designer' })).not.toHaveAttribute('aria-current', 'page')
})

test('the footer stays at the bottom on a short page and the shell fits narrow and wide screens', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/about')
  await page.evaluate(() => document.fonts.ready)
  const footer = page.locator('footer.site-footer')
  await expect(footer).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await expect.poll(async () => {
    const box = await footer.boundingBox()
    return box ? Math.abs(box.y + box.height - 640) <= 1 : false
  }).toBe(true)

  const headerBox = (await page.getByRole('banner').boundingBox())!
  const copyBox = (await page.locator('.page-copy').boundingBox())!
  const footerBox = (await footer.boundingBox())!
  expect(640 - (headerBox.height + copyBox.height + footerBox.height + 32)).toBeGreaterThanOrEqual(40)

  await page.setViewportSize({ width: 1440, height: 900 })
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test.describe('about breathing room on touch at 320x640', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true })

  test('leaves at least 40px of vertical breathing room on /about', async ({ page }) => {
    await page.goto('/about')
    await page.evaluate(() => document.fonts.ready)
    const footer = page.locator('footer.site-footer')
    await expect(footer).toBeVisible()
    await expect.poll(async () => {
      const box = await footer.boundingBox()
      return box ? Math.abs(box.y + box.height - 640) <= 1 : false
    }).toBe(true)
    const headerBox = (await page.getByRole('banner').boundingBox())!
    const copyBox = (await page.locator('.page-copy').boundingBox())!
    const footerBox = (await footer.boundingBox())!
    expect(640 - (headerBox.height + copyBox.height + footerBox.height + 32)).toBeGreaterThanOrEqual(40)
  })
  test('keeps the five nav links and theme button on one row with 44px touch targets at 320px', async ({ page }) => {
    await page.goto('/about')
    await page.evaluate(() => document.fonts.ready)
    const header = page.getByRole('banner')
    const theme = header.getByRole('button', { name: /^Theme:/ })
    expect((await header.boundingBox())!.height).toBeLessThanOrEqual(80)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

    const themeBox = (await theme.boundingBox())!
    let right = 0
    for (const link of await header.getByRole('navigation').getByRole('link').all()) {
      const box = (await link.boundingBox())!
      expect(box.width).toBeGreaterThanOrEqual(44)
      expect(box.height).toBeGreaterThanOrEqual(44)
      expect(Math.abs(box.y + box.height / 2 - (themeBox.y + themeBox.height / 2))).toBeLessThanOrEqual(1)
      expect(box.x).toBeGreaterThanOrEqual(right)
      right = box.x + box.width
    }
    expect(themeBox.x).toBeGreaterThanOrEqual(right)
  })
})

test('the header brand links home from another page and is never marked current', async ({ page }) => {
  await page.goto('/about')
  const brand = page.getByRole('banner').getByRole('link', { name: 'Pattern to Plank' })
  await expect(brand).toBeVisible()
  await brand.click()
  await expect(page).toHaveURL('/')
  await expect(brand).not.toHaveAttribute('aria-current')
})

test('Components is not in navigation and its route is not found', async ({ page }) => {
  await page.goto('/')
  const navigation = page.getByRole('navigation', { name: 'Main navigation' })
  await expect(navigation.getByRole('link')).toHaveText(['Home', 'Designer', 'Recipe', 'Updates', 'About'])
  await page.goto('/components')
  await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible()
})

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the header stays compact from narrow to wide screens in the ${colorScheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme })
    await page.setViewportSize({ width: 320, height: 640 })
    await page.goto('/about')
    const header = page.getByRole('banner')
    const brand = header.getByRole('link', { name: 'Pattern to Plank' })
    const theme = header.getByRole('button', { name: /^Theme:/ })
    await expect(theme).toBeVisible()
    await page.evaluate(() => document.fonts.ready)

    for (const width of [320, 369, 480, 481, 540, 600, 601, 768, 1440]) {
      await test.step(`${width}px`, async () => {
        await page.setViewportSize({ width, height: 640 })
        expect((await header.boundingBox())!.height, `header height at ${width}px`).toBeLessThanOrEqual(80)
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

        const brandBox = (await brand.boundingBox())!
        const themeBox = (await theme.boundingBox())!
        expect(themeBox.width).toBeGreaterThanOrEqual(32)
        expect(themeBox.height).toBeGreaterThanOrEqual(32)

        // The theme button follows the five links on their row, so it is never on a row of its own.
        let right = 0
        for (const link of await header.getByRole('navigation').getByRole('link').all()) {
          const box = (await link.boundingBox())!
          expect(box.height).toBeGreaterThanOrEqual(32)
          expect(Math.abs(box.y + box.height / 2 - (themeBox.y + themeBox.height / 2))).toBeLessThanOrEqual(1)
          expect(box.x).toBeGreaterThanOrEqual(right)
          right = box.x + box.width
          // Narrow screens give the app name its own first row and shrink the button to its icon.
          if (width <= 600) expect(box.y).toBeGreaterThanOrEqual(brandBox.y + brandBox.height)
        }
        expect(themeBox.x).toBeGreaterThanOrEqual(right)
        if (width <= 600) expect(themeBox.width).toBeLessThanOrEqual(40)
      })
    }

    await page.keyboard.press('Tab')
    const skip = page.getByRole('link', { name: 'Skip to main content' })
    await expect(skip).toBeFocused()
    await expect(skip).toHaveCSS('border-top-width', '1px')
    await expect(skip).toHaveCSS('border-top-style', 'solid')
  })
}
