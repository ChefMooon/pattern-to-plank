// Finished and rough strip sizes. Fields are integer micrometers (um), rounded from the exact sums
// in `exact`, which are what fits are judged on.
import { fromEighthUm, toEighthUm } from '../shared/units'
import type { BoardStrip, CuttingBoardDesignV1, SpeciesId } from './types'

export type StripGeometry = {
  stripId: string
  speciesId: SpeciesId
  finishedWidthUm: number
  roughLengthUm: number
  /** Width to set the saw to, cutting across the stock width. */
  ripWidthUm: number
  requiredStockThicknessUm: number
  /** The same sizes in eighths of a um. */
  exact: { roughLength: number; ripWidth: number; requiredStockThickness: number }
}

/** Adds stored values exactly: each is converted before it is summed. */
function sumEighths(...valuesUm: number[]): number {
  return valuesUm.reduce((sum, um) => sum + toEighthUm(um), 0)
}

const toUm = (eighths: number) => Math.round(fromEighthUm(eighths))

export function finishedWidthUm({ strips }: CuttingBoardDesignV1): number {
  return toUm(sumEighths(...strips.map((strip) => strip.widthUm)))
}

/** Width of the glued panel: every finished width plus its jointing allowance. */
export function roughWidthUm({ strips, allowances }: CuttingBoardDesignV1): number {
  return toUm(sumEighths(...strips.flatMap((strip) => [strip.widthUm, allowances.jointingUm])))
}

export function roughThicknessUm({ finishedThicknessUm, allowances }: CuttingBoardDesignV1): number {
  return toUm(sumEighths(finishedThicknessUm, allowances.flatteningUm))
}

export function roughLengthUm({ finishedLengthUm, allowances }: CuttingBoardDesignV1): number {
  return toUm(sumEighths(finishedLengthUm, allowances.endTrimUm))
}

export function stripGeometry(design: CuttingBoardDesignV1, strip: BoardStrip): StripGeometry {
  const { grain, finishedLengthUm, finishedThicknessUm, allowances } = design
  const jointed = sumEighths(strip.widthUm, allowances.jointingUm)
  const flattened = sumEighths(finishedThicknessUm, allowances.flatteningUm)
  const exact = {
    roughLength: sumEighths(finishedLengthUm, allowances.endTrimUm),
    // Edge grain strips turn 90 degrees: stock thickness becomes the visible width.
    ripWidth: grain === 'face' ? jointed : flattened,
    requiredStockThickness: grain === 'face' ? flattened : jointed,
  }

  return {
    stripId: strip.id,
    speciesId: strip.speciesId,
    finishedWidthUm: strip.widthUm,
    roughLengthUm: toUm(exact.roughLength),
    ripWidthUm: toUm(exact.ripWidth),
    requiredStockThicknessUm: toUm(exact.requiredStockThickness),
    exact,
  }
}

export function boardGeometry(design: CuttingBoardDesignV1): StripGeometry[] {
  return design.strips.map((strip) => stripGeometry(design, strip))
}
