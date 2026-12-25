import { test, expect } from '@playwright/test'

for (const colorScheme of ['light', 'dark'] as const) {
  for (const width of [320, 1440]) {
    test(`dropdown keyboard and viewport at ${width}px in ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
      await page.setViewportSize({ width, height: 480 })
      await page.goto('/components')
      const trigger = page.getByRole('button', { name: 'Example actions' })
      await trigger.scrollIntoViewIfNeeded()
      await trigger.focus()
      await page.keyboard.press('ArrowUp')
      const menu = page.getByRole('menu', { name: 'Example actions' })
      await expect(menu).toBeVisible()
      await expect(menu.getByRole('menuitem', { name: 'View form controls' })).toBeFocused()
      await page.keyboard.press('Home')
      await expect(menu.getByRole('menuitem', { name: 'Duplicate example' })).toBeFocused()
      await page.keyboard.press('ArrowDown')
      await expect(menu.getByRole('menuitem', { name: 'About this app' })).toBeFocused()
      const box = await menu.boundingBox()
      expect(box!.x).toBeGreaterThanOrEqual(8)
      expect(box!.x + box!.width).toBeLessThanOrEqual(width - 8)
      expect(box!.y).toBeGreaterThanOrEqual(8)
      expect(box!.y + box!.height).toBeLessThanOrEqual(472)
      await page.screenshot({ path: test.info().outputPath(`dropdown-${colorScheme}-${width}.png`) })
      await page.keyboard.press('Escape')
      await expect(trigger).toBeFocused()
      await expect(menu).not.toBeVisible()
      await page.keyboard.press('Space')
      await page.keyboard.press('Enter')
      await expect(page.locator('#dropdowns').getByRole('status')).toHaveText('1 example copy created.')
      await expect(trigger).toBeFocused()
      await expect(page.getByRole('button', { name: 'Unavailable menu' })).toBeDisabled()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    })
  }
}

test('Tab exits in page order, outside clicks dismiss, and links navigate', async ({ page }) => {
  await page.goto('/components')
  const trigger = page.getByRole('button', { name: 'Example actions' })
  const menu = page.getByRole('menu', { name: 'Example actions' })
  await trigger.click()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Open example modal' })).toBeFocused()
  await expect(menu).not.toBeVisible()
  await trigger.click()
  await page.keyboard.press('Shift+Tab')
  await expect(page.getByRole('button', { name: 'Full-width button' })).toBeFocused()
  await trigger.click()
  await page.locator('#dropdowns-title').click()
  await expect(menu).not.toBeVisible()
  await trigger.click()
  const popupPromise = page.context().waitForEvent('page')
  await menu.getByRole('menuitem', { name: 'About this app' }).click({ modifiers: ['ControlOrMeta'] })
  const popup = await popupPromise
  await expect(popup).toHaveURL(/\/about$/)
  await popup.close()
  await expect(page).toHaveURL(/\/components$/)
  await expect(menu).not.toBeVisible()
  await trigger.click()
  await menu.getByRole('menuitem', { name: 'About this app' }).click()
  await expect(page).toHaveURL(/\/about$/)
})

test('popover escapes clipping, flips above, and adjusts on viewport resize', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 480 })
  await page.goto('/components')
  const trigger = page.getByRole('button', { name: 'Example actions' })
  await page.locator('#dropdowns').evaluate((section) => {
    Object.assign(section.style, { position: 'fixed', right: '0', bottom: '0', width: '200px', height: '44px', overflow: 'hidden', display: 'block' })
    const heading = section.querySelector<HTMLElement>('.showcase__section-heading')!
    heading.style.display = 'none'
  })
  await trigger.click()
  const menu = page.getByRole('menu', { name: 'Example actions' })
  const anchor = await trigger.boundingBox()
  const box = await menu.boundingBox()
  expect(box!.y + box!.height).toBeLessThanOrEqual(anchor!.y)
  expect(box!.x + box!.width).toBeLessThanOrEqual(632)
  expect(await menu.evaluate((element) => element.matches(':popover-open'))).toBe(true)
  await page.setViewportSize({ width: 320, height: 240 })
  await expect.poll(async () => {
    const resized = await menu.boundingBox()
    return resized!.x >= 8 && resized!.x + resized!.width <= 312 && resized!.y >= 8 && resized!.y + resized!.height <= 232
  }).toBe(true)
  await menu.getByRole('menuitem', { name: 'Duplicate example' }).click()
  await expect(menu).not.toBeVisible()
})

test('long menu content scrolls within a short viewport and follows page scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 360 })
  await page.goto('/components')
  const trigger = page.getByRole('button', { name: 'Example actions' })
  await trigger.click()
  const menu = page.getByRole('menu', { name: 'Example actions' })
  await menu.getByRole('menuitem').first().evaluate((item) => { item.textContent = 'A long example action label that wraps across several lines '.repeat(6) })
  await expect.poll(() => menu.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true)
  await page.evaluate(() => window.scrollBy(0, 120))
  await expect.poll(async () => {
    const box = await menu.boundingBox()
    return box!.y >= 8 && box!.y + box!.height <= 352
  }).toBe(true)
  await page.keyboard.press('End')
  await expect(menu.getByRole('menuitem', { name: 'View form controls' })).toBeFocused()
  await page.keyboard.press('Space')
  await expect(page).toHaveURL(/#form-controls$/)
  await expect(menu).not.toBeVisible()
})

test('outside pointer dismissal preserves scroll and activates the clicked control', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 768, height: 480 })
  await page.goto('/components')
  const trigger = page.getByRole('button', { name: 'Example actions' })
  await trigger.click()
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
  expect((await trigger.boundingBox())!.y).toBeGreaterThan(480)
  const theme = page.getByRole('button', { name: 'Theme: System. Switch to Light.' })
  const target = await theme.boundingBox()
  await page.mouse.click(target!.x + target!.width / 2, target!.y + target!.height / 2)
  await expect(page.getByRole('menu')).not.toBeVisible()
  await expect(page.getByRole('button', { name: 'Theme: Light. Switch to Dark.' })).toBeFocused()
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
})

test('dark menu hover is visibly distinct from its surface', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
  await page.goto('/components')
  await page.getByRole('button', { name: 'Example actions' }).click()
  const menu = page.getByRole('menu')
  const item = menu.getByRole('menuitem', { name: 'About this app' })
  // The web font rewraps the text above, which moves the menu away from the pointer.
  await page.evaluate(() => document.fonts.ready.then(() => {}))
  await item.hover()
  const surface = await menu.evaluate((element) => getComputedStyle(element).backgroundColor)
  // Reduced motion leaves a 0.01ms transition, so the color is still the old one until the next frame.
  await expect(item).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(item).not.toHaveCSS('background-color', surface)
  await page.screenshot({ path: test.info().outputPath('dropdown-dark-hover.png') })
})

test('opening a scrollable menu reveals the initial focused item without moving the page', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 320, height: 360 })
  await page.goto('/components')
  const trigger = page.getByRole('button', { name: 'Example actions' })
  const menu = page.getByRole('menu')
  await trigger.click()
  await menu.getByRole('menuitem', { name: 'Archive (unavailable)' }).evaluate((item) => { item.style.minHeight = '600px' })
  await expect.poll(() => menu.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true)
  await page.keyboard.press('Escape')
  const pageScroll = await page.evaluate(() => window.scrollY)

  await page.keyboard.press('ArrowUp')
  const last = menu.getByRole('menuitem', { name: 'View form controls' })
  await expect(last).toBeFocused()
  await expect.poll(() => last.evaluate((item) => {
    const bounds = item.getBoundingClientRect()
    const container = item.parentElement!.getBoundingClientRect()
    return bounds.top >= container.top && bounds.bottom <= container.bottom
  })).toBe(true)
  expect(await page.evaluate(() => window.scrollY)).toBe(pageScroll)

  await page.keyboard.press('End')
  expect(await menu.evaluate((element) => element.scrollTop)).toBeGreaterThan(0)
  await page.keyboard.press('Escape')
  await page.keyboard.press('ArrowDown')
  const first = menu.getByRole('menuitem', { name: 'Duplicate example' })
  await expect(first).toBeFocused()
  await expect.poll(() => first.evaluate((item) => {
    const bounds = item.getBoundingClientRect()
    const container = item.parentElement!.getBoundingClientRect()
    return bounds.top >= container.top && bounds.bottom <= container.bottom
  })).toBe(true)
  expect(await page.evaluate(() => window.scrollY)).toBe(pageScroll)
})
