import * as React from 'react'
import { cn } from '@/lib/cn'
import { useFieldProps } from './field-context'

export function Checkbox({ className, id, 'aria-describedby': describedBy, 'aria-invalid': invalid, ...props }: React.ComponentProps<'input'>) {
  const fieldProps = useFieldProps(id, describedBy, invalid)
  return <input data-slot="checkbox" className={cn('choice-control', className)} {...props} {...fieldProps} type="checkbox" />
}

export function Radio({ className, id, 'aria-describedby': describedBy, 'aria-invalid': invalid, ...props }: React.ComponentProps<'input'>) {
  const fieldProps = useFieldProps(id, describedBy, invalid)
  return <input data-slot="radio" className={cn('choice-control', className)} {...props} {...fieldProps} type="radio" />
}
