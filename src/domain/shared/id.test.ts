import { afterEach, describe, expect, it, vi } from 'vitest'
import { createId } from './id'

afterEach(() => vi.unstubAllGlobals())

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('createId', () => {
  it('uses randomUUID when the browser has it', () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'from-the-browser' })
    expect(createId()).toBe('from-the-browser')
  })

  // Plain HTTP on a LAN address is not a secure context, so randomUUID is missing there.
  it.each([
    [0x00, '00000000-0000-4000-8000-000000000000'],
    [0xff, 'ffffffff-ffff-4fff-bfff-ffffffffffff'],
  ])('builds a version 4 UUID from random bytes of %i', (byte, expected) => {
    vi.stubGlobal('crypto', { getRandomValues: (bytes: Uint8Array) => bytes.fill(byte) })
    expect(createId()).toBe(expected)
  })

  it('makes distinct ids without randomUUID', () => {
    const real = globalThis.crypto
    vi.stubGlobal('crypto', { getRandomValues: (bytes: Uint8Array<ArrayBuffer>) => real.getRandomValues(bytes) })
    const ids = Array.from({ length: 100 }, createId)
    expect(new Set(ids).size).toBe(100)
    for (const id of ids) expect(id).toMatch(V4)
  })
})
