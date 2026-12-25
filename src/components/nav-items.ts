import { linkOptions } from '@tanstack/react-router'

export const navItems = linkOptions([
  { to: '/', label: 'Designer' },
  { to: '/recipe', label: 'Recipe' },
  { to: '/updates', label: 'Updates' },
  { to: '/about', label: 'About' },
  { to: '/components', label: 'Components' },
])
