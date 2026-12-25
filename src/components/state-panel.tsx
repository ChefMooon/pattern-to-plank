import { useId, type ReactNode } from 'react'

type StatePanelProps = {
  eyebrow?: string
  title: string
  description: string
  children?: ReactNode
}

export function StatePanel({ eyebrow, title, description, children }: StatePanelProps) {
  const titleId = useId()

  return (
    <section aria-labelledby={titleId} className="state-panel">
      {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
      <h1 id={titleId}>{title}</h1>
      <p className="text-muted">{description}</p>
      {children}
    </section>
  )
}
