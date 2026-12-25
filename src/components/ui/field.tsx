import * as React from 'react'
import { cn } from '@/lib/cn'
import { FieldContext } from './field-context'

export type FieldProps = {
  label: React.ReactNode
  children: React.ReactNode
  helpText?: React.ReactNode
  error?: React.ReactNode
  required?: boolean
  id?: string
  className?: string
}

export function Field({ label, children, helpText, error, required = false, id, className }: FieldProps) {
  const generatedId = React.useId()
  const controlId = id ?? `field-${generatedId}`
  const helpId = helpText ? `${controlId}-help` : undefined
  const errorId = error ? `${controlId}-error` : undefined
  const describedBy = [helpId, errorId].filter(Boolean).join(' ') || undefined
  return (
    <div className={cn('field', className)}>
      <FieldContext.Provider value={{ id: controlId, describedBy, invalid: Boolean(error) }}>
        <label className="field__label" htmlFor={controlId}>
          {label}{required && <span className="field__required"> (required)</span>}
        </label>
        {children}
        {helpText && <div className="field__help" id={helpId}>{helpText}</div>}
        {error && <div className="field__error" id={errorId}>{error}</div>}
      </FieldContext.Provider>
    </div>
  )
}

export function FieldGroup({ legend, children, className, ...props }: React.ComponentProps<'fieldset'> & { legend: React.ReactNode }) {
  return <fieldset className={cn('field-group', className)} {...props}><legend>{legend}</legend>{children}</fieldset>
}
