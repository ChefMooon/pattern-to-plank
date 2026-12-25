import { useEffect, useId, useRef, type ReactNode } from 'react'
import { XIcon } from '@phosphor-icons/react'
import { Button } from './button'

export interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  children?: ReactNode
  header?: ReactNode
  footer?: ReactNode
  closeOnEscape?: boolean
  closeOnBackdropClick?: boolean
  showCloseButton?: boolean
  closeButtonLabel?: string
  initialFocusSelector?: string
}

const activeDialogs = new Set<HTMLDialogElement>()
let originalOverflow = ''

export function Modal({ open, onClose, title, subtitle, children, header, footer,
  closeOnEscape = true, closeOnBackdropClick = true, showCloseButton = true,
  closeButtonLabel = 'Close dialog', initialFocusSelector }: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const id = useId()

  useEffect(() => {
    const dialog = dialogRef.current
    if (!open || !dialog) return
    const previousFocus = document.activeElement
    dialog.showModal()
    if (activeDialogs.size === 0) {
      originalOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'
    }
    activeDialogs.add(dialog)
    const target = initialFocusSelector ? dialog.querySelector<HTMLElement>(initialFocusSelector) : null
    ;(target ?? dialog).focus()

    return () => {
      dialog.close()
      activeDialogs.delete(dialog)
      if (activeDialogs.size === 0) document.body.style.overflow = originalOverflow
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus()
    }
  }, [open, initialFocusSelector])

  return (
    <dialog ref={dialogRef} className="modal" tabIndex={-1}
      aria-labelledby={`${id}-title`} aria-describedby={subtitle ? `${id}-description` : undefined}
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return
        const dialog = event.currentTarget
        const controls = Array.from(dialog.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, details > summary:first-of-type, [tabindex]'))
          .filter((element) => (element.matches('details > summary:first-of-type') ? element.getAttribute('tabindex') !== '-1' : element.tabIndex >= 0)
            // Edge still reports layout boxes inside a closed <details>, so match its contents here.
            && !element.matches(':disabled, [inert], [inert] *, details:not([open]) > :not(summary:first-of-type), details:not([open]) > :not(summary:first-of-type) *') && element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden')
        const first = controls[0]
        const last = controls[controls.length - 1]
        if (!first) { event.preventDefault(); dialog.focus(); return }
        if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
          event.preventDefault(); last.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault(); first.focus()
        }
      }}
      onCancel={(event) => { event.preventDefault(); if (closeOnEscape) onClose() }}
      onClick={(event) => {
        const bounds = event.currentTarget.getBoundingClientRect()
        const outside = event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom
        if (event.target === event.currentTarget && outside && closeOnBackdropClick) onClose()
      }}>
      <header className="modal__header">
        <div className="modal__heading"><h2 id={`${id}-title`}>{title}</h2>{subtitle && <p id={`${id}-description`}>{subtitle}</p>}</div>
        {header}
        {showCloseButton && <Button variant="ghost" size="icon" aria-label={closeButtonLabel} title={closeButtonLabel} onClick={onClose}><XIcon size={20} aria-hidden="true" /></Button>}
      </header>
      <div className="modal__content">{children}</div>
      {footer && <footer className="modal__footer">{footer}</footer>}
    </dialog>
  )
}
