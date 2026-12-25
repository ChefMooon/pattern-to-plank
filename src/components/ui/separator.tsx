import * as React from 'react'

import { cn } from '@/lib/cn'

export type SeparatorOrientation = 'horizontal' | 'vertical'

export function Separator({
  orientation = 'horizontal',
  className,
  ...props
}: React.ComponentProps<'hr'> & { orientation?: SeparatorOrientation }) {
  return (
    <hr
      data-slot="separator"
      aria-orientation={orientation === 'vertical' ? 'vertical' : undefined}
      className={cn('separator', `separator--${orientation}`, className)}
      {...props}
    />
  )
}
