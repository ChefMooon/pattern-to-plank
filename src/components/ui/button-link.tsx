import * as React from 'react'
import { createLink, type LinkComponent } from '@tanstack/react-router'
import { cn } from '@/lib/cn'
import { buttonClassName, type ButtonSize, type ButtonVariant } from './button-styles'

function ButtonAnchor({
  className,
  variant = 'default',
  size = 'default',
  fullWidth = false,
  ...props
}: React.ComponentProps<'a'> & { variant?: ButtonVariant; size?: ButtonSize; fullWidth?: boolean }) {
  return <a {...props} data-slot="button-link" className={buttonClassName({ variant, size, className: cn(fullWidth && 'button--full-width', className) })} />
}

const CreatedLink = createLink(ButtonAnchor)

export const ButtonLink: LinkComponent<typeof ButtonAnchor> = (props) => <CreatedLink {...props} />
