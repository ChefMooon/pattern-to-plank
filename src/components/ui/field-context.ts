import * as React from 'react'

type FieldContextValue = { id: string; describedBy?: string; invalid: boolean }
export const FieldContext = React.createContext<FieldContextValue | null>(null)

export function useFieldProps(id?: string, describedBy?: string, invalid?: React.AriaAttributes['aria-invalid']) {
  const field = React.useContext(FieldContext)
  const merged = [field?.describedBy, describedBy].filter(Boolean).join(' ') || undefined
  return {
    id: field?.id ?? id,
    'aria-describedby': merged,
    'aria-invalid': invalid ?? (field?.invalid || undefined),
  }
}
