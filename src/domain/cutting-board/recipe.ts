// The build recipe for a board: strip list, material needed, stock layouts and shop steps.
import { UM_PER_INCH } from '@chefmooon/cutlist-core'
import { speciesName } from '../shared/species'
import { formatMeasurement } from '../shared/units'
import { SHARED_THICKNESS_UM, type SpeciesLayout, type StockPlan } from './cutlist-adapter'
import { boardGeometry, finishedWidthUm, roughLengthUm, roughThicknessUm, roughWidthUm, type StripGeometry } from './geometry'
import type { CuttingBoardDesignV1, GrainMode, SpeciesId, SpeciesStock, UnitSystem } from './types'
import { stockFor, usedSpeciesIds, validateBoard, type ValidationIssue } from './validation'

export type RecipeSummary = {
  grain: GrainMode
  unit: UnitSystem
  finishedLengthUm: number
  finishedWidthUm: number
  finishedThicknessUm: number
  /** Size of the glued panel before flattening and end trim. */
  roughLengthUm: number
  roughWidthUm: number
  roughThicknessUm: number
  stripCount: number
  /** Null when the board is not buildable. */
  boardsRequired: number | null
  /** Cost of the priced stock only. Null when nothing used is priced or the board is not buildable. */
  estimatedCostCents: number | null
  unpricedSpeciesIds: SpeciesId[]
}

export type RecipeStrip = StripGeometry & {
  number: number
  speciesName: string
  /** Thickness of the board it is cut from: its required thickness, or a little more when it shares one. */
  millThicknessUm: number
}

export type RecipeMaterial = {
  speciesId: SpeciesId
  speciesName: string
  /** Null when the design has no stock entry for the species. */
  stock: SpeciesStock | null
  stripCount: number
  /** These three are null when the board is not buildable. Cost is also null when unpriced. */
  boardsRequired: number | null
  boardFeet: number | null
  costCents: number | null
  /** The required boards by the thickness each is planed to. Empty when the board is not buildable. */
  millGroups: MillGroup[]
}

export type MillGroup = { thicknessUm: number; boards: number }

export type BuildStep = { number: number; title: string; text: string }

export type BoardRecipeResult = {
  buildable: boolean
  errors: ValidationIssue[]
  warnings: ValidationIssue[]
  summary: RecipeSummary
  stripList: RecipeStrip[]
  materialList: RecipeMaterial[]
  stockLayouts: SpeciesLayout[]
  steps: BuildStep[]
}

const UM3_PER_BOARD_FOOT = 144 * UM_PER_INCH ** 3

function boardFeet({ lengthUm, widthUm, thicknessUm }: SpeciesStock, boards: number): number {
  return (boards * lengthUm * widthUm * thicknessUm) / UM3_PER_BOARD_FOOT
}

function millGroups(plans: StockPlan[]): MillGroup[] {
  const boards = new Map<number, number>()
  for (const { millThicknessUm } of plans) boards.set(millThicknessUm, (boards.get(millThicknessUm) ?? 0) + 1)
  return [...boards].map(([thicknessUm, count]) => ({ thicknessUm, boards: count }))
}

/** The board thickness of each laid-out strip, by strip id. */
function millThicknessByStrip(design: CuttingBoardDesignV1, layouts: SpeciesLayout[]): Map<string, number> {
  return new Map(layouts.flatMap(({ speciesId, stripMillThicknessUm }) =>
    design.strips
      .filter((strip) => strip.speciesId === speciesId)
      .map((strip, index) => [strip.id, stripMillThicknessUm[index]!] as const)))
}

/** Counts strips that share a label, keeping the order they first appear in. */
function tally(strips: RecipeStrip[], label: (strip: RecipeStrip) => string): string {
  const counts = new Map<string, number>()
  for (const strip of strips) counts.set(label(strip), (counts.get(label(strip)) ?? 0) + 1)
  return [...counts].map(([text, count]) => `${count} × ${text}`).join('; ')
}

function buildSteps(design: CuttingBoardDesignV1, materials: RecipeMaterial[], strips: RecipeStrip[], summary: RecipeSummary, warnings: ValidationIssue[]): BuildStep[] {
  const size = (um: number) => formatMeasurement(um, design.unit)
  const face = design.grain === 'face'
  const { kerfUm, endTrimUm } = design.allowances
  const safety = (code: ValidationIssue['code']) => warnings.filter((issue) => issue.code === code).map((issue) => ` Safety: ${issue.message}`).join('')

  const thicknesses = materials
    .flatMap((material) => material.millGroups.map(({ thicknessUm, boards }) =>
      `${boards} ${material.speciesName} board${boards === 1 ? '' : 's'} to ${size(thicknessUm)}`))
    .join('; ')
  const tolerance = `${SHARED_THICKNESS_UM / 1000} mm${design.unit === 'in' ? ' (0.002")' : ''}`
  const sharing = strips.some((strip) => strip.millThicknessUm !== strip.requiredStockThicknessUm)
    ? `, except that widths within ${tolerance} share a board planed to the thicker size (jointing removes the difference)`
    : ''
  const rips = tally(strips, (strip) => `${strip.speciesName} ${size(strip.ripWidthUm)} wide`)
  const order = strips.map((strip) => `${strip.number}. ${strip.speciesName} ${size(strip.finishedWidthUm)}`).join(', ')

  const steps: [title: string, text: string][] = [
    [
      'Mill stock to thickness',
      face
        ? `Joint one face of each board flat, then plane it to thickness: ${size(summary.roughThicknessUm)} for every strip.`
        : `Joint one face of each board flat, then plane it to the one thickness shown on its stock layout. In edge grain the stock thickness becomes the strip width, so strips of different widths come from different boards${sharing}: ${thicknesses}.`,
    ],
    [
      'Crosscut to rough length',
      `Crosscut the stock into ${size(summary.roughLengthUm)} lengths. This includes ${size(endTrimUm)} of end trim.${safety('short-piece')}`,
    ],
    [
      'Rip strips',
      `Rip the strips, allowing ${size(kerfUm)} of saw kerf for each cut: ${rips}.${safety('narrow-rip')}`,
    ],
    [
      'Dry-fit and alternate grain',
      `${face ? 'Joint the mating edges' : 'Turn each strip on edge and joint the mating faces'} so each strip reaches its finished width. Dry-fit in this order: ${order}. Alternate the growth-ring direction from strip to strip to limit cupping.`,
    ],
    [
      'Glue and clamp',
      'Spread food-safe, water-resistant wood glue on every mating surface. Clamp with even pressure, keep the panel flat and let the glue cure fully.',
    ],
    [
      'Flatten long-grain faces',
      `Flatten both long-grain faces until the board is ${size(summary.finishedThicknessUm)} thick.${safety('short-piece')}`,
    ],
    [
      'Square the ends',
      `Trim both ends square to a finished length of ${size(summary.finishedLengthUm)}. The finished width is ${size(summary.finishedWidthUm)}.`,
    ],
    [
      'Finish',
      'Sand through the grits, ease the edges and apply a food-safe finish.',
    ],
  ]

  return steps.map(([title, text], index) => ({ number: index + 1, title, text }))
}

export function generateBoardRecipe(design: CuttingBoardDesignV1): BoardRecipeResult {
  const { issues, layout } = validateBoard(design)
  const errors = issues.filter((issue) => issue.severity === 'error')
  const warnings = issues.filter((issue) => issue.severity === 'warning')
  const buildable = errors.length === 0
  const plan = buildable ? layout : null

  const milled = millThicknessByStrip(design, plan?.species ?? [])
  const stripList = boardGeometry(design).map((strip, index) => ({
    ...strip,
    number: index + 1,
    speciesName: speciesName(strip.speciesId),
    millThicknessUm: milled.get(strip.stripId) ?? strip.requiredStockThicknessUm,
  }))

  const materialList = usedSpeciesIds(design).map((speciesId): RecipeMaterial => {
    const stock = stockFor(design, speciesId) ?? null
    const own = plan?.species.find((species) => species.speciesId === speciesId)
    const boardsRequired = own ? own.plans.length : null
    return {
      speciesId,
      speciesName: speciesName(speciesId),
      stock,
      stripCount: design.strips.filter((strip) => strip.speciesId === speciesId).length,
      boardsRequired,
      boardFeet: stock && boardsRequired !== null ? boardFeet(stock, boardsRequired) : null,
      costCents: own?.estimatedCostCents ?? null,
      millGroups: millGroups(own?.plans ?? []),
    }
  })

  const widthUm = finishedWidthUm(design)
  const summary: RecipeSummary = {
    grain: design.grain,
    unit: design.unit,
    finishedLengthUm: design.finishedLengthUm,
    finishedWidthUm: widthUm,
    finishedThicknessUm: design.finishedThicknessUm,
    roughLengthUm: roughLengthUm(design),
    roughWidthUm: roughWidthUm(design),
    roughThicknessUm: roughThicknessUm(design),
    stripCount: design.strips.length,
    boardsRequired: plan ? plan.species.reduce((sum, species) => sum + species.plans.length, 0) : null,
    estimatedCostCents: plan?.estimatedCostCents ?? null,
    unpricedSpeciesIds: usedSpeciesIds(design).filter((speciesId) => !stockFor(design, speciesId)?.priceCents),
  }

  return {
    buildable,
    errors,
    warnings,
    summary,
    stripList,
    materialList,
    stockLayouts: plan?.species ?? [],
    steps: buildable ? buildSteps(design, materialList, stripList, summary, warnings) : [],
  }
}
