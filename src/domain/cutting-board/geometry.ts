// Finished and rough strip sizes. All lengths are integer micrometers (um).
import type { BoardStrip, CuttingBoardDesignV1, SpeciesId } from './types'

export type StripGeometry = {
  stripId: string
  speciesId: SpeciesId
  finishedWidthUm: number
  roughLengthUm: number
  /** Width to set the saw to, cutting across the stock width. */
  ripWidthUm: number
  requiredStockThicknessUm: number
}

/** Inch sizes round to whole um separately, so a sum can land 1 um over the stock it fits. */
const THICKNESS_TOLERANCE_UM = 1

/** The same rounding, summed across rips or lengths: stock width and length fits get this much slack. */
export const FIT_TOLERANCE_UM = 25

export function exceedsStockThickness(requiredUm: number, stockUm: number): boolean {
  return requiredUm - stockUm > THICKNESS_TOLERANCE_UM
}

export function finishedWidthUm({ strips }: CuttingBoardDesignV1): number {
  return strips.reduce((sum, strip) => sum + strip.widthUm, 0)
}

export function roughLengthUm({ finishedLengthUm, allowances }: CuttingBoardDesignV1): number {
  return finishedLengthUm + allowances.endTrimUm
}

export function stripGeometry(design: CuttingBoardDesignV1, strip: BoardStrip): StripGeometry {
  const { grain, finishedThicknessUm, allowances } = design
  const jointedUm = strip.widthUm + allowances.jointingUm
  const flattenedUm = finishedThicknessUm + allowances.flatteningUm

  return {
    stripId: strip.id,
    speciesId: strip.speciesId,
    finishedWidthUm: strip.widthUm,
    roughLengthUm: roughLengthUm(design),
    // Edge grain strips turn 90 degrees: stock thickness becomes the visible width.
    ripWidthUm: grain === 'face' ? jointedUm : flattenedUm,
    requiredStockThicknessUm: grain === 'face' ? flattenedUm : jointedUm,
  }
}

export function boardGeometry(design: CuttingBoardDesignV1): StripGeometry[] {
  return design.strips.map((strip) => stripGeometry(design, strip))
}
