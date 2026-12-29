import { linkOptions } from '@tanstack/react-router'

export const navItems = linkOptions([
  { to: '/', label: 'Home' },
  { to: '/design', label: 'Designer' },
  { to: '/recipe', label: 'Recipe' },
  { to: '/updates', label: 'Updates' },
  { to: '/about', label: 'About' },
])
