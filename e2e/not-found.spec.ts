import { test, expect } from '@playwright/test'

test('an unknown route shows the not-found page and links home', async ({ page }) => {
  await page.goto('/a-page-that-does-not-exist')
  await expect(page.getByRole('heading', { name: 'Page not found', level: 1 })).toBeVisible()
  await page.getByRole('link', { name: 'Go home' }).click()
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('heading', { name: 'A thoughtful starting point for your next site', level: 1 })).toBeVisible()
})
