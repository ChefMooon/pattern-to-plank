import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { Separator } from './separator'

describe('Separator', () => {
  it('uses the separator role and marks vertical orientation', () => {
    const { rerender } = render(<Separator />)
    expect(screen.getByRole('separator')).not.toHaveAttribute('aria-orientation', 'vertical')

    rerender(<Separator orientation="vertical" />)
    expect(screen.getByRole('separator')).toHaveAttribute('aria-orientation', 'vertical')
  })

  it('can be hidden from the accessibility tree', () => {
    render(<Separator aria-hidden="true" />)
    expect(screen.queryByRole('separator')).not.toBeInTheDocument()
  })
})
