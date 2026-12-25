import * as React from 'react'

import { cn } from '@/lib/cn'

export type BadgeVariant = 'neutral' | 'info' | 'success' | 'warning' | 'error'

export function Badge({
  variant = 'neutral',
  className,
  ...props
}: React.ComponentProps<'span'> & { variant?: BadgeVariant }) {
  return <span {...props} data-slot="badge" data-variant={variant} className={cn('badge', `badge--${variant}`, className)} />
}
