import * as React from 'react'
import { cn } from '@/lib/cn'
import { useFieldProps } from './field-context'

export function Input({ className, id, 'aria-describedby': describedBy, 'aria-invalid': invalid, ...props }: React.ComponentProps<'input'>) {
  const fieldProps = useFieldProps(id, describedBy, invalid)
  return <input data-slot="input" className={cn('form-control', className)} {...props} {...fieldProps} />
}

export function Textarea({ className, id, 'aria-describedby': describedBy, 'aria-invalid': invalid, ...props }: React.ComponentProps<'textarea'>) {
  const fieldProps = useFieldProps(id, describedBy, invalid)
  return <textarea data-slot="textarea" className={cn('form-control', 'form-control--textarea', className)} {...props} {...fieldProps} />
}

export function Select({ className, id, 'aria-describedby': describedBy, 'aria-invalid': invalid, children, ...props }: React.ComponentProps<'select'>) {
  const fieldProps = useFieldProps(id, describedBy, invalid)
  return <select data-slot="select" className={cn('form-control', className)} {...props} {...fieldProps}>{children}</select>
}
