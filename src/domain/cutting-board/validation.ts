// Buildability checks. Errors block the recipe; warnings are safety and pricing notices.
import { ALLOWANCE_INFO } from '../shared/allowances'
import { speciesName } from '../shared/species'
import { formatMeasurement, toEighthUm, umFromInches } from '../shared/units'
import { planBoardStockLayout, type BoardStockLayout } from './cutlist-adapter'
import { boardGeometry, roughLengthUm, type StripGeometry } from './geometry'
import type { CuttingBoardDesignV1, SpeciesId, SpeciesStock } from './types'

export type ValidationCode =
  | 'no-strips'
  | 'invalid-dimension'
  | 'invalid-allowance'
  | 'missing-stock'
  | 'invalid-stock'
  | 'stock-thickness'
  | 'strip-too-long'
  | 'strip-too-wide'
  | 'layout-failed'
  | 'short-piece'
  | 'narrow-rip'
  | 'unpriced-stock'

export type ValidationIssue = {
  code: ValidationCode
  severity: 'error' | 'warning'
  message: string
  speciesId?: SpeciesId
  /** The strips the issue is about, when it is about particular ones. */
  stripIds?: string[]
}

export type BoardValidation = {
  issues: ValidationIssue[]
  /** Null when the inputs have errors, so no layout was attempted. */
  layout: BoardStockLayout | null
}

export const SHORT_PIECE_UM = umFromInches(12)
export const NARROW_RIP_UM = umFromInches(1 / 2)

type Details = Pick<ValidationIssue, 'speciesId' | 'stripIds'>

const error = (code: ValidationCode, message: string, details?: Details): ValidationIssue => ({ code, severity: 'error', message, ...details })
const warning = (code: ValidationCode, message: string, details?: Details): ValidationIssue => ({ code, severity: 'warning', message, ...details })

const isSize = (um: number) => Number.isSafeInteger(um) && um > 0
const isAmount = (value: number) => Number.isSafeInteger(value) && value >= 0

export function usedSpeciesIds({ strips }: CuttingBoardDesignV1): SpeciesId[] {
  return [...new Set(strips.map((strip) => strip.speciesId))]
}

/** Imported designs can lack an entry the type promises. */
export function stockFor(design: CuttingBoardDesignV1, speciesId: SpeciesId): SpeciesStock | undefined {
  return design.stockBySpecies[speciesId]
}

function dimensionIssues(design: CuttingBoardDesignV1): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  if (!isSize(design.finishedLengthUm)) {
    issues.push(error('invalid-dimension', 'Board length is not a valid size. Enter a length greater than 0.'))
  }
  if (!isSize(design.finishedThicknessUm)) {
    issues.push(error('invalid-dimension', 'Board thickness is not a valid size. Enter a thickness greater than 0.'))
  }
  for (const key of ['kerfUm', 'jointingUm', 'flatteningUm', 'endTrimUm'] as const) {
    if (!isAmount(design.allowances[key])) {
      issues.push(error('invalid-allowance', `${ALLOWANCE_INFO[key].label} is not a valid size. Enter 0 or more.`))
    }
  }
  return issues
}

function stripIssues({ strips }: CuttingBoardDesignV1): ValidationIssue[] {
  if (strips.length === 0) return [error('no-strips', 'The board has no strips. Add a strip.')]
  return strips.flatMap((strip, index) =>
    isSize(strip.widthUm)
      ? []
      : [error('invalid-dimension', `Strip ${index + 1} width is not a valid size. Enter a width greater than 0.`, { stripIds: [strip.id] })],
  )
}

/** Stock problems for one species. `strips` are its strips with their 1-based positions on the board. */
function stockIssues(design: CuttingBoardDesignV1, speciesId: SpeciesId, strips: (StripGeometry & { position: number })[]): ValidationIssue[] {
  const name = speciesName(speciesId)
  const size = (um: number) => formatMeasurement(um, design.unit)
  const stock = stockFor(design, speciesId)

  if (!stock) return [error('missing-stock', `No ${name} stock is set. Enter the ${name} stock size.`, { speciesId })]
  if (![stock.lengthUm, stock.widthUm, stock.thicknessUm].every(isSize) || !isAmount(stock.priceCents ?? 0)) {
    return [error('invalid-stock', `${name} stock is not valid. Enter a length, width and thickness greater than 0, and a price of 0 or more.`, { speciesId })]
  }

  const issues: ValidationIssue[] = []
  const stripIds = strips.map((strip) => strip.stripId)
  const thick = strips.filter((strip) => strip.exact.requiredStockThickness > toEighthUm(stock.thicknessUm))

  if (design.grain === 'face') {
    if (thick.length) {
      issues.push(error(
        'stock-thickness',
        `${name} stock is ${size(stock.thicknessUm)} thick, but this face-grain board needs ${size(thick[0]!.requiredStockThicknessUm)} rough thickness. Increase ${name} stock thickness or reduce board thickness.`,
        { speciesId, stripIds },
      ))
    }
  } else {
    for (const strip of thick) {
      issues.push(error(
        'stock-thickness',
        `Strip ${strip.position} (${name}, ${size(strip.finishedWidthUm)} wide) needs ${size(strip.requiredStockThicknessUm)} thick stock, but ${name} stock is ${size(stock.thicknessUm)} thick. Narrow the strip or increase ${name} stock thickness.`,
        { speciesId, stripIds: [strip.stripId] },
      ))
    }
  }

  const { roughLengthUm: lengthUm, exact } = strips[0]!
  if (exact.roughLength > toEighthUm(stock.lengthUm)) {
    issues.push(error(
      'strip-too-long',
      `Rough strips are ${size(lengthUm)} long, but ${name} stock is ${size(stock.lengthUm)} long. Shorten the board or use longer ${name} stock.`,
      { speciesId, stripIds },
    ))
  }

  const wide = strips.filter((strip) => strip.exact.ripWidth > toEighthUm(stock.widthUm))
  if (design.grain === 'face') {
    for (const strip of wide) {
      issues.push(error(
        'strip-too-wide',
        `Strip ${strip.position} needs a ${size(strip.ripWidthUm)} rip, but ${name} stock is ${size(stock.widthUm)} wide. Narrow the strip or use wider ${name} stock.`,
        { speciesId, stripIds: [strip.stripId] },
      ))
    }
  } else if (wide.length) {
    issues.push(error(
      'strip-too-wide',
      `This edge-grain board needs ${size(wide[0]!.ripWidthUm)} rips, but ${name} stock is ${size(stock.widthUm)} wide. Reduce board thickness or use wider ${name} stock.`,
      { speciesId, stripIds },
    ))
  }

  return issues
}

function safetyWarnings(design: CuttingBoardDesignV1, strips: StripGeometry[]): ValidationIssue[] {
  const size = (um: number) => formatMeasurement(um, design.unit)
  const issues: ValidationIssue[] = []
  const lengthUm = roughLengthUm(design)

  if (lengthUm < SHORT_PIECE_UM) {
    issues.push(warning(
      'short-piece',
      `Rough strips are ${size(lengthUm)} long. Pieces under ${size(SHORT_PIECE_UM)} are unsafe to feed through a benchtop planer or jointer without a sled.`,
    ))
  }

  const narrow = strips.filter((strip) => isSize(strip.finishedWidthUm) && strip.ripWidthUm < NARROW_RIP_UM)
  if (narrow.length) {
    issues.push(warning(
      'narrow-rip',
      `Some rips are narrower than ${size(NARROW_RIP_UM)}. Use a push block and a sacrificial zero-clearance fence on the table saw.`,
      { stripIds: narrow.map((strip) => strip.stripId) },
    ))
  }

  return issues
}

function unpricedWarnings(design: CuttingBoardDesignV1): ValidationIssue[] {
  const unpriced = usedSpeciesIds(design).filter((speciesId) => !stockFor(design, speciesId)?.priceCents)
  if (!unpriced.length) return []
  return [warning('unpriced-stock', `Price not set for ${unpriced.map(speciesName).join(', ')}. Add a stock price to include it in the cost estimate.`)]
}

export function validateBoard(design: CuttingBoardDesignV1): BoardValidation {
  const dimensions = dimensionIssues(design)
  const issues = [...dimensions, ...stripIssues(design)]
  const strips = boardGeometry(design).map((strip, index) => ({ ...strip, position: index + 1 }))

  // Strip sizes mean nothing until the board dimensions and allowances are valid.
  if (!dimensions.length) {
    const sized = strips.filter((strip) => isSize(strip.finishedWidthUm))
    for (const speciesId of usedSpeciesIds(design)) {
      const own = sized.filter((strip) => strip.speciesId === speciesId)
      if (own.length) issues.push(...stockIssues(design, speciesId, own))
    }
    if (strips.length) issues.push(...safetyWarnings(design, strips))
  }
  issues.push(...unpricedWarnings(design))

  if (issues.some((issue) => issue.severity === 'error')) return { issues, layout: null }

  const layout = planBoardStockLayout({
    kerfUm: design.allowances.kerfUm,
    species: usedSpeciesIds(design).map((speciesId) => ({
      speciesId,
      stock: stockFor(design, speciesId)!,
      strips: strips
        .filter((strip) => strip.speciesId === speciesId)
        .map(({ exact }) => ({
          lengthEighths: exact.roughLength,
          ripWidthEighths: exact.ripWidth,
          millThicknessEighths: exact.requiredStockThickness,
        })),
    })),
  })

  for (const { speciesId, verification } of layout.species) {
    if (verification.valid) continue
    const id = speciesId as SpeciesId
    issues.push(error(
      'layout-failed',
      `The ${speciesName(id)} strips could not be laid out on the stock. Check the ${speciesName(id)} stock size and the saw kerf, then try fewer or smaller strips.`,
      { speciesId: id },
    ))
  }

  return { issues, layout }
}
