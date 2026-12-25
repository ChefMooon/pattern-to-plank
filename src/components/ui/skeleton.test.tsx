import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { Skeleton } from './skeleton'

describe('Skeleton', () => {
  it('is hidden from assistive technology and passes class and style through', () => {
    const { container } = render(<Skeleton className="custom-skeleton" style={{ height: '2rem' }} />)
    const skeleton = container.querySelector('[data-slot="skeleton"]')
    expect(skeleton).toHaveAttribute('aria-hidden', 'true')
    expect(skeleton).toHaveClass('skeleton', 'custom-skeleton')
    expect(skeleton).toHaveStyle({ height: '2rem' })
  })
})
