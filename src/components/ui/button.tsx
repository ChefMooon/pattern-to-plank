import * as React from 'react'
import { cn } from '@/lib/cn'
import { buttonClassName, type ButtonSize, type ButtonVariant } from './button-styles'

export function Button({
  className,
  variant = 'default',
  size = 'default',
  type = 'button',
  loading = false,
  fullWidth = false,
  disabled = false,
  ...props
}: React.ComponentProps<'button'> & { variant?: ButtonVariant; size?: ButtonSize; loading?: boolean; fullWidth?: boolean }) {
  return <button {...props} data-slot="button" data-variant={variant} data-size={size} className={buttonClassName({ variant, size, className: cn(fullWidth && 'button--full-width', className) })} type={type} disabled={disabled || loading} aria-busy={loading ? true : props['aria-busy']} />
}
