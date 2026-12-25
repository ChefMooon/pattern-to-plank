// Sheet-layout adapter over @chefmooon/cutlist-core. All lengths are integer micrometers (um).
import {
  optimizeSheets,
  UM_PER_INCH,
  verifySheetPlan,
  type PlanWarning,
  type Rect,
  type SheetCutTree,
  type SheetPart,
  type SheetPlan,
  type SheetProblem,
  type VerificationError,
} from '@chefmooon/cutlist-core'
import { FIT_TOLERANCE_UM } from './geometry'
import type { LumberStock, RoughStrip, SpeciesLayoutInput } from './types'

export type { LumberStock, RoughStrip, SpeciesLayoutInput }

/** A sheet plan without the package's cost, which is synthetic for unpriced stock. */
export type StockPlan = Omit<SheetPlan, 'cost'>

export type LayoutVerification = {
  valid: boolean
  optimizerValid: boolean
  independentValid: boolean
  errors: VerificationError[]
}

export type SpeciesLayout = {
  speciesId: string
  /** Strips grouped by size; `plans[].placements[].partId` refers to these ids. */
  parts: SheetPart[]
  plans: StockPlan[]
  warnings: PlanWarning[]
  verification: LayoutVerification
  isPriced: boolean
  /** Null when the stock is unpriced. */
  estimatedCostCents: number | null
}

export type BoardStockLayout = {
  species: SpeciesLayout[]
  valid: boolean
  warnings: (PlanWarning & { speciesId: string })[]
  errors: (VerificationError & { speciesId: string })[]
  hasUnpricedStock: boolean
  unpricedSpeciesIds: string[]
  /** Cost of the priced stock used. Null when none of the used stock is priced. */
  estimatedCostCents: number | null
}

function groupStrips(speciesId: string, strips: RoughStrip[]): SheetPart[] {
  const parts = new Map<string, SheetPart>()
  for (const { lengthUm, ripWidthUm } of strips) {
    const id = `${speciesId}:${lengthUm}x${ripWidthUm}`
    const part = parts.get(id)
    if (part) part.quantity += 1
    else parts.set(id, { id, length: lengthUm, width: ripWidthUm, quantity: 1, grainLocked: true })
  }
  return [...parts.values()]
}

// cutlist-core will not buy stock without a price, so unpriced stock gets an area-proportional
// stand-in that only ranks layouts. It must never reach the caller.
function syntheticPrice({ widthUm, lengthUm }: LumberStock): number {
  return Math.max(1, Math.round((widthUm * lengthUm) / (UM_PER_INCH * UM_PER_INCH)))
}

// Offcuts are cut back to the true stock size, which leaves out the fit tolerance.
function clip({ x, y, width, height }: Rect, stock: LumberStock): Rect {
  return { x, y, width: Math.max(0, Math.min(width, stock.widthUm - x)), height: Math.max(0, Math.min(height, stock.lengthUm - y)) }
}

function clipTree(node: SheetCutTree, stock: LumberStock): SheetCutTree {
  if (node.type === 'cut') return { ...node, before: clipTree(node.before, stock), after: clipTree(node.after, stock) }
  return node.type === 'offcut' ? { ...node, rect: clip(node.rect, stock) } : node
}

// Copies fields by name so that `cost` is left behind.
function toStockPlan({ stockId, stockCount, ownedUsed, usedArea, layout, placements, cutTree, offcuts }: SheetPlan, stock: LumberStock): StockPlan {
  return {
    stockId,
    stockCount,
    ownedUsed,
    usedArea,
    wasteArea: Math.max(0, stock.widthUm * stock.lengthUm - usedArea),
    layout,
    placements,
    cutTree: clipTree(cutTree, stock),
    offcuts: offcuts.map((rect) => clip(rect, stock)).filter((rect) => rect.width > 0 && rect.height > 0),
  }
}

export function planSpeciesLayout({ speciesId, strips, stock, kerfUm }: SpeciesLayoutInput & { kerfUm: number }): SpeciesLayout {
  // Invalid prices count as priced so they reach cutlist-core, which rejects them.
  const isPriced = stock.priceCents != null && stock.priceCents !== 0
  const parts = groupStrips(speciesId, strips)
  const problem: SheetProblem = {
    parts,
    stock: [{
      id: speciesId,
      length: stock.lengthUm + FIT_TOLERANCE_UM,
      width: stock.widthUm + FIT_TOLERANCE_UM,
      thickness: stock.thicknessUm,
      price: isPriced ? stock.priceCents! : syntheticPrice(stock),
    }],
    kerf: kerfUm,
    // Trim comes off all four edges; end trim, jointing and flattening are already included in each strip size.
    trim: 0,
  }
  const result = optimizeSheets(problem)
  const independent = verifySheetPlan(problem, result.plans)
  const errors = new Map(
    [...result.verification.errors, ...independent.errors].map((error) => [`${error.code}|${error.partId}|${error.message}`, error]),
  )

  return {
    speciesId,
    parts,
    plans: result.plans.map((plan) => toStockPlan(plan, stock)),
    warnings: result.warnings,
    verification: {
      valid: result.verification.valid && independent.valid,
      optimizerValid: result.verification.valid,
      independentValid: independent.valid,
      errors: [...errors.values()],
    },
    isPriced,
    estimatedCostCents: isPriced ? result.plans.reduce((sum, plan) => sum + plan.cost, 0) : null,
  }
}

export function planBoardStockLayout({ species, kerfUm }: { species: SpeciesLayoutInput[]; kerfUm: number }): BoardStockLayout {
  const layouts = species.map((input) => planSpeciesLayout({ ...input, kerfUm }))
  const used = layouts.filter((layout) => layout.plans.length > 0)
  const priced = used.filter((layout) => layout.isPriced)
  const unpricedSpeciesIds = used.filter((layout) => !layout.isPriced).map((layout) => layout.speciesId)

  return {
    species: layouts,
    valid: layouts.every((layout) => layout.verification.valid),
    warnings: layouts.flatMap(({ speciesId, warnings }) => warnings.map((warning) => ({ ...warning, speciesId }))),
    errors: layouts.flatMap(({ speciesId, verification }) => verification.errors.map((error) => ({ ...error, speciesId }))),
    hasUnpricedStock: unpricedSpeciesIds.length > 0,
    unpricedSpeciesIds,
    estimatedCostCents: priced.length ? priced.reduce((sum, layout) => sum + layout.estimatedCostCents!, 0) : null,
  }
}
