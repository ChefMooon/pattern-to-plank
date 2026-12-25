import { Link, useLinkProps } from '@tanstack/react-router'
import { navItems } from '@/components/nav-items'
import { ThemeToggle } from '@/components/theme-toggle'

export function SiteHeader() {
  // Not a `Link`: it always marks itself current on `/`, and only the navigation says that.
  const brandProps = useLinkProps({ to: '/', className: 'site-brand' })

  return (
    <header className="site-header">
      <a {...brandProps} aria-current={undefined}>Pattern to Plank</a>
      <nav aria-label="Main navigation" className="site-nav">
        <div className="nav-links">
          {navItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="nav-link"
              activeProps={{ 'aria-current': 'page' }}
            >
              {item.label}
            </Link>
          ))}
        </div>
      </nav>
      <ThemeToggle />
    </header>
  )
}
