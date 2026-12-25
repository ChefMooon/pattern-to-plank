import * as React from 'react'

import { cn } from '@/lib/cn'

export function Disclosure({ summary, children, className, ...props }: React.ComponentProps<'details'> & { summary: React.ReactNode }) {
  return <details data-slot="disclosure" className={cn('disclosure', className)} {...props}><summary>{summary}</summary><div className="disclosure__content">{children}</div></details>
}
