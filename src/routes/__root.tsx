import { createRootRoute, HeadContent, Outlet } from '@tanstack/react-router'
import { TanStackRouterDevtools } from '@tanstack/react-router-devtools'
import { SiteFooter } from '@/components/site-footer'
import { SiteHeader } from '@/components/site-header'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { title: 'Pattern to Plank' },
      { name: 'description', content: 'A private, account-free web app for hobby woodworkers to design cutting boards. In early development.' },
    ],
  }),
  component: () => (
    <div className="app-shell">
      <HeadContent />
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="page-content">
        <Outlet />
      </main>
      <SiteFooter />
      <TanStackRouterDevtools />
    </div>
  ),
})
