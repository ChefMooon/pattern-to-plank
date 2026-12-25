import { umFromInches, verifySheetPlan } from '@chefmooon/cutlist-core'
import { describe, expect, it, vi } from 'vitest'
import { toEighthUm } from '../shared/units'
import { planBoardStockLayout, type BoardStockLayout, type LumberStock, type SpeciesLayoutInput } from './cutlist-adapter'

vi.mock('@chefmooon/cutlist-core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@chefmooon/cutlist-core')>()
  return { ...actual, verifySheetPlan: vi.fn(actual.verifySheetPlan) }
})

// Default allowances and stock, in inches.
const KERF = 1 / 8
const JOINTING = 1 / 16
const FLATTENING = 1 / 8
const END_TRIM = 1
const STOCK = { length: 48, width: 6, thickness: 1.5 }

type Strip = { species: string; width: number }

type Board = {
  grain: 'face' | 'edge'
  length: number
  width: number
  thickness: number
  strips: Strip[]
}

/** `widths` lists [count, finished width] pairs; species are dealt out in turn. */
function makeStrips(species: string[], widths: [number, number][]): Strip[] {
  return widths
    .flatMap(([count, width]) => Array<number>(count).fill(width))
    .map((width, index) => ({ species: species[index % species.length]!, width }))
}

const boardA: Board = {
  grain: 'edge',
  length: 18,
  width: 12.5,
  thickness: 1.5,
  strips: makeStrips(['walnut', 'maple', 'cherry'], [[7, 1 + 3 / 8], [2, 1 + 7 / 16]]),
}

const boardB: Board = {
  grain: 'face',
  length: 22,
  width: 16,
  thickness: 1.25,
  strips: makeStrips(['walnut', 'maple', 'cherry', 'white-oak'], [[11, 1 / 2], [6, 5 / 8], [5, 3 / 4], [2, 1 + 1 / 2]]),
}

const boardC: Board = {
  grain: 'edge',
  length: 24,
  width: 18,
  thickness: 1.5,
  strips: makeStrips(['walnut', 'maple'], [[24, 3 / 8], [10, 1 / 2], [4, 5 / 8], [2, 3 / 4]]),
}

function toInput(board: Board, prices: Record<string, number | null> = {}): SpeciesLayoutInput[] {
  const stock: LumberStock = {
    lengthUm: umFromInches(STOCK.length),
    widthUm: umFromInches(STOCK.width),
    thicknessUm: umFromInches(STOCK.thickness),
  }
  return [...new Set(board.strips.map((strip) => strip.species))].map((speciesId) => ({
    speciesId,
    stock: { ...stock, priceCents: prices[speciesId] },
    strips: board.strips
      .filter((strip) => strip.species === speciesId)
      .map((strip) => ({
        lengthEighths: toEighthUm(umFromInches(board.length + END_TRIM)),
        ripWidthEighths: toEighthUm(umFromInches(board.grain === 'face' ? strip.width + JOINTING : board.thickness + FLATTENING)),
        millThicknessEighths: toEighthUm(umFromInches(board.grain === 'face' ? board.thickness + FLATTENING : strip.width + JOINTING)),
      })),
  }))
}

function plan(species: SpeciesLayoutInput[]): BoardStockLayout {
  return planBoardStockLayout({ species, kerfUm: umFromInches(KERF) })
}

function expectValidLayout(layout: BoardStockLayout, species: SpeciesLayoutInput[]) {
  expect(layout.errors).toEqual([])
  expect(layout.warnings).toEqual([])
  expect(layout.valid).toBe(true)
  for (const [index, result] of layout.species.entries()) {
    expect(result.verification).toMatchObject({ valid: true, optimizerValid: true, independentValid: true })
    expect(result.verification.errors.filter((error) => error.code === 'grain-lock-violated')).toEqual([])

    const placements = result.plans.flatMap((stockPlan) => stockPlan.placements)
    expect(placements.filter((placement) => placement.rotated !== false)).toEqual([])
    expect(placements).toHaveLength(species[index]!.strips.length)
    const sizes = placements.map((placement) => `${placement.rect.height}x${placement.rect.width}`)
    expect(sizes.sort()).toEqual(species[index]!.strips.map((strip) => `${strip.lengthEighths / 8}x${strip.ripWidthEighths / 8}`).sort())
  }
}

const boardCounts = (layout: BoardStockLayout) => Object.fromEntries(layout.species.map((result) => [result.speciesId, result.plans.length]))

function keysOf(value: unknown): string[] {
  if (value === null || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([key, child]) => [key, ...keysOf(child)])
}

describe('fixtures', () => {
  it.each([
    ['A', boardA, 9, 3],
    ['B', boardB, 24, 4],
    ['C', boardC, 40, 2],
  ])('board %s has the stated strips and is buildable from its stock', (_name, board, stripCount, speciesCount) => {
    expect(board.strips).toHaveLength(stripCount)
    expect(new Set(board.strips.map((strip) => strip.species)).size).toBe(speciesCount)
    expect(board.strips.reduce((sum, strip) => sum + strip.width, 0)).toBe(board.width)
    const required = board.grain === 'face'
      ? [board.thickness + FLATTENING]
      : board.strips.map((strip) => strip.width + JOINTING)
    expect(Math.max(...required)).toBeLessThanOrEqual(STOCK.thickness)
  })
})

describe('cutlist proof', () => {
  it.each([
    ['A: 9-strip edge grain', boardA, { walnut: 1, maple: 2, cherry: 2 }],
    ['B: 24-strip face grain', boardB, { walnut: 1, maple: 1, cherry: 1, 'white-oak': 1 }],
    ['C: 40-strip edge grain', boardC, { walnut: 8, maple: 8 }],
  ])('lays out board %s', (_name, board, expectedBoards) => {
    const species = toInput(board)
    const layout = plan(species)

    expectValidLayout(layout, species)
    expect(boardCounts(layout)).toEqual(expectedBoards)
  })

  it('groups identical strips of one thickness into one grain-locked part', () => {
    const layout = plan(toInput(boardA))
    const part = (quantity: number, finishedWidth: number) => ({
      id: expect.any(String),
      length: umFromInches(19),
      width: umFromInches(1.625),
      quantity,
      grainLocked: true,
      millThicknessUm: umFromInches(finishedWidth + JOINTING),
    })

    expect(layout.species.map((result) => result.parts)).toEqual([
      [part(3, 1 + 3 / 8)],
      [part(2, 1 + 3 / 8), part(1, 1 + 7 / 16)],
      [part(2, 1 + 3 / 8), part(1, 1 + 7 / 16)],
    ])
  })

  it('D: plans unpriced stock without exposing a price', () => {
    const species = toInput(boardA, { walnut: null, maple: 0 })
    const layout = plan(species)

    expectValidLayout(layout, species)
    expect(layout.hasUnpricedStock).toBe(true)
    expect(layout.unpricedSpeciesIds).toEqual(['walnut', 'maple', 'cherry'])
    expect(layout.estimatedCostCents).toBeNull()
    for (const result of layout.species) {
      expect(result.isPriced).toBe(false)
      expect(result.estimatedCostCents).toBeNull()
    }
    expect(keysOf(layout).filter((key) => /^(price|priceCents|cost|totalCost)$/.test(key))).toEqual([])
  })

  it('E: totals only the priced species and flags the unpriced one', () => {
    const species = toInput(boardA, { walnut: 4200, maple: 2500 })
    const layout = plan(species)

    expectValidLayout(layout, species)
    expect(layout.species.map((result) => [result.speciesId, result.isPriced, result.estimatedCostCents])).toEqual([
      ['walnut', true, 4200],
      ['maple', true, 5000],
      ['cherry', false, null],
    ])
    expect(layout.estimatedCostCents).toBe(9200)
    expect(layout.hasUnpricedStock).toBe(true)
    expect(layout.unpricedSpeciesIds).toEqual(['cherry'])
  })

  it('multiplies the price by the boards used', () => {
    const layout = plan(toInput(boardC, { walnut: 1000, maple: 300 }))

    expect(layout.estimatedCostCents).toBe(8 * 1000 + 8 * 300)
    expect(layout.hasUnpricedStock).toBe(false)
  })

  it.each([
    ['wider than the stock, though it would fit rotated', { lengthEighths: toEighthUm(umFromInches(5)), ripWidthEighths: toEighthUm(umFromInches(8)) }],
    ['longer than the stock', { lengthEighths: toEighthUm(umFromInches(50)), ripWidthEighths: toEighthUm(umFromInches(2)) }],
  ])('F: rejects a strip %s', (_name, strip) => {
    const [walnut] = toInput(boardA)
    const layout = plan([{ ...walnut!, strips: [{ ...strip, millThicknessEighths: toEighthUm(umFromInches(STOCK.thickness)) }] }])

    expect(layout.valid).toBe(false)
    expect(layout.species[0]!.verification.valid).toBe(false)
    expect(layout.species[0]!.plans).toEqual([])
    expect(layout.warnings.map((warning) => warning.code)).toContain('oversize')
    expect(layout.errors.map((error) => error.code)).toContain('part-quantity-mismatch')
  })

  it('does not verify a negative price as valid, and treats 0 as unpriced', () => {
    const [walnut, maple] = toInput(boardA, { walnut: -100, maple: 0 })
    const negative = plan([walnut!])
    const zero = plan([maple!])

    expect(negative.valid).toBe(false)
    expect(negative.species[0]!.verification.valid).toBe(false)
    expect(zero.valid).toBe(true)
    expect(zero.species[0]).toMatchObject({ isPriced: false, estimatedCostCents: null })
    expect(zero.unpricedSpeciesIds).toEqual(['maple'])
  })

  it('reports a failure found only by the independent verification', () => {
    vi.mocked(verifySheetPlan).mockReturnValueOnce({
      valid: false,
      errors: [{ code: 'placements-overlap', message: 'Sheet placements overlap' }],
    })
    const [walnut] = toInput(boardA)
    const layout = plan([walnut!])

    expect(layout.valid).toBe(false)
    expect(layout.species[0]!.verification).toMatchObject({ optimizerValid: true, independentValid: false })
    expect(layout.errors.map((error) => error.code)).toEqual(['placements-overlap'])
  })
})

// Vitest copies process env into import.meta.env; the app tsconfig has no Node types.
describe.runIf(import.meta.env['CUTLIST_BENCH'] === '1')('cutlist benchmark', () => {
  it.each([
    ['A', boardA, 100, undefined],
    ['B', boardB, 200, 500],
    ['C', boardC, 500, 1000],
  ])('times board %s', (name, board, targetMs, limitMs) => {
    const species = toInput(board)
    plan(species)
    const times = Array.from({ length: 5 }, () => {
      const start = performance.now()
      plan(species)
      return performance.now() - start
    })
    const median = times.sort((a, b) => a - b)[2]!
    console.log(`cutlist board ${name}: median ${median.toFixed(2)} ms (target ${targetMs} ms)`)

    if (limitMs !== undefined) expect(median).toBeLessThanOrEqual(limitMs)
  }, 60_000)
})
