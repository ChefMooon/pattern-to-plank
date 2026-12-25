import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ButtonLink } from './button-link'

function makeRouter() {
  const rootRoute = createRootRoute()
  const homeRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => <div><h1>Home</h1><ButtonLink to="/about" variant="outline" className="custom-link">About</ButtonLink></div>,
  })
  const aboutRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/about',
    component: () => <div><h1>About</h1><ButtonLink to="/">Home</ButtonLink></div>,
  })
  return createRouter({
    routeTree: rootRoute.addChildren([homeRoute, aboutRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
}

describe('ButtonLink', () => {
  beforeEach(() => vi.spyOn(window, 'scrollTo').mockImplementation(() => {}))
  afterEach(() => vi.restoreAllMocks())

  it('renders a styled router anchor and navigates on click', async () => {
    const user = userEvent.setup()
    const router = makeRouter()
    render(<RouterProvider router={router} />)

    const link = await screen.findByRole('link', { name: 'About' })
    expect(link).toHaveAttribute('href', '/about')
    expect(link).toHaveClass('button', 'button--outline', 'custom-link')

    await user.click(link)

    expect(await screen.findByRole('heading', { name: 'About' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/')
  })
})
