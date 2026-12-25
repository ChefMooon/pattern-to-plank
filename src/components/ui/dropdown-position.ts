import { useLayoutEffect, type RefObject } from 'react'

export function useDropdownPosition(open: boolean, triggerRef: RefObject<HTMLButtonElement | null>, menuRef: RefObject<HTMLDivElement | null>, align: 'start' | 'end') {
  useLayoutEffect(() => {
    const trigger = triggerRef.current
    const menu = menuRef.current
    if (!open || !trigger || !menu) return

    const update = () => {
      const viewport = window.visualViewport
      const left = (viewport?.offsetLeft ?? 0) + 8
      const top = (viewport?.offsetTop ?? 0) + 8
      const right = left + (viewport?.width ?? window.innerWidth) - 16
      const bottom = top + (viewport?.height ?? window.innerHeight) - 16
      const anchor = trigger.getBoundingClientRect()
      menu.style.maxWidth = `${Math.max(0, right - left)}px`
      const below = Math.max(0, bottom - Math.max(anchor.bottom, top) - 4)
      const above = Math.max(0, Math.min(anchor.top, bottom) - top - 4)
      const border = menu.offsetHeight - menu.clientHeight
      const height = menu.scrollHeight + border
      const placeAbove = height > below && above > below
      menu.style.maxHeight = `${placeAbove ? above : below}px`
      const bounds = menu.getBoundingClientRect()
      const x = align === 'end' ? anchor.right - bounds.width : anchor.left
      const y = placeAbove ? anchor.top - bounds.height - 4 : anchor.bottom + 4
      menu.style.left = `${Math.max(left, Math.min(x, right - bounds.width))}px`
      menu.style.top = `${Math.max(top, Math.min(y, bottom - bounds.height))}px`
    }

    update()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    observer?.observe(trigger)
    observer?.observe(menu)
    window.addEventListener('resize', update)
    document.addEventListener('scroll', update, true)
    window.visualViewport?.addEventListener('resize', update)
    window.visualViewport?.addEventListener('scroll', update)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', update)
      document.removeEventListener('scroll', update, true)
      window.visualViewport?.removeEventListener('resize', update)
      window.visualViewport?.removeEventListener('scroll', update)
    }
  }, [open, triggerRef, menuRef, align])
}
