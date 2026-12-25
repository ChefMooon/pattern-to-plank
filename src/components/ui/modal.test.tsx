import { StrictMode } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { Modal } from './modal'

it('labels the dialog, focuses the requested control, and restores focus and scroll on close', () => {
  const trigger = document.createElement('button')
  document.body.append(trigger)
  trigger.focus()
  document.body.style.overflow = 'auto'
  const onClose = vi.fn()
  const { rerender, unmount } = render(<StrictMode><Modal open onClose={onClose} title="Edit profile" subtitle="Update details" initialFocusSelector="#name"><input id="name" aria-label="Name" /></Modal></StrictMode>)
  const dialog = screen.getByRole('dialog', { name: 'Edit profile' })
  expect(dialog).toHaveAccessibleDescription('Update details')
  expect(screen.getByRole('textbox')).toHaveFocus()
  expect(document.body.style.overflow).toBe('hidden')
  fireEvent(dialog, new Event('cancel', { cancelable: true }))
  expect(onClose).toHaveBeenCalledOnce()
  rerender(<StrictMode><Modal open={false} onClose={onClose} title="Edit profile" /></StrictMode>)
  expect(trigger).toHaveFocus()
  expect(document.body.style.overflow).toBe('auto')
  unmount()
  trigger.remove()
  document.body.style.overflow = ''
})

it('honors dismissal options and does not dismiss on dialog padding', () => {
  const onClose = vi.fn()
  render(<Modal open onClose={onClose} title="Confirm" closeOnEscape={false} closeOnBackdropClick={false} />)
  const dialog = screen.getByRole('dialog')
  fireEvent(dialog, new Event('cancel', { cancelable: true }))
  fireEvent.click(dialog)
  expect(onClose).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }))
  expect(onClose).toHaveBeenCalledOnce()
})
