// Canonical cutting-board types. All lengths are integer micrometers (um).
import type { Allowances } from '../shared/allowances'
import type { SpeciesId, SpeciesStock } from '../shared/species'
import type { UnitSystem } from '../shared/units'

export type { Allowances, SpeciesId, SpeciesStock, UnitSystem }

export type GrainMode = 'face' | 'edge'

export type BoardStrip = {
  id: string
  speciesId: SpeciesId
  /** Finished width as seen on the board. */
  widthUm: number
}

export type CuttingBoardDesignV1 = {
  id: string
  name: string
  grain: GrainMode
  unit: UnitSystem
  finishedLengthUm: number
  finishedThicknessUm: number
  strips: BoardStrip[]
  allowances: Allowances
  stockBySpecies: Record<SpeciesId, SpeciesStock>
  /** ISO 8601 timestamp. */
  updatedAt: string
}

/** Exact rough sizes, in eighths of a um (see `toEighthUm`). */
export type RoughStrip = {
  lengthEighths: number
  ripWidthEighths: number
  /** Thickness the strip needs. The board it is cut from can be planed up to `SHARED_THICKNESS_UM` thicker. */
  millThicknessEighths: number
}

export type LumberStock = {
  lengthUm: number
  widthUm: number
  thicknessUm?: number
  /** Price per board. Missing, null or 0 means unpriced. */
  priceCents?: number | null
}

export type SpeciesLayoutInput = {
  speciesId: string
  strips: RoughStrip[]
  stock: LumberStock
}
