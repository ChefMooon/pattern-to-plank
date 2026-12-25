import { createRootRoute, HeadContent, Outlet } from '@tanstack/react-router'
import { TanStackRouterDevtools } from '@tanstack/react-router-devtools'
import { SiteFooter } from '@/components/site-footer'
import { SiteHeader } from '@/components/site-header'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { title: 'Web Static Template' },
      { name: 'description', content: 'A fast, accessible starter for static React applications.' },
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
