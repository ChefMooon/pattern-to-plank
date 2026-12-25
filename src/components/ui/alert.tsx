import * as React from 'react'

import { cn } from '@/lib/cn'

export type AlertVariant = 'info' | 'success' | 'warning' | 'error'
export function Alert({ variant = 'info', className, ...props }: React.ComponentProps<'div'> & { variant?: AlertVariant }) {
  return <div data-slot="alert" data-variant={variant} className={cn('alert', `alert--${variant}`, className)} {...props} />
}
