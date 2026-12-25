import * as React from 'react'
import { CircleNotchIcon } from '@phosphor-icons/react'

import { cn } from '@/lib/cn'

export function Spinner({
  label = 'Loading',
  className,
  ...props
}: React.ComponentProps<'span'> & { label?: string }) {
  return (
    <span data-slot="spinner" role="status" className={cn('spinner', className)} {...props}>
      <CircleNotchIcon size={20} weight="bold" aria-hidden="true" className="spinner__icon" />
      <span className="visually-hidden">{label}</span>
    </span>
  )
}
