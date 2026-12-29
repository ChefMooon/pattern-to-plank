import { createRootRoute, HeadContent, Outlet, useRouterState } from '@tanstack/react-router'
import { TanStackRouterDevtools } from '@tanstack/react-router-devtools'
import { useEffect, useRef } from 'react'
import { SiteFooter } from '@/components/site-footer'
import { SiteHeader } from '@/components/site-header'
import { BoardStoreProvider } from '@/features/cutting-board/board-store'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { title: 'Pattern to Plank' },
      { name: 'description', content: 'A private, account-free web app for hobby woodworkers to design cutting boards. In early development.' },
    ],
  }),
  component: RootLayout,
})

// eslint-disable-next-line react-refresh/only-export-components
function RootLayout() {
  // Only the designer workspace uses the full width; other pages keep the centered column.
  const pathname = useRouterState({ select: (state) => state.resolvedLocation?.pathname ?? state.location.pathname })
  const isWorkspace = useRouterState({ select: (state) => state.location.pathname === '/design' })

  // A link inside a page goes away with it. Focus then moves to the new page instead of being lost.
  const mainRef = useRef<HTMLElement>(null)
  const lastPathname = useRef(pathname)
  useEffect(() => {
    if (lastPathname.current === pathname) return
    lastPathname.current = pathname
    if (document.activeElement === document.body) mainRef.current?.focus({ preventScroll: true })
  }, [pathname])

  return (
    <div className="app-shell">
      <HeadContent />
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <SiteHeader />
      <main ref={mainRef} id="main-content" tabIndex={-1} className={isWorkspace ? 'page-content page-content--workspace' : 'page-content'}>
        <BoardStoreProvider>
          <Outlet />
        </BoardStoreProvider>
      </main>
      <SiteFooter />
      <TanStackRouterDevtools />
    </div>
  )
}
