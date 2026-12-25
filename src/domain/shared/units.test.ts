import { describe, expect, it } from 'vitest'
import {
  formatMeasurement,
  parseMeasurement,
  snapMeasurement,
  stepMeasurement,
  umFromInches,
  umFromMillimeters,
} from './units'

describe('conversion', () => {
  it('rounds to whole micrometers', () => {
    expect(umFromInches(1 / 16)).toBe(1588)
    expect(umFromInches(1.1)).toBe(27_940)
    expect(umFromMillimeters(20.3)).toBe(20_300)
    expect(umFromMillimeters(0.0006)).toBe(1)
  })
})

describe('formatMeasurement', () => {
  it.each([
    [0, '0"'],
    [25_400, '1"'],
    [457_200, '18"'],
    [317_500, '12\u00A01/2"'],
    [19_050, '3/4"'],
    [34_925, '1\u00A03/8"'],
    [1588, '1/16"'],
    [794, '1/32"'],
    [2381, '3/32"'],
    [2382, '3/32"'],
    [38_894, '1\u00A017/32"'],
    // Within 50 um of a sixteenth, so shown as exact.
    [25_450, '1"'],
    [25_451, '≈1"'],
    // Not an odd 1/32", so rounded to a sixteenth.
    [2384, '≈1/8"'],
  ])('shows %i um in inches as %s', (um, text) => {
    expect(formatMeasurement(um, 'in')).toBe(text)
  })

  it.each([
    [38_000, '38 mm'],
    [20_300, '20.3 mm'],
    [317_500, '317.5 mm'],
    [27_950, '28 mm'],
    [1588, '1.6 mm'],
  ])('shows %i um in millimetres as %s', (um, text) => {
    expect(formatMeasurement(um, 'mm')).toBe(text)
  })

  it('marks an inch display that hides more than 0.05 mm', () => {
    const um = umFromInches(1.1)
    expect(formatMeasurement(um, 'in')).toBe('≈1\u00A01/8"')
    expect(formatMeasurement(um, 'mm')).toBe('27.9 mm')
  })

  it('keeps a metric size exact in millimetres and approximate in inches', () => {
    const um = umFromMillimeters(20.3)
    expect(formatMeasurement(um, 'mm')).toBe('20.3 mm')
    expect(formatMeasurement(um, 'in')).toBe('≈13/16"')
  })
})

describe('parseMeasurement', () => {
  it.each([
    ['18', 'in', 457_200],
    ['1.1', 'in', 27_940],
    ['1.375', 'in', 34_925],
    ['.5', 'in', 12_700],
    ['3/4', 'in', 19_050],
    ['1 3/8', 'in', 34_925],
    ['1-3/8', 'in', 34_925],
    ['12\u00A01/2"', 'in', 317_500],
    ['  2"  ', 'in', 50_800],
    ['2 in', 'mm', 50_800],
    ['20.3', 'mm', 20_300],
    ['20.3 mm', 'in', 20_300],
    ['20MM', 'in', 20_000],
    ['120', 'in', 3_048_000],
    ['3000', 'mm', 3_000_000],
  ] as const)('reads %j in %s', (text, unit, um) => {
    expect(parseMeasurement(text, unit)).toEqual({ ok: true, um })
  })

  it.each([
    ['', 'in', /enter a size\.$/i],
    ['   ', 'mm', /enter a size\.$/i],
    ['"', 'in', /enter a size\.$/i],
    ['0', 'in', /greater than 0/],
    ['0/4', 'in', /greater than 0/],
    ['0.0001', 'mm', /greater than 0/],
    ['-2', 'in', /greater than 0/],
    ['NaN', 'in', /number or a fraction/],
    ['Infinity', 'mm', /number or a fraction/],
    ['1e3', 'mm', /number or a fraction/],
    ['two', 'in', /number or a fraction/],
    ['1 3', 'in', /number or a fraction/],
    ['0/0', 'in', /number or a fraction/],
    ['1/0', 'in', /no larger than 120"/],
    ['120.01', 'in', /no larger than 120"/],
    ['3000.1', 'mm', /no larger than 3000 mm/],
    ['9'.repeat(400), 'mm', /no larger than 3000 mm/],
  ] as const)('rejects %j in %s', (text, unit, message) => {
    expect(parseMeasurement(text, unit)).toEqual({ ok: false, error: expect.stringMatching(message) })
  })
})

describe('snap and step', () => {
  it('snaps to 1/8" or 2 mm', () => {
    expect(snapMeasurement(27_940, 'in')).toBe(28_575)
    expect(snapMeasurement(26_900, 'in')).toBe(25_400)
    expect(snapMeasurement(20_999, 'mm')).toBe(20_000)
    expect(snapMeasurement(21_000, 'mm')).toBe(22_000)
  })

  it('steps by whole increments', () => {
    expect(stepMeasurement(50_800, 'in', 1)).toBe(53_975)
    expect(stepMeasurement(50_800, 'in', -2)).toBe(44_450)
    expect(stepMeasurement(20_300, 'mm', 3)).toBe(26_300)
  })
})
