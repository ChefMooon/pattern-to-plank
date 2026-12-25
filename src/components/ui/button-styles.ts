import { cn } from '@/lib/cn'

export type ButtonVariant = 'default' | 'outline' | 'secondary' | 'ghost' | 'destructive' | 'link'
export type ButtonSize = 'default' | 'xs' | 'sm' | 'lg' | 'icon' | 'icon-xs' | 'icon-sm' | 'icon-lg'

export function buttonClassName(options: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}) {
  const { variant = 'default', size = 'default', className } = options
  const variantClass = variant === 'default' ? '' : `button--${variant}`
  const sizeClass = size === 'default' ? '' : `button--${size}`
  return cn('button', variantClass, sizeClass, className)
}
