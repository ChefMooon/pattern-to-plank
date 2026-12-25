import { createRootRoute, HeadContent, Outlet, useRouterState } from '@tanstack/react-router'
import { TanStackRouterDevtools } from '@tanstack/react-router-devtools'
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
  // The designer uses the full width; other pages keep the centered column.
  const isWorkspace = useRouterState({ select: (state) => state.location.pathname === '/' })

  return (
    <div className="app-shell">
      <HeadContent />
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className={isWorkspace ? 'page-content page-content--workspace' : 'page-content'}>
        <BoardStoreProvider>
          <Outlet />
        </BoardStoreProvider>
      </main>
      <SiteFooter />
      <TanStackRouterDevtools />
    </div>
  )
}
