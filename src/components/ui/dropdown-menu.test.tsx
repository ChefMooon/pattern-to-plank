import { StrictMode } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { DropdownMenu, type DropdownMenuItem } from './dropdown-menu'

// jsdom has no popover top layer; browser tests cover native visibility and layout.
beforeAll(() => {
  HTMLElement.prototype.showPopover = vi.fn()
  HTMLElement.prototype.hidePopover = vi.fn()
})
afterAll(() => {
  Reflect.deleteProperty(HTMLElement.prototype, 'showPopover')
  Reflect.deleteProperty(HTMLElement.prototype, 'hidePopover')
})

const items: DropdownMenuItem[] = [
  { id: 'copy', label: 'Copy document', onSelect: vi.fn() },
  { id: 'archive', label: 'Archive document', disabled: true, onSelect: vi.fn() },
  { id: 'about', label: 'About', href: '#about' },
  { id: 'contact', label: 'Contact', href: '#contact' },
]

it('exposes menu state and supports wrapping arrows, Home/End, typeahead, and Escape', async () => {
  const user = userEvent.setup()
  render(<StrictMode><DropdownMenu label="Actions" items={items} /></StrictMode>)
  const trigger = screen.getByRole('button', { name: 'Actions' })
  expect(trigger).toHaveAttribute('aria-haspopup', 'menu')
  expect(trigger).toHaveAttribute('aria-expanded', 'false')
  expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  trigger.focus()
  await user.keyboard('{ArrowDown}')
  expect(screen.getByRole('menu', { name: 'Actions' })).toHaveAttribute('id', trigger.getAttribute('aria-controls'))
  expect(trigger).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getByRole('menuitem', { name: 'Copy document' })).toHaveFocus()
  await user.keyboard('{ArrowDown}')
  expect(screen.getByRole('menuitem', { name: 'About' })).toHaveFocus()
  await user.keyboard('{End}{ArrowDown}')
  expect(screen.getByRole('menuitem', { name: 'Copy document' })).toHaveFocus()
  await user.keyboard('{ArrowUp}')
  expect(screen.getByRole('menuitem', { name: 'Contact' })).toHaveFocus()
  await user.keyboard('{Home}c')
  expect(screen.getByRole('menuitem', { name: 'Contact' })).toHaveFocus()
  await user.keyboard('c')
  expect(screen.getByRole('menuitem', { name: 'Copy document' })).toHaveFocus()
  await user.keyboard('{Escape}')
  expect(trigger).toHaveFocus()
  expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await user.keyboard('{ArrowUp}')
  expect(screen.getByRole('menuitem', { name: 'Contact' })).toHaveFocus()
})

it('opens with Enter/Space, activates actions, and lets the action choose a new focus target', async () => {
  const user = userEvent.setup()
  const action = vi.fn(() => screen.getByRole('textbox').focus())
  render(<><DropdownMenu label="Actions" items={[{ id: 'edit', label: 'Edit', onSelect: action }]} /><input aria-label="Editor" /></>)
  const trigger = screen.getByRole('button', { name: 'Actions' })
  trigger.focus()
  await user.keyboard('{Enter}{Enter}')
  expect(action).toHaveBeenCalledOnce()
  expect(screen.getByRole('textbox')).toHaveFocus()
  expect(trigger).toHaveAttribute('aria-expanded', 'false')
  trigger.focus()
  await user.keyboard(' ')
  expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus()
})

it('skips disabled actions and links and never activates them', async () => {
  const user = userEvent.setup()
  const action = vi.fn()
  render(<DropdownMenu label="Actions" items={[
    { id: 'disabled', label: 'Unavailable action', disabled: true, onSelect: action },
    { id: 'link', label: 'Unavailable link', disabled: true, href: '#forbidden' },
    { id: 'enabled', label: 'Enabled', onSelect: action },
  ]} />)
  await user.click(screen.getByRole('button', { name: 'Actions' }))
  expect(screen.getByRole('menuitem', { name: 'Enabled' })).toHaveFocus()
  fireEvent.click(screen.getByRole('menuitem', { name: 'Unavailable action' }))
  const link = screen.getByRole('menuitem', { name: 'Unavailable link' })
  expect(link).not.toHaveAttribute('href')
  expect(fireEvent.click(link)).toBe(false)
  expect(action).not.toHaveBeenCalled()
  expect(screen.getByRole('menu')).toBeVisible()
})

it('preserves native link attributes and modified click defaults', async () => {
  const user = userEvent.setup()
  render(<DropdownMenu label="Links" items={[{ id: 'download', label: 'Download', href: '#file', target: '_blank', rel: 'noopener', download: 'example.txt' }]} />)
  await user.click(screen.getByRole('button', { name: 'Links' }))
  const link = screen.getByRole('menuitem', { name: 'Download' })
  expect(link.tagName).toBe('A')
  expect(link).toHaveAttribute('href', '#file')
  expect(link).toHaveAttribute('target', '_blank')
  expect(link).toHaveAttribute('rel', 'noopener')
  expect(link).toHaveAttribute('download', 'example.txt')
  expect(fireEvent.click(link, { ctrlKey: true })).toBe(true)
  expect(screen.queryByRole('menu')).not.toBeInTheDocument()
})

it('dismisses on Tab in either direction and outside interaction without trapping focus', async () => {
  const user = userEvent.setup()
  render(<><button>Before</button><DropdownMenu label="Actions" items={items} /><button>After</button></>)
  const trigger = screen.getByRole('button', { name: 'Actions' })
  await user.click(trigger)
  await user.tab()
  expect(screen.getByRole('button', { name: 'After' })).toHaveFocus()
  expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  await user.click(trigger)
  await user.tab({ shift: true })
  expect(screen.getByRole('button', { name: 'Before' })).toHaveFocus()
  await user.click(trigger)
  await user.click(screen.getByRole('button', { name: 'After' }))
  expect(screen.getByRole('button', { name: 'After' })).toHaveFocus()
  expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  await user.click(trigger)
  fireEvent.focusIn(screen.getByRole('button', { name: 'Before' }))
  expect(screen.queryByRole('menu')).not.toBeInTheDocument()
})

it('keeps empty and all-disabled menus dismissible and honors a disabled trigger', async () => {
  const user = userEvent.setup()
  const { rerender } = render(<DropdownMenu label="Empty" items={[]} />)
  await user.click(screen.getByRole('button', { name: 'Empty' }))
  expect(screen.getByRole('menu')).toHaveFocus()
  await user.keyboard('{ArrowDown}{ArrowUp}{Home}{End}{Escape}')
  expect(screen.getByRole('button', { name: 'Empty' })).toHaveFocus()
  rerender(<DropdownMenu label="Empty" items={items.map((item) => ({ ...item, disabled: true }))} />)
  await user.click(screen.getByRole('button', { name: 'Empty' }))
  expect(screen.getByRole('menu')).toHaveFocus()
  await user.keyboard('{Escape}')
  rerender(<DropdownMenu label="Empty" disabled items={[]} />)
  await user.click(screen.getByRole('button', { name: 'Empty' }))
  expect(screen.queryByRole('menu')).not.toBeInTheDocument()
})

it('keeps separate instances isolated and removes listeners when unmounted open', async () => {
  const user = userEvent.setup()
  const { unmount } = render(<><DropdownMenu label="One" items={items} /><DropdownMenu label="Two" items={items} /></>)
  const first = screen.getByRole('button', { name: 'One' })
  const second = screen.getByRole('button', { name: 'Two' })
  expect(first.getAttribute('aria-controls')).not.toBe(second.getAttribute('aria-controls'))
  await user.click(first)
  await user.click(second)
  expect(first).toHaveAttribute('aria-expanded', 'false')
  expect(screen.getAllByRole('menu')).toHaveLength(1)
  unmount()
  expect(HTMLElement.prototype.hidePopover).toHaveBeenCalled()
  fireEvent.pointerDown(document.body)
  fireEvent.scroll(document)
})

it('renders optional icon, label span, caret class, and custom className without changing the accessible name', () => {
  render(<DropdownMenu label="Symmetry" icon={<svg data-testid="trigger-icon" />} className="custom-trigger" items={items} />)
  const trigger = screen.getByRole('button', { name: 'Symmetry' })
  expect(trigger).toHaveClass('custom-trigger')
  expect(trigger.querySelector('.dropdown-menu__icon')).toContainElement(screen.getByTestId('trigger-icon'))
  expect(trigger.querySelector('.dropdown-menu__icon')).toHaveAttribute('aria-hidden', 'true')
  expect(trigger.querySelector('.dropdown-menu__label')).toHaveTextContent('Symmetry')
  expect(trigger.querySelector('.dropdown-menu__caret')).toHaveAttribute('aria-hidden', 'true')
})
