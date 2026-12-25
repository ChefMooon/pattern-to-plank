import { linkOptions } from '@tanstack/react-router'

export const navItems = linkOptions([
  { to: '/', label: 'Home' },
  { to: '/about', label: 'About' },
  { to: '/components', label: 'Components' },
])
