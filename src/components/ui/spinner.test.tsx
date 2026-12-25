import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { Spinner } from './spinner'

describe('Spinner', () => {
  it('announces the default and custom labels as a status', () => {
    const { rerender } = render(<Spinner />)
    expect(screen.getByRole('status')).toHaveTextContent('Loading')

    rerender(<Spinner label="Saving changes" />)
    expect(screen.getByRole('status')).toHaveTextContent('Saving changes')
  })

  it('hides its decorative icon and respects aria-hidden', () => {
    const { container, rerender } = render(<Spinner />)
    expect(container.querySelector('.spinner__icon')).toHaveAttribute('aria-hidden', 'true')

    rerender(<Spinner aria-hidden="true" />)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
