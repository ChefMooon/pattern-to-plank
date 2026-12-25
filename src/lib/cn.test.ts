import { describe, expect, it } from 'vitest'
import { cn } from './cn'

describe('cn', () => {
  it('joins class names with spaces', () => {
    expect(cn('button', 'button--large', 'custom')).toBe('button button--large custom')
  })

  it('drops false, null, undefined, and empty strings', () => {
    expect(cn('button', false, null, undefined, '', 'custom')).toBe('button custom')
  })

  it('returns an empty string with no classes', () => {
    expect(cn()).toBe('')
  })
})
