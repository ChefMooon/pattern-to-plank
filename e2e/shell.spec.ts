import { expect, test } from '@playwright/test'

test('main navigation links work and aria-current follows the page', async ({ page }) => {
  await page.goto('/')
  const navigation = page.getByRole('navigation', { name: 'Main navigation' })
  await expect(navigation.getByRole('link', { name: 'Designer' })).toHaveAttribute('aria-current', 'page')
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
  const footer = page.locator('footer.site-footer')
  await expect(footer).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await expect.poll(async () => {
    const box = await footer.boundingBox()
    return box ? Math.abs(box.y + box.height - 640) <= 1 : false
  }).toBe(true)

  await page.setViewportSize({ width: 1440, height: 900 })
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})
