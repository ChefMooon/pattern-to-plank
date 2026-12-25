import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RouteError, RouteNotFound } from './route-states'

function makeRouter(initialEntry: string) {
  const rootRoute = createRootRoute()
  const indexRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: () => <div>Home</div> })
  const errorRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/error',
    beforeLoad: () => { throw new Error('Expected route failure') },
    component: () => <div>Unreachable</div>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute, errorRoute]),
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
    defaultErrorComponent: RouteError,
    defaultNotFoundComponent: RouteNotFound,
  })

  return router
}

describe('route state screens', () => {
  beforeEach(() => vi.spyOn(window, 'scrollTo').mockImplementation(() => {}))
  afterEach(() => vi.restoreAllMocks())

  it('shows the shared error actions when a route throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const router = makeRouter('/error')

    render(<RouterProvider router={router} />)

    expect(await screen.findByRole('heading', { name: 'Something went wrong' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go home' })).toBeInTheDocument()
  })

  it('shows the shared 404 screen for an unknown path', async () => {
    const router = makeRouter('/missing')

    render(<RouterProvider router={router} />)

    expect(await screen.findByText('404')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
  })
})
