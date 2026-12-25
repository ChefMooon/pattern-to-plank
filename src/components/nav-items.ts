import { linkOptions } from '@tanstack/react-router'

export const navItems = linkOptions([
  { to: '/', label: 'Designer' },
  { to: '/recipe', label: 'Recipe' },
  { to: '/about', label: 'About' },
  { to: '/components', label: 'Components' },
])
