// Sheet-layout adapter over @chefmooon/cutlist-core. The package is given integer eighths of a um so
// that exact fits stay exact; everything returned is in um (multiples of 0.125).
//
// A stock board is planed to one thickness before it is cut, so each species is laid out once per
// board thickness. Strips whose thicknesses nearly match share one.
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
import { fromEighthUm, toEighthUm } from '../shared/units'
import type { LumberStock, RoughStrip, SpeciesLayoutInput } from './types'

export type { LumberStock, RoughStrip, SpeciesLayoutInput }

/** A strip can be cut from a board this much thicker than it needs; jointing removes the difference. */
export const SHARED_THICKNESS_UM = 50

/** One stock board: a sheet plan without the package's cost, which is synthetic for unpriced stock. */
export type StockPlan = Omit<SheetPlan, 'cost'> & {
  /** Thickness to plane this board to before cutting it: its thickest strip's, in whole um. */
  millThicknessUm: number
}

/** Strips of one size that are cut from boards of one thickness. */
export type StockPart = SheetPart & { millThicknessUm: number }

export type LayoutVerification = {
  valid: boolean
  optimizerValid: boolean
  independentValid: boolean
  errors: VerificationError[]
}

export type SpeciesLayout = {
  speciesId: string
  /** Strips grouped by thickness and size; `plans[].placements[].partId` refers to these ids. */
  parts: StockPart[]
  /** The stock boards, those of one thickness together. */
  plans: StockPlan[]
  /** The thickness of the board each input strip is cut from, in input order. */
  stripMillThicknessUm: number[]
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

/**
 * The board thickness for each strip, in eighths of a um. Boards are taken from the thickest strip
 * down, and each serves only the strips within the tolerance of its own thickness, so near sizes do
 * not chain.
 */
function boardThicknesses(strips: RoughStrip[]): number[] {
  const tolerance = toEighthUm(SHARED_THICKNESS_UM)
  const boardFor = new Map<number, number>()
  let board = Infinity
  for (const thickness of strips.map((strip) => strip.millThicknessEighths).sort((a, b) => b - a)) {
    if (board - thickness > tolerance) board = thickness
    boardFor.set(thickness, board)
  }
  return strips.map((strip) => boardFor.get(strip.millThicknessEighths)!)
}

/** Strips by the thickness of their board in whole um, in the order each thickness first appears. */
function groupByThickness(strips: RoughStrip[], millThicknessUm: number[]): Map<number, RoughStrip[]> {
  const groups = new Map<number, RoughStrip[]>()
  for (const [index, strip] of strips.entries()) {
    const thickness = millThicknessUm[index]!
    const group = groups.get(thickness)
    if (group) group.push(strip)
    else groups.set(thickness, [strip])
  }
  return groups
}

function groupStrips(speciesId: string, millThicknessUm: number, strips: RoughStrip[]): SheetPart[] {
  const parts = new Map<string, SheetPart>()
  // cutlist-core places parts of one length in the order of their ids. Widest first wastes
  // least, so each id starts with its width's place in that order.
  const widths = [...new Set(strips.map((strip) => strip.ripWidthEighths))].sort((a, b) => b - a)
  for (const { lengthEighths, ripWidthEighths } of strips) {
    const order = String(widths.indexOf(ripWidthEighths)).padStart(6, '0')
    const id = `${speciesId}:${millThicknessUm}:${order}:${fromEighthUm(lengthEighths)}x${fromEighthUm(ripWidthEighths)}`
    const part = parts.get(id)
    if (part) part.quantity += 1
    else parts.set(id, { id, length: lengthEighths, width: ripWidthEighths, quantity: 1, grainLocked: true })
  }
  return [...parts.values()]
}

// cutlist-core will not buy stock without a price, so unpriced stock gets an area-proportional
// stand-in that only ranks layouts. It must never reach the caller.
function syntheticPrice({ widthUm, lengthUm }: LumberStock): number {
  return Math.max(1, Math.round((widthUm * lengthUm) / (UM_PER_INCH * UM_PER_INCH)))
}

const toUmRect = ({ x, y, width, height }: Rect): Rect =>
  ({ x: fromEighthUm(x), y: fromEighthUm(y), width: fromEighthUm(width), height: fromEighthUm(height) })

const toUmArea = (area: number) => fromEighthUm(fromEighthUm(area))

function toUmTree(node: SheetCutTree): SheetCutTree {
  if (node.type !== 'cut') return { ...node, rect: toUmRect(node.rect) }
  return { ...node, at: fromEighthUm(node.at), kerf: fromEighthUm(node.kerf), before: toUmTree(node.before), after: toUmTree(node.after) }
}

// Copies fields by name so that `cost` is left behind.
function toStockPlan({ stockId, stockCount, ownedUsed, usedArea, wasteArea, layout, placements, cutTree, offcuts }: SheetPlan, millThicknessUm: number): StockPlan {
  return {
    millThicknessUm,
    stockId,
    stockCount,
    ownedUsed,
    usedArea: toUmArea(usedArea),
    wasteArea: toUmArea(wasteArea),
    layout,
    placements: placements.map((placement) => ({ ...placement, rect: toUmRect(placement.rect) })),
    cutTree: toUmTree(cutTree),
    offcuts: offcuts.map(toUmRect),
  }
}

export function planSpeciesLayout({ speciesId, strips, stock, kerfUm }: SpeciesLayoutInput & { kerfUm: number }): SpeciesLayout {
  // Invalid prices count as priced so they reach cutlist-core, which rejects them.
  const isPriced = stock.priceCents != null && stock.priceCents !== 0
  const sheet = {
    id: speciesId,
    length: toEighthUm(stock.lengthUm),
    width: toEighthUm(stock.widthUm),
    thickness: stock.thicknessUm === undefined ? undefined : toEighthUm(stock.thicknessUm),
    price: isPriced ? stock.priceCents! : syntheticPrice(stock),
  }

  const stripMillThicknessUm = boardThicknesses(strips).map((eighths) => Math.round(fromEighthUm(eighths)))
  const groups = [...groupByThickness(strips, stripMillThicknessUm)].map(([millThicknessUm, own]) => {
    const problem: SheetProblem = {
      parts: groupStrips(speciesId, millThicknessUm, own),
      stock: [sheet],
      kerf: toEighthUm(kerfUm),
      // Trim comes off all four edges; end trim, jointing and flattening are already included in each strip size.
      trim: 0,
    }
    const result = optimizeSheets(problem)
    const independent = verifySheetPlan(problem, result.plans)
    return { millThicknessUm, parts: problem.parts, result, independent }
  })

  const errors = new Map(
    groups
      .flatMap(({ result, independent }) => [...result.verification.errors, ...independent.errors])
      .map((error) => [`${error.code}|${error.partId}|${error.message}`, error]),
  )
  const optimizerValid = groups.every(({ result }) => result.verification.valid)
  const independentValid = groups.every(({ independent }) => independent.valid)

  return {
    speciesId,
    parts: groups.flatMap(({ millThicknessUm, parts }) =>
      parts.map((part) => ({ ...part, length: fromEighthUm(part.length!), width: fromEighthUm(part.width!), millThicknessUm }))),
    plans: groups.flatMap(({ millThicknessUm, result }) => result.plans.map((plan) => toStockPlan(plan, millThicknessUm))),
    stripMillThicknessUm,
    warnings: groups.flatMap(({ result }) => result.warnings),
    verification: {
      valid: optimizerValid && independentValid,
      optimizerValid,
      independentValid,
      errors: [...errors.values()],
    },
    isPriced,
    estimatedCostCents: isPriced
      ? groups.flatMap(({ result }) => result.plans).reduce((sum, plan) => sum + plan.cost, 0)
      : null,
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
