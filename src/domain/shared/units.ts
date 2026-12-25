// Parsing, display and snapping for lengths. Stored values are integer micrometers (um) and are
// never changed by display rounding or by switching units.
import { UM_PER_INCH, umFromInches, umFromMillimeters } from '@chefmooon/cutlist-core'

export { umFromInches, umFromMillimeters }

export type UnitSystem = 'in' | 'mm'

export type ParsedMeasurement = { ok: true; um: number } | { ok: false; error: string }

/** A displayed value further than this from the stored one is marked with `≈`. */
const APPROXIMATE_UM = 50
const SNAP_UM: Record<UnitSystem, number> = { in: umFromInches(1 / 8), mm: umFromMillimeters(2) }
const MAX_VALUE: Record<UnitSystem, number> = { in: 120, mm: 3000 }
const NBSP = '\u00A0'

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b))

/** Exact fit arithmetic works in eighths of a um, where 1/64" is a whole number. */
const EIGHTHS_PER_UM = 8
const SIXTY_FOURTH_EIGHTHS = (UM_PER_INCH * EIGHTHS_PER_UM) / 64

/**
 * The size a stored um value stands for, in integer eighths of a um. A value within 0.5 um of a
 * 1/64" multiple is that multiple, rounded when it was stored; anything else (metric) is exact.
 * Convert each stored value before adding them up, never a sum.
 */
export function toEighthUm(um: number): number {
  const eighths = um * EIGHTHS_PER_UM
  const inchSize = Math.round(eighths / SIXTY_FOURTH_EIGHTHS) * SIXTY_FOURTH_EIGHTHS
  return Math.abs(inchSize - eighths) <= EIGHTHS_PER_UM / 2 ? inchSize : eighths
}

/** Back to um, without rounding: multiples of 0.125 um. */
export function fromEighthUm(eighths: number): number {
  return eighths / EIGHTHS_PER_UM
}

function formatInches(um: number): { text: string; displayedUm: number } {
  const thirtySeconds = Math.round((um / UM_PER_INCH) * 32)
  const isOddThirtySecond = thirtySeconds % 2 !== 0 && Math.abs(um - (thirtySeconds * UM_PER_INCH) / 32) <= 1
  const denominator = isOddThirtySecond ? 32 : 16
  const count = Math.round((um / UM_PER_INCH) * denominator)

  const whole = Math.floor(count / denominator)
  const numerator = count % denominator
  const divisor = gcd(numerator, denominator)
  const fraction = numerator ? `${numerator / divisor}/${denominator / divisor}` : ''
  const text = [whole || !fraction ? String(whole) : '', fraction].filter(Boolean).join(NBSP)

  return { text: `${text}"`, displayedUm: Math.round((count / denominator) * UM_PER_INCH) }
}

function formatMillimeters(um: number): { text: string; displayedUm: number } {
  const millimeters = Math.round(um / 100) / 10
  return { text: `${millimeters} mm`, displayedUm: umFromMillimeters(millimeters) }
}

export function formatMeasurement(um: number, unit: UnitSystem): string {
  const { text, displayedUm } = unit === 'in' ? formatInches(um) : formatMillimeters(um)
  return Math.abs(displayedUm - um) > APPROXIMATE_UM ? `≈${text}` : text
}

function parseNumber(text: string): number | null {
  if (/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return Number(text)

  const fraction = /^(?:(\d+)(?:\s+|-))?(\d+)\/(\d+)$/.exec(text)
  if (!fraction) return null
  const [, whole = '0', numerator, denominator] = fraction
  return Number(whole) + Number(numerator) / Number(denominator)
}

/** A `"`, `in` or `mm` suffix overrides `unit`. */
export function parseMeasurement(text: string, unit: UnitSystem): ParsedMeasurement {
  const trimmed = text.trim()
  const suffix = /\s*("|in|mm)$/i.exec(trimmed)
  const entryUnit: UnitSystem = !suffix ? unit : suffix[1]!.toLowerCase() === 'mm' ? 'mm' : 'in'
  const body = suffix ? trimmed.slice(0, suffix.index) : trimmed

  if (!body) return { ok: false, error: 'Enter a size.' }
  if (body.startsWith('-')) return { ok: false, error: 'Enter a size greater than 0.' }

  const value = parseNumber(body)
  if (value === null || Number.isNaN(value)) {
    return { ok: false, error: 'Enter a number or a fraction, like 1.5 or 1 3/8.' }
  }
  const max = MAX_VALUE[entryUnit]
  // A zero denominator gives Infinity, so it is rejected here too.
  if (value > max) return { ok: false, error: `Enter a size no larger than ${max}${entryUnit === 'in' ? '"' : ' mm'}.` }

  const um = entryUnit === 'in' ? umFromInches(value) : umFromMillimeters(value)
  if (um <= 0) return { ok: false, error: 'Enter a size greater than 0.' }
  return { ok: true, um }
}

/** Nearest point on the drag and stepper grid: 1/8" or 2 mm. */
export function snapMeasurement(um: number, unit: UnitSystem): number {
  return Math.round(um / SNAP_UM[unit]) * SNAP_UM[unit]
}

export function stepMeasurement(um: number, unit: UnitSystem, deltaSteps: number): number {
  return um + deltaSteps * SNAP_UM[unit]
}
