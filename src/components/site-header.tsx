import { Link } from '@tanstack/react-router'
import { navItems } from '@/components/nav-items'
import { ThemeToggle } from '@/components/theme-toggle'

export function SiteHeader() {
  return (
    <header>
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
        <ThemeToggle />
      </nav>
    </header>
  )
}
