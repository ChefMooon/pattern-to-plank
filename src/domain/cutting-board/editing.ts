import { UM_PER_INCH } from '@chefmooon/cutlist-core'
import { fromEighthUm, toEighthUm } from '../shared/units'
import type { BoardStrip, CuttingBoardDesignV1, SpeciesId, UnitSystem } from './types'
import { stockFor, usedSpeciesIds } from './validation'

export const MAX_MIRROR_STRIPS = 100

export type MaxSizeResult = {
  maxUm: number
  stockUm: number
  speciesId: SpeciesId
}

const THIRTY_SECOND_EIGHTHS = (UM_PER_INCH * 8) / 32
const TENTH_MM_EIGHTHS = 100 * 8

function floorToStep(eighths: number, unit: UnitSystem): number {
  const step = unit === 'in' ? THIRTY_SECOND_EIGHTHS : TENTH_MM_EIGHTHS
  return Math.round(fromEighthUm(Math.floor(eighths / step) * step))
}

/** A B C -> A B C B A. Original strips keep their ids; copies get ids from `makeId`. */
export function mirrorAroundCenter(strips: readonly BoardStrip[], makeId: () => string): BoardStrip[] {
  const copies = strips.slice(0, -1).reverse().map((strip) => ({ ...strip, id: makeId() }))
  return [...strips, ...copies]
}

/** A B C -> A B C C B A. Original strips keep their ids; copies get ids from `makeId`. */
export function mirrorAndDouble(strips: readonly BoardStrip[], makeId: () => string): BoardStrip[] {
  const copies = [...strips].reverse().map((strip) => ({ ...strip, id: makeId() }))
  return [...strips, ...copies]
}

/** Returns a new array in reverse order without mutating the original. */
export function reverseStrips(strips: readonly BoardStrip[]): BoardStrip[] {
  return [...strips].reverse()
}

/** True when the strip sequence reads the same forwards and backwards (species and exact width). */
export function isPalindrome(strips: readonly BoardStrip[]): boolean {
  for (let i = 0, j = strips.length - 1; i < j; i++, j--) {
    const left = strips[i]!
    const right = strips[j]!
    if (left.speciesId !== right.speciesId || left.widthUm !== right.widthUm) return false
  }
  return true
}

/** Maximum finished strip width that fits the species stock once jointed, floored to 1/32" or 0.1 mm. */
export function maxStripWidth(design: CuttingBoardDesignV1, speciesId: SpeciesId): MaxSizeResult | null {
  const stock = stockFor(design, speciesId)
  if (!stock) return null
  const stockUm = design.grain === 'edge' ? stock.thicknessUm : stock.widthUm
  const maxEighths = toEighthUm(stockUm) - toEighthUm(design.allowances.jointingUm)
  return { maxUm: floorToStep(maxEighths, design.unit), stockUm, speciesId }
}

/** Maximum finished board thickness for face grain based on the thinnest used stock, floored to 1/32" or 0.1 mm. */
export function maxFaceThickness(design: CuttingBoardDesignV1): MaxSizeResult | null {
  if (design.grain !== 'face') return null
  const used = usedSpeciesIds(design)
  if (used.length === 0) return null

  let thinnest: { speciesId: SpeciesId; stockUm: number; eighths: number } | null = null
  for (const speciesId of used) {
    const stock = stockFor(design, speciesId)
    if (!stock) return null
    const eighths = toEighthUm(stock.thicknessUm)
    if (!thinnest || eighths < thinnest.eighths) {
      thinnest = { speciesId, stockUm: stock.thicknessUm, eighths }
    }
  }
  if (!thinnest) return null

  const maxEighths = thinnest.eighths - toEighthUm(design.allowances.flatteningUm)
  return { maxUm: floorToStep(maxEighths, design.unit), stockUm: thinnest.stockUm, speciesId: thinnest.speciesId }
}
