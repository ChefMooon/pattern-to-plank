import { expect, test, type Page } from '@playwright/test'

// These run against the real repository content, so they must not depend on how
// many posts or releases it holds.

const fitsWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

/** Header controls that leave the viewport or cover each other. */
const headerProblems = (page: Page) =>
  page.getByRole('navigation', { name: 'Main navigation' }).evaluate((nav) => {
    const boxes = [...nav.querySelectorAll('a, button')].map((element) => ({
      name: element.textContent ?? '',
      box: element.getBoundingClientRect(),
    }))

    return boxes.flatMap(({ name, box }, index) => [
      ...(box.width > 0 && box.left >= 0 && box.right <= window.innerWidth ? [] : [`${name} is clipped`]),
      ...boxes
        .slice(index + 1)
        .filter(({ box: other }) =>
          box.left < other.right && other.left < box.right && box.top < other.bottom && other.top < box.bottom)
        .map((other) => `${name} overlaps ${other.name}`),
    ])
  })

test('the Updates link opens the page with its changelog and posts', async ({ page }) => {
  await page.goto('/')
  const navigation = page.getByRole('navigation', { name: 'Main navigation' })
  await navigation.getByRole('link', { name: 'Updates' }).click()

  await expect(page).toHaveURL('/updates')
  await expect(navigation.getByRole('link', { name: 'Updates' })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('heading', { name: 'Updates', level: 1 })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Changelog' }).getByRole('article').first()).toBeVisible()

  const posts = page.getByRole('region', { name: 'Posts' })
  await expect(posts.getByRole('link').first().or(posts.getByText('No posts yet.'))).toBeVisible()
})

test('an unknown post address shows the not-found page', async ({ page }) => {
  await page.goto('/updates/does-not-exist')
  await expect(page.getByRole('heading', { name: 'Page not found', level: 1 })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Go home' })).toBeVisible()
})

test('the keyboard reaches the header controls and switches the theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/updates')
  await expect(page.getByRole('heading', { name: 'Updates', level: 1 })).toBeVisible()
  const navigation = page.getByRole('navigation', { name: 'Main navigation' })
  const themeToggle = page.getByRole('banner').getByRole('button', { name: /^Theme:/ })

  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('banner').getByRole('link', { name: 'Pattern to Plank' })).toBeFocused()
  for (const name of ['Home', 'Designer', 'Recipe', 'Updates', 'About']) {
    await page.keyboard.press('Tab')
    await expect(navigation.getByRole('link', { name })).toBeFocused()
  }
  await page.keyboard.press('Tab')
  await expect(themeToggle).toBeFocused()

  const root = page.locator('html')
  await page.keyboard.press('Enter')
  await expect(themeToggle).toHaveAccessibleName('Theme: Light. Switch to Dark.')
  await expect(root).not.toHaveClass(/\bdark\b/)
  await page.keyboard.press('Enter')
  await expect(themeToggle).toHaveAccessibleName('Theme: Dark. Switch to System.')
  await expect(root).toHaveClass(/\bdark\b/)
})

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the Updates page fits narrow and wide screens in the ${colorScheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme })
    await page.setViewportSize({ width: 320, height: 640 })
    await page.goto('/updates')
    await expect(page.getByRole('heading', { name: 'Updates', level: 1 })).toBeVisible()
    await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains('dark')))
      .toBe(colorScheme === 'dark')

    for (const viewport of [{ width: 320, height: 640 }, { width: 1440, height: 900 }]) {
      await page.setViewportSize(viewport)
      await expect.poll(() => fitsWidth(page)).toBe(true)
      await expect.poll(() => headerProblems(page)).toEqual([])
    }
  })
}
