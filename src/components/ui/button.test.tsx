import { createRef } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { Button } from './button'

it('blocks repeated actions while loading and preserves its content and ref', async () => {
  const onClick = vi.fn()
  const ref = createRef<HTMLButtonElement>()
  const { rerender } = render(<Button ref={ref} loading fullWidth onClick={onClick}>Save</Button>)
  const button = screen.getByRole('button', { name: 'Save' })
  expect(ref.current).toBe(button)
  expect(button).toBeDisabled()
  expect(button).toHaveAttribute('aria-busy', 'true')
  expect(button).toHaveClass('button--full-width')
  await userEvent.click(button)
  expect(onClick).not.toHaveBeenCalled()
  rerender(<Button onClick={onClick}>Save</Button>)
  expect(button).not.toBeDisabled()
  expect(button).not.toHaveAttribute('aria-busy')
  expect(button).toHaveAttribute('type', 'button')
  await userEvent.click(button)
  expect(onClick).toHaveBeenCalledOnce()
})
