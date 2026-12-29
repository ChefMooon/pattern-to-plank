import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { CaretDownIcon } from '@phosphor-icons/react'
import { Button } from './button'
import { useDropdownPosition } from './dropdown-position'

type ItemBase = { id: string; label: string; icon?: ReactNode; disabled?: boolean }
export type DropdownMenuItem = ItemBase & (
  | { onSelect: () => void; href?: never; target?: never; rel?: never; download?: never }
  | { href: string; onSelect?: never; target?: ComponentProps<'a'>['target']; rel?: string; download?: string | boolean }
)

export interface DropdownMenuProps {
  label: string
  items: readonly DropdownMenuItem[]
  align?: 'start' | 'end'
  disabled?: boolean
  variant?: ComponentProps<typeof Button>['variant']
  icon?: ReactNode
  className?: string
}

export function DropdownMenu({ label, items, align = 'start', disabled = false, variant = 'outline', icon, className }: DropdownMenuProps) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const initialFocus = useRef<'first' | 'last'>('first')
  const search = useRef({ text: '', time: 0 })
  const id = useId()
  const available = () => Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? [])
  const close = (restoreFocus = false) => {
    if (restoreFocus) triggerRef.current?.focus()
    setOpen(false)
  }

  useLayoutEffect(() => {
    const menu = menuRef.current
    if (!open || !menu) return
    menu.showPopover()
    search.current = { text: '', time: 0 }
    return () => menu.hidePopover()
  }, [open])

  useDropdownPosition(open, triggerRef, menuRef, align)

  useLayoutEffect(() => {
    const menu = menuRef.current
    if (!open || !menu) return
    const controls = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])'))
    const target = (initialFocus.current === 'last' ? controls.at(-1) : controls[0]) ?? menu
    target.focus({ preventScroll: true })
    if (target === menu) return
    // Positioning has constrained the menu; reveal its focused item without scrolling the page.
    const itemBounds = target.getBoundingClientRect()
    const top = menu.getBoundingClientRect().top + menu.clientTop
    const bottom = top + menu.clientHeight
    if (itemBounds.height > menu.clientHeight || itemBounds.top < top) menu.scrollTop += itemBounds.top - top
    else if (itemBounds.bottom > bottom) menu.scrollTop += itemBounds.bottom - bottom
  }, [open])

  useEffect(() => {
    if (!open) return
    const dismissOutside = (event: Event) => {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target) && !triggerRef.current?.contains(event.target)) {
        if (event.type === 'pointerdown' && menuRef.current?.contains(document.activeElement)) triggerRef.current?.focus({ preventScroll: true })
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('focusin', dismissOutside)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('focusin', dismissOutside)
    }
  }, [open])

  return (
    <>
      <Button ref={triggerRef} id={`${id}-trigger`} variant={variant} className={className} disabled={disabled}
        aria-haspopup="menu" aria-expanded={open} aria-controls={id}
        onClick={() => { initialFocus.current = 'first'; setOpen(!open) }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            initialFocus.current = event.key === 'ArrowUp' ? 'last' : 'first'
            setOpen(true)
          }
        }}>
        {icon && <span aria-hidden="true" className="dropdown-menu__icon">{icon}</span>}
        <span className="dropdown-menu__label">{label}</span>
        <CaretDownIcon size={16} aria-hidden="true" className="dropdown-menu__caret" />
      </Button>
      <div ref={menuRef} id={id} popover="manual" hidden={!open} role="menu" aria-labelledby={`${id}-trigger`}
        className="dropdown-menu" tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); return }
          // Start native tab navigation from the trigger, outside the menu's item list.
          if (event.key === 'Tab') { close(true); return }
          const controls = available()
          const current = controls.indexOf(document.activeElement as HTMLElement)
          let next: HTMLElement | undefined
          if (event.key === 'ArrowDown') next = controls[(current + 1) % controls.length]
          else if (event.key === 'ArrowUp') next = controls[(current - 1 + controls.length) % controls.length]
          else if (event.key === 'Home') next = controls[0]
          else if (event.key === 'End') next = controls.at(-1)
          else if (event.key === ' ' && event.target instanceof HTMLAnchorElement) {
            event.preventDefault(); event.target.click(); return
          } else if (event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey) {
            const now = event.timeStamp
            search.current.text = now - search.current.time > 500 ? event.key : search.current.text + event.key
            search.current.time = now
            const query = search.current.text.toLocaleLowerCase()
            const prefix = new Set(query).size === 1 ? query[0] : query
            next = [...controls.slice(current + 1), ...controls.slice(0, current + 1)]
              .find((control) => control.textContent?.trim().toLocaleLowerCase().startsWith(prefix))
          } else return
          event.preventDefault()
          next?.focus()
        }}>
        {items.map((item) => {
          const content = <>{item.icon && <span aria-hidden="true" className="dropdown-menu__icon">{item.icon}</span>}<span>{item.label}</span></>
          const props = { role: 'menuitem', tabIndex: -1, className: 'dropdown-menu__item', 'aria-disabled': item.disabled || undefined } as const
          return item.href !== undefined
            ? <a key={item.id} {...props} href={item.disabled ? undefined : item.href} target={item.target} rel={item.rel} download={item.download}
                onClick={(event) => { if (item.disabled) event.preventDefault(); else close(true) }}
                onAuxClick={(event) => { if (item.disabled) event.preventDefault(); else if (event.button === 1) close(true) }}>{content}</a>
            : <button key={item.id} {...props} type="button" disabled={item.disabled}
                onClick={() => { close(true); item.onSelect() }}>{content}</button>
        })}
      </div>
    </>
  )
}
