// Exact fits and overages: stored um values are rounded, so fits are judged on the sizes they stand for.
import { describe, expect, it } from 'vitest'
import { DEFAULT_ALLOWANCES } from '../shared/allowances'
import { DEFAULT_STOCK, SPECIES } from '../shared/species'
import { toEighthUm, umFromInches } from '../shared/units'
import { planBoardStockLayout } from './cutlist-adapter'
import { boardGeometry } from './geometry'
import { generateBoardRecipe } from './recipe'
import type { CuttingBoardDesignV1, SpeciesId, SpeciesStock } from './types'

/** A size in 64ths of an inch, as it is stored. */
const in64 = (count: number) => umFromInches(count / 64)
/** A size in 32nds of an inch, as it is stored. */
const in32 = (count: number) => in64(count * 2)

function board(count: number, widthUm: number, stock: Partial<SpeciesStock>, overrides: Partial<CuttingBoardDesignV1> = {}): CuttingBoardDesignV1 {
  return {
    id: 'design',
    name: 'Fit board',
    grain: 'face',
    unit: 'in',
    finishedLengthUm: umFromInches(18),
    finishedThicknessUm: umFromInches(1.25),
    strips: Array.from({ length: count }, (_, index) => ({ id: `s${index}`, speciesId: 'maple', widthUm })),
    allowances: { ...DEFAULT_ALLOWANCES },
    stockBySpecies: Object.fromEntries(SPECIES.map(({ id }) => [id, { ...DEFAULT_STOCK, ...stock }])) as Record<SpeciesId, SpeciesStock>,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

/** The layout on its own, without the checks validation makes first. */
function layoutOf(design: CuttingBoardDesignV1) {
  return planBoardStockLayout({
    kerfUm: design.allowances.kerfUm,
    species: [{
      speciesId: 'maple',
      stock: design.stockBySpecies.maple,
      strips: boardGeometry(design).map(({ exact }) => ({
        lengthEighths: exact.roughLength,
        ripWidthEighths: exact.ripWidth,
        millThicknessEighths: exact.requiredStockThickness,
      })),
    }],
  })
}

function expectBoards(design: CuttingBoardDesignV1, boards: number) {
  const recipe = generateBoardRecipe(design)
  expect(recipe.errors).toEqual([])
  expect(recipe.summary.boardsRequired).toBe(boards)
  const layout = layoutOf(design)
  expect(layout.valid).toBe(true)
  expect(layout.species[0]!.plans).toHaveLength(boards)
}

describe('toEighthUm', () => {
  it('recovers every 1/64" size from its stored um', () => {
    for (let count = 1; count <= 120 * 64; count++) expect(toEighthUm(in64(count))).toBe(count * 3175)
  })

  it('keeps metric sizes exact', () => {
    for (let tenths = 1; tenths <= 30_000; tenths++) expect(toEighthUm(tenths * 100)).toBe(tenths * 800)
  })

  it('leaves a value more than 0.5 um from a 1/64" size alone', () => {
    expect(toEighthUm(398)).toBe(398 * 8)
    expect(toEighthUm(397)).toBe(3175)
  })
})

// 17/32" strips, 5/32" kerf and 1 1/32" end trim all round up when stored.
const COUNTS = [40, 52, 60]
const STRIP = in32(17)
const KERF = in32(5)

describe.each(COUNTS)('%i strips that exactly fill one board', (count) => {
  const rip = STRIP + DEFAULT_ALLOWANCES.jointingUm
  const roughLength = umFromInches(19)

  it('across its width', () => {
    // 19/32" rips with a 5/32" kerf between them.
    const fill = count * 24 - 5
    const allowances = { ...DEFAULT_ALLOWANCES, kerfUm: KERF }
    expectBoards(board(count, STRIP, { widthUm: in32(fill), lengthUm: roughLength }, { allowances }), 1)
    expectBoards(board(count, STRIP, { widthUm: in64(fill * 2 - 1), lengthUm: roughLength }, { allowances }), 2)
  })

  it('along its length', () => {
    // 3 1/32" finished plus 1 1/32" end trim: 130/32" pieces with a 5/32" kerf between them.
    const fill = count * 135 - 5
    const design = (lengthUm: number) => board(count, STRIP, { widthUm: rip, lengthUm }, {
      finishedLengthUm: in32(97),
      allowances: { ...DEFAULT_ALLOWANCES, kerfUm: KERF, endTrimUm: in32(33) },
    })
    expectBoards(design(in32(fill)), 1)
    expectBoards(design(in64(fill * 2 - 1)), 2)
  })

  it('across its width with the default kerf', () => {
    // 19/32" rips with a 1/8" kerf between them.
    expectBoards(board(count, STRIP, { widthUm: in32(count * 23 - 4), lengthUm: roughLength }), 1)
  })

  it('has the true finished and rough width', () => {
    const { summary } = generateBoardRecipe(board(count, STRIP, { widthUm: in32(count * 23 - 4) }))
    expect(summary.finishedWidthUm).toBe(in32(count * 17))
    expect(summary.roughWidthUm).toBe(in32(count * 19))
  })
})

describe('overages', () => {
  const metric = { widthUm: 150_000, lengthUm: 1_200_000, thicknessUm: 32_000 }
  const single = (design: Partial<CuttingBoardDesignV1>, widthUm = 30_000, stock: Partial<SpeciesStock> = metric) =>
    board(1, widthUm, stock, { unit: 'mm', finishedLengthUm: 450_000, finishedThicknessUm: 28_000, ...design })
  const inches = { widthUm: umFromInches(6), lengthUm: umFromInches(48), thicknessUm: umFromInches(1.5) }

  // Default jointing is 1588 um, flattening 3175 um and end trim 25,400 um.
  it.each([
    ['width by 1/64"', single({}, in64(6 * 64 - 4 + 1), inches), 'strip-too-wide'],
    ['width by 1 um', single({}, 150_000 - 1588 + 1), 'strip-too-wide'],
    ['width by 25 um', single({}, 150_000 - 1588 + 25), 'strip-too-wide'],
    ['width by 26 um', single({}, 150_000 - 1588 + 26), 'strip-too-wide'],
    ['length by 1/64"', single({ finishedLengthUm: in64(47 * 64 + 1) }, in64(64), inches), 'strip-too-long'],
    ['length by 1 um', single({ finishedLengthUm: 1_200_000 - 25_400 + 1 }), 'strip-too-long'],
    ['length by 26 um', single({ finishedLengthUm: 1_200_000 - 25_400 + 26 }), 'strip-too-long'],
    ['face thickness by 1 um', single({ finishedThicknessUm: 32_000 - 3175 + 1 }), 'stock-thickness'],
    ['edge thickness by 26 um', single({ grain: 'edge' }, 32_000 - 1588 + 26), 'stock-thickness'],
  ])('rejects a %s overage', (_name, design, code) => {
    expect(generateBoardRecipe(design).errors.map((issue) => issue.code)).toEqual([code])
    // Thickness does not take part in the layout.
    if (code !== 'stock-thickness') expect(layoutOf(design).valid).toBe(false)
  })

  it.each([
    ['inch width', single({}, in64(6 * 64 - 4), inches)],
    ['inch length', single({ finishedLengthUm: umFromInches(47) }, in64(64), inches)],
    ['metric width', single({}, 150_000 - 1588)],
    ['metric length', single({ finishedLengthUm: 1_200_000 - 25_400 })],
  ])('accepts an exact %s', (_name, design) => {
    expectBoards(design, 1)
  })
})
