import { verifySheetPlan } from '@chefmooon/cutlist-core'
import { describe, expect, it, vi } from 'vitest'
import { ALLOWANCE_INFO, DEFAULT_ALLOWANCES } from '../shared/allowances'
import { DEFAULT_STOCK, SPECIES } from '../shared/species'
import { formatMeasurement, umFromInches, umFromMillimeters } from '../shared/units'
import { generateBoardRecipe } from './recipe'
import type { CuttingBoardDesignV1, SpeciesId, SpeciesStock } from './types'
import { validateBoard } from './validation'

vi.mock('@chefmooon/cutlist-core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@chefmooon/cutlist-core')>()
  return { ...actual, optimizeSheets: vi.fn(actual.optimizeSheets), verifySheetPlan: vi.fn(actual.verifySheetPlan) }
})

const stockFor = (stock: Partial<SpeciesStock> = {}) =>
  Object.fromEntries(SPECIES.map(({ id }) => [id, { ...DEFAULT_STOCK, ...stock }])) as Record<SpeciesId, SpeciesStock>

/** `strips` lists [species, finished width in um]. */
function makeDesign(strips: [SpeciesId, number][], overrides: Partial<CuttingBoardDesignV1> = {}): CuttingBoardDesignV1 {
  return {
    id: 'board-1',
    name: 'Test board',
    grain: 'face',
    unit: 'in',
    finishedLengthUm: umFromInches(18),
    finishedThicknessUm: umFromInches(1.25),
    strips: strips.map(([speciesId, widthUm], index) => ({ id: `s${index + 1}`, speciesId, widthUm })),
    allowances: { ...DEFAULT_ALLOWANCES },
    stockBySpecies: stockFor(),
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const times = (count: number, speciesId: SpeciesId, widthUm: number) => Array.from({ length: count }, (): [SpeciesId, number] => [speciesId, widthUm])

/** Worked example 1: inches, face grain. */
const example1 = () => makeDesign([...times(4, 'maple', umFromInches(2)), ...times(2, 'walnut', umFromInches(1.5))])

/** Worked example 2: millimetres, edge grain. */
const example2 = () => makeDesign([...times(6, 'walnut', 25_000), ...times(4, 'maple', 20_000)], {
  grain: 'edge',
  unit: 'mm',
  finishedLengthUm: umFromMillimeters(450),
  finishedThicknessUm: umFromMillimeters(38),
  allowances: { kerfUm: 3000, jointingUm: 1500, flatteningUm: 3000, endTrimUm: 25_000, offsetUm: 0 },
  stockBySpecies: stockFor({ widthUm: 150_000, lengthUm: 1_200_000, thicknessUm: 32_000 }),
})

const codes = (issues: { code: string }[]) => issues.map((issue) => issue.code)
const stepText = (design: CuttingBoardDesignV1) => generateBoardRecipe(design).steps.map((step) => `${step.title}: ${step.text}`).join('\n')

describe('species and allowances', () => {
  it('has the eight species and the default stock', () => {
    expect(SPECIES.map((species) => [species.name, species.color, species.textColor])).toEqual([
      ['Black Walnut', '#583d2d', '#faf5ee'],
      ['Hard Maple', '#e5d2b2', '#261e14'],
      ['American Cherry', '#a25838', '#faf5ee'],
      ['White Oak', '#cbb084', '#261e14'],
      ['Purpleheart', '#61334c', '#faf5ee'],
      ['Padauk', '#993b24', '#faf5ee'],
      ['Wenge', '#382c25', '#faf5ee'],
      ['White Ash', '#dfd2b8', '#261e14'],
    ])
    expect(DEFAULT_STOCK).toEqual({ widthUm: umFromInches(6), lengthUm: umFromInches(48), thicknessUm: umFromInches(1.5), priceCents: null })
  })

  it('has the default allowances and keeps offset for end grain', () => {
    expect(DEFAULT_ALLOWANCES).toEqual({
      kerfUm: umFromInches(1 / 8),
      jointingUm: umFromInches(1 / 16),
      flatteningUm: umFromInches(1 / 8),
      endTrimUm: umFromInches(1),
      offsetUm: 0,
    })
    expect(ALLOWANCE_INFO.offsetUm.appliesTo).toEqual(['end'])
  })
})

describe('worked example 1: inches, face grain', () => {
  const recipe = generateBoardRecipe(example1())

  it('matches the hand-checked sizes', () => {
    expect(recipe.buildable).toBe(true)
    expect(recipe.errors).toEqual([])
    expect(codes(recipe.warnings)).toEqual(['unpriced-stock'])
    expect(recipe.summary).toMatchObject({
      finishedWidthUm: 279_400,
      roughLengthUm: 482_600,
      roughWidthUm: 288_925,
      roughThicknessUm: 34_925,
      stripCount: 6,
    })
    expect(recipe.stripList.map((strip) => [strip.number, strip.speciesName, strip.ripWidthUm, strip.requiredStockThicknessUm, strip.roughLengthUm])).toEqual([
      ...[1, 2, 3, 4].map((number) => [number, 'Hard Maple', 52_388, 34_925, 482_600]),
      ...[5, 6].map((number) => [number, 'Black Walnut', 39_688, 34_925, 482_600]),
    ])
  })

  it('needs one board of each species', () => {
    expect(recipe.summary).toMatchObject({ boardsRequired: 2, estimatedCostCents: null, unpricedSpeciesIds: ['maple', 'walnut'] })
    expect(recipe.materialList).toEqual([
      { speciesId: 'maple', speciesName: 'Hard Maple', stock: DEFAULT_STOCK, stripCount: 4, boardsRequired: 1, boardFeet: 3, costCents: null, millGroups: [{ thicknessUm: 34_925, boards: 1 }] },
      { speciesId: 'walnut', speciesName: 'Black Walnut', stock: DEFAULT_STOCK, stripCount: 2, boardsRequired: 1, boardFeet: 3, costCents: null, millGroups: [{ thicknessUm: 34_925, boards: 1 }] },
    ])
    expect(recipe.stockLayouts.map((layout) => [layout.speciesId, layout.plans.length, layout.verification.valid])).toEqual([
      ['maple', 1, true],
      ['walnut', 1, true],
    ])
  })

  it('writes numbered face grain steps in inches', () => {
    expect(recipe.steps.map((step) => [step.number, step.title])).toEqual([
      [1, 'Mill stock to thickness'],
      [2, 'Crosscut to rough length'],
      [3, 'Rip strips'],
      [4, 'Dry-fit and alternate grain'],
      [5, 'Glue and clamp'],
      [6, 'Flatten long-grain faces'],
      [7, 'Square the ends'],
      [8, 'Finish'],
    ])
    const text = stepText(example1())
    expect(text).toContain('1\u00A03/8" for every strip')
    expect(text).toContain('into 19" lengths')
    expect(text).toContain('1/8" of saw kerf')
    expect(text).toContain('4 × Hard Maple 2\u00A01/16" wide; 2 × Black Walnut 1\u00A09/16" wide')
    expect(text).toContain('1. Hard Maple 2", ')
    expect(text).toContain('6. Black Walnut 1\u00A01/2"')
    expect(text).toContain('1\u00A01/4" thick')
    expect(text).toContain('finished length of 18"')
    expect(text).not.toContain('Safety:')
    expect(text).not.toContain(' mm')
  })

  it('prices only the priced species', () => {
    const design = example1()
    design.stockBySpecies.maple = { ...DEFAULT_STOCK, priceCents: 2500 }
    const priced = generateBoardRecipe(design)

    expect(priced.materialList.map((material) => material.costCents)).toEqual([2500, null])
    expect(priced.summary).toMatchObject({ estimatedCostCents: 2500, unpricedSpeciesIds: ['walnut'] })
    expect(priced.warnings.map((warning) => warning.message)).toEqual([expect.stringContaining('Price not set for Black Walnut.')])
  })
})

describe('worked example 2: millimetres, edge grain', () => {
  const recipe = generateBoardRecipe(example2())

  it('matches the hand-checked sizes and boards', () => {
    expect(recipe.errors).toEqual([])
    expect(codes(recipe.warnings)).toEqual(['unpriced-stock'])
    expect(recipe.summary).toMatchObject({ finishedWidthUm: 230_000, roughLengthUm: 475_000, boardsRequired: 2 })
    expect(recipe.stripList.map((strip) => strip.ripWidthUm)).toEqual(Array(10).fill(41_000))
    expect(recipe.stripList.map((strip) => strip.requiredStockThicknessUm)).toEqual([...Array(6).fill(26_500), ...Array(4).fill(21_500)])
    expect(recipe.materialList.map((material) => [material.speciesId, material.boardsRequired])).toEqual([['walnut', 1], ['maple', 1]])
  })

  it('writes edge grain steps in millimetres', () => {
    const text = stepText(example2())
    expect(text).toContain('1 Black Walnut board to 26.5 mm; 1 Hard Maple board to 21.5 mm')
    expect(text).toContain('into 475 mm lengths')
    expect(text).toContain('6 × Black Walnut 41 mm wide')
    expect(text).toContain('Turn each strip on edge')
    expect(text).not.toContain('"')
  })

  it('blocks a walnut strip resized past the stock thickness', () => {
    const design = example2()
    design.strips[0]!.widthUm = 35_000
    const blocked = generateBoardRecipe(design)

    expect(blocked.buildable).toBe(false)
    expect(blocked.errors).toEqual([{
      code: 'stock-thickness',
      severity: 'error',
      speciesId: 'walnut',
      stripIds: ['s1'],
      message: 'Strip 1 (Black Walnut, 35 mm wide) needs 36.5 mm thick stock, but Black Walnut stock is 32 mm thick. Narrow the strip or increase Black Walnut stock thickness.',
    }])
  })
})

describe('mixed widths in one species', () => {
  const inches = umFromInches

  /** A stock board is planed once, to the thickness of its strips or at most 0.05 mm more. */
  function expectOneThicknessPerBoard(recipe: ReturnType<typeof generateBoardRecipe>) {
    const placed: string[] = []
    for (const layout of recipe.stockLayouts) {
      expect(layout.verification.valid).toBe(true)
      for (const plan of layout.plans) {
        for (const { partId } of plan.placements) {
          expect(layout.parts.find((part) => part.id === partId)!.millThicknessUm).toBe(plan.millThicknessUm)
          placed.push(`${layout.speciesId} ${plan.millThicknessUm}`)
        }
      }
    }
    const listed = recipe.stripList.map((strip) => `${strip.speciesId} ${strip.millThicknessUm}`)
    expect(placed.sort()).toEqual(listed.sort())
    for (const { millThicknessUm, requiredStockThicknessUm } of recipe.stripList) {
      expect(millThicknessUm - requiredStockThicknessUm).toBeGreaterThanOrEqual(0)
      expect(millThicknessUm - requiredStockThicknessUm).toBeLessThanOrEqual(50)
    }
  }

  const edgeInches = () => makeDesign(
    [['walnut', inches(1.5)], ['maple', inches(1.25)], ['walnut', inches(1.25)], ['maple', inches(1.25)], ['walnut', inches(1.5)]],
    {
      grain: 'edge',
      finishedThicknessUm: inches(1.5),
      stockBySpecies: stockFor({ thicknessUm: inches(1.75) }),
    },
  )

  it('buys separate boards for each thickness, though the strips would share one', () => {
    const design = edgeInches()
    design.stockBySpecies.walnut.priceCents = 3000
    design.stockBySpecies.maple.priceCents = 1000
    const recipe = generateBoardRecipe(design)

    expect(recipe.errors).toEqual([])
    expectOneThicknessPerBoard(recipe)
    // Three 1 5/8" rips fit across one 6" board; two thicknesses of walnut still take two boards.
    expect(recipe.materialList.map(({ speciesId, stripCount, boardsRequired, boardFeet, costCents, millGroups }) =>
      ({ speciesId, stripCount, boardsRequired, boardFeet, costCents, millGroups }))).toEqual([
      {
        speciesId: 'walnut', stripCount: 3, boardsRequired: 2, boardFeet: 7, costCents: 6000,
        millGroups: [{ thicknessUm: inches(1 + 9 / 16), boards: 1 }, { thicknessUm: inches(1 + 5 / 16), boards: 1 }],
      },
      {
        speciesId: 'maple', stripCount: 2, boardsRequired: 1, boardFeet: 3.5, costCents: 1000,
        millGroups: [{ thicknessUm: inches(1 + 5 / 16), boards: 1 }],
      },
    ])
    expect(recipe.summary).toMatchObject({ boardsRequired: 3, estimatedCostCents: 7000 })
  })

  it('lists boards, not strips, to mill at each thickness in inches', () => {
    expect(stepText(edgeInches())).toContain(
      'so strips of different widths come from different boards: 1 Black Walnut board to 1\u00A09/16"; 1 Black Walnut board to 1\u00A05/16"; 1 Hard Maple board to 1\u00A05/16".',
    )
  })

  it('counts every board of a thickness that needs more than one', () => {
    const recipe = generateBoardRecipe(makeDesign([...times(7, 'walnut', inches(1.5)), ['walnut', inches(1.25)]], {
      grain: 'edge',
      finishedThicknessUm: inches(1.5),
      stockBySpecies: stockFor({ thicknessUm: inches(1.75), priceCents: 500 }),
    }))

    expectOneThicknessPerBoard(recipe)
    expect(recipe.materialList[0]!.millGroups).toEqual([{ thicknessUm: inches(1 + 9 / 16), boards: 2 }, { thicknessUm: inches(1 + 5 / 16), boards: 1 }])
    expect(recipe.summary).toMatchObject({ boardsRequired: 3, estimatedCostCents: 1500 })
    expect(stepText(makeDesign(times(7, 'walnut', inches(1.5)), {
      grain: 'edge',
      finishedThicknessUm: inches(1.5),
      stockBySpecies: stockFor({ thicknessUm: inches(1.75) }),
    }))).toContain('2 Black Walnut boards to 1\u00A09/16"')
  })

  it('does the same in millimetres', () => {
    const design = example2()
    design.strips[1]!.widthUm = umFromMillimeters(20)
    const recipe = generateBoardRecipe(design)

    expect(recipe.errors).toEqual([])
    expectOneThicknessPerBoard(recipe)
    expect(recipe.materialList.map((material) => [material.speciesId, material.boardsRequired, material.millGroups])).toEqual([
      ['walnut', 2, [{ thicknessUm: 26_500, boards: 1 }, { thicknessUm: 21_500, boards: 1 }]],
      ['maple', 1, [{ thicknessUm: 21_500, boards: 1 }]],
    ])
    expect(recipe.summary.boardsRequired).toBe(3)
    expect(stepText(design)).toContain('1 Black Walnut board to 26.5 mm; 1 Black Walnut board to 21.5 mm; 1 Hard Maple board to 21.5 mm.')
  })

  it('shares a board between inch and metric widths that are listed at one thickness', () => {
    // 13/64" is stored as 5159 um and 5.16 mm as 5160 um; with 7/64" jointing both are listed at 7938 um.
    const recipe = generateBoardRecipe(makeDesign([['walnut', inches(13 / 64)], ['walnut', umFromMillimeters(5.16)], ['walnut', inches(13 / 64)]], {
      grain: 'edge',
      allowances: { ...DEFAULT_ALLOWANCES, jointingUm: inches(7 / 64) },
    }))

    expect(recipe.errors).toEqual([])
    expect(recipe.stripList.map((strip) => strip.requiredStockThicknessUm)).toEqual([7938, 7938, 7938])
    expect(recipe.materialList[0]).toMatchObject({ boardsRequired: 1, millGroups: [{ thicknessUm: 7938, boards: 1 }] })
    expect(recipe.stockLayouts[0]!.parts.map((part) => part.quantity)).toEqual([3])
  })

  /** Edge-grain maple on 1 3/4" stock; jointing adds 1/16" to each width. */
  const mapleEdge = (widthsUm: number[], unit: 'in' | 'mm' = 'mm') => makeDesign(widthsUm.map((um): [SpeciesId, number] => ['maple', um]), {
    grain: 'edge',
    unit,
    finishedThicknessUm: inches(1.5),
    stockBySpecies: stockFor({ thicknessUm: inches(1.75), priceCents: 1000 }),
  })

  it('cuts 31.8 mm and 1 1/4" strips from one board, planed to the thicker size', () => {
    const widths = [inches(1.25), umFromMillimeters(31.8), inches(1.25)]
    const recipe = generateBoardRecipe(mapleEdge(widths))

    expect(recipe.errors).toEqual([])
    expectOneThicknessPerBoard(recipe)
    expect(recipe.stripList.map((strip) => strip.requiredStockThicknessUm)).toEqual([33_338, 33_388, 33_338])
    expect(recipe.stripList.map((strip) => strip.millThicknessUm)).toEqual([33_388, 33_388, 33_388])
    expect(recipe.materialList[0]).toMatchObject({ boardsRequired: 1, boardFeet: 3.5, costCents: 1000, millGroups: [{ thicknessUm: 33_388, boards: 1 }] })
    expect(recipe.summary).toMatchObject({ boardsRequired: 1, estimatedCostCents: 1000 })
    expect(stepText(mapleEdge(widths))).toContain(
      'different boards, except that widths within 0.05 mm share a board planed to the thicker size (jointing removes the difference): 1 Hard Maple board to 33.4 mm.',
    )
    expect(stepText(mapleEdge(widths, 'in'))).toContain('widths within 0.05 mm (0.002") share a board')
    expect(stepText(mapleEdge(widths, 'in'))).toContain('1 Hard Maple board to 1\u00A05/16".')
  })

  it('does not mention the shared thickness when no strip is planed thicker than it needs', () => {
    expect(stepText(mapleEdge([inches(1.25), inches(1.5)]))).not.toContain('0.05 mm')
  })

  const [w317, w3175, w318] = [31_700, inches(1.25), 31_800]

  it.each([
    [[w317, w3175, w318]],
    [[w318, w3175, w317]],
    [[w3175, w317, w318]],
    [[w317, w318, w3175]],
  ])('does not chain the tolerance across %j', (widths) => {
    const recipe = generateBoardRecipe(mapleEdge(widths))

    expect(recipe.errors).toEqual([])
    expectOneThicknessPerBoard(recipe)
    // 31.7 is within 0.05 mm of 1 1/4" but not of the 31.8 board that 1 1/4" is cut from.
    expect(recipe.stripList.map((strip) => [strip.finishedWidthUm, strip.millThicknessUm])).toEqual(
      widths.map((width) => [width, width === w317 ? 33_288 : 33_388]),
    )
    expect(recipe.materialList[0]).toMatchObject({ boardsRequired: 2, costCents: 2000 })
  })

  it('shares a board at 0.05 mm apart but not at 0.051 mm', () => {
    expect(generateBoardRecipe(mapleEdge([31_750, 31_800])).summary.boardsRequired).toBe(1)
    expect(generateBoardRecipe(mapleEdge([31_749, 31_800])).summary.boardsRequired).toBe(2)
  })

  it.each([
    [[2.5, 1.25, 1, 2], 1],
    [[1.25, 1.25, 2, 2.5], 1],
    [[1.75, 1.75, 1.5, 1, 2.5], 1],
    // 13 7/16" of rips and kerf: more than the two rows of one board hold.
    [[2.5, 2.5, 2.5, 2.5, 2.5], 2],
  ])('packs face-grain widths %j on the same boards in any order', (widths, boards) => {
    for (const order of [widths, widths.toReversed(), widths.toSorted((a, b) => a - b)]) {
      const { summary } = generateBoardRecipe(makeDesign(order.map((width): [SpeciesId, number] => ['maple', inches(width)])))
      expect(summary.boardsRequired).toBe(boards)
    }
  })

  it('shares boards between widths in face grain, where every strip is one thickness', () => {
    const recipe = generateBoardRecipe(makeDesign([['walnut', inches(2)], ['walnut', inches(1)], ['walnut', inches(0.75)]]))

    expect(recipe.errors).toEqual([])
    expectOneThicknessPerBoard(recipe)
    expect(recipe.materialList[0]).toMatchObject({ boardsRequired: 1, millGroups: [{ thicknessUm: inches(1.375), boards: 1 }] })
    expect(stepText(makeDesign([['walnut', inches(2)], ['walnut', inches(1)]]))).toContain('1\u00A03/8" for every strip.')
  })
})

describe('unit switching', () => {
  it('never changes the stored um', () => {
    const design = makeDesign([['maple', 27_940], ['walnut', 20_300]])
    const snapshot = structuredClone(design)
    const inches = generateBoardRecipe(design)
    const metric = generateBoardRecipe({ ...design, unit: 'mm' })

    expect(design).toEqual(snapshot)
    expect(metric.stripList).toEqual(inches.stripList)
    expect(metric.stripList.map((strip) => strip.finishedWidthUm)).toEqual([27_940, 20_300])
    expect(inches.stripList.map((strip) => formatMeasurement(strip.finishedWidthUm, 'in'))).toEqual(['≈1\u00A01/8"', '≈13/16"'])
    expect(stepText(design)).toContain('≈13/16"')
  })
})

describe('stock thickness', () => {
  const edge = (widthInches: number) => generateBoardRecipe(makeDesign([['walnut', umFromInches(widthInches)]], { grain: 'edge' }))

  it('allows a 1 7/16" edge grain strip on 1 1/2" stock', () => {
    const recipe = edge(1 + 7 / 16)
    expect(recipe.stripList[0]!.requiredStockThicknessUm).toBe(38_100)
    expect(recipe.errors).toEqual([])
    expect(recipe.buildable).toBe(true)
  })

  it.each([1 + 15 / 32, 1.5])('blocks a %f" edge grain strip', (width) => {
    expect(codes(edge(width).errors)).toEqual(['stock-thickness'])
  })

  it.each([
    [34_925, true],
    [34_926, false],
  ])('allows no overage in face grain: %i um thick', (finishedThicknessUm, buildable) => {
    const recipe = generateBoardRecipe(makeDesign([['walnut', 50_800]], { finishedThicknessUm }))
    expect(recipe.stripList[0]!.requiredStockThicknessUm).toBe(finishedThicknessUm + 3175)
    expect(recipe.buildable).toBe(buildable)
  })

  it('says how to fix a face grain board that is too thick for its stock', () => {
    const recipe = generateBoardRecipe(makeDesign([['walnut', 50_800], ['walnut', 50_800]], { stockBySpecies: stockFor({ thicknessUm: 19_050 }) }))

    expect(recipe.errors.map((issue) => issue.message)).toEqual([
      'Black Walnut stock is 3/4" thick, but this face-grain board needs 1\u00A03/8" rough thickness. Increase Black Walnut stock thickness or reduce board thickness.',
    ])
    expect(recipe.errors[0]!.stripIds).toEqual(['s1', 's2'])
  })
})

describe('unbuildable boards', () => {
  it('withholds steps, layouts, boards and cost, and lists every fix', () => {
    const recipe = generateBoardRecipe(makeDesign([['maple', umFromInches(7)], ['walnut', 50_800]], {
      finishedLengthUm: umFromInches(60),
      finishedThicknessUm: umFromInches(2),
    }))

    expect(recipe.buildable).toBe(false)
    expect(recipe.stockLayouts).toEqual([])
    expect(recipe.steps).toEqual([])
    expect(codes(recipe.errors)).toEqual(['stock-thickness', 'strip-too-long', 'strip-too-wide', 'stock-thickness', 'strip-too-long'])
    for (const issue of recipe.errors) expect(issue.message).toMatch(/(Increase|Shorten|Narrow) /)
    expect(recipe.summary).toMatchObject({ boardsRequired: null, estimatedCostCents: null })
    expect(recipe.materialList.map((material) => [material.boardsRequired, material.boardFeet, material.costCents])).toEqual([[null, null, null], [null, null, null]])
  })

  it('blocks an edge grain board whose rips are wider than the stock', () => {
    const recipe = generateBoardRecipe(makeDesign([['maple', 25_400], ['maple', 25_400]], { grain: 'edge', finishedThicknessUm: umFromInches(6) }))
    expect(codes(recipe.errors)).toEqual(['strip-too-wide'])
    expect(recipe.errors[0]!.message).toContain('Reduce board thickness')
  })

  it('accepts strips exactly as long and wide as the stock', () => {
    const design = makeDesign([['maple', 152_400 - 1588]], { finishedLengthUm: 1_219_200 - 25_400 })
    expect(generateBoardRecipe(design).errors).toEqual([])
  })

  it('handles a board with no strips', () => {
    vi.mocked(verifySheetPlan).mockClear()
    const recipe = generateBoardRecipe(makeDesign([]))

    expect(codes(recipe.errors)).toEqual(['no-strips'])
    expect(recipe).toMatchObject({ buildable: false, warnings: [], stripList: [], materialList: [], stockLayouts: [], steps: [] })
    expect(verifySheetPlan).not.toHaveBeenCalled()
  })

  it.each([
    ['NaN length', { finishedLengthUm: NaN }, 'invalid-dimension'],
    ['zero thickness', { finishedThicknessUm: 0 }, 'invalid-dimension'],
    ['fractional length', { finishedLengthUm: 100.5 }, 'invalid-dimension'],
    ['negative kerf', { allowances: { ...DEFAULT_ALLOWANCES, kerfUm: -1 } }, 'invalid-allowance'],
    ['infinite end trim', { allowances: { ...DEFAULT_ALLOWANCES, endTrimUm: Infinity } }, 'invalid-allowance'],
    ['NaN stock width', { stockBySpecies: stockFor({ widthUm: NaN }) }, 'invalid-stock'],
    ['negative price', { stockBySpecies: stockFor({ priceCents: -5 }) }, 'invalid-stock'],
    ['no stock entry', { stockBySpecies: {} as Record<SpeciesId, SpeciesStock> }, 'missing-stock'],
  ])('rejects %s without running the layout', (_name, overrides, code) => {
    vi.mocked(verifySheetPlan).mockClear()
    const { issues, layout } = validateBoard(makeDesign([['maple', 50_800]], overrides))

    expect(codes(issues.filter((issue) => issue.severity === 'error'))).toEqual([code])
    expect(layout).toBeNull()
    expect(verifySheetPlan).not.toHaveBeenCalled()
  })

  it.each([NaN, 0, -100])('rejects a strip width of %f', (widthUm) => {
    vi.mocked(verifySheetPlan).mockClear()
    const recipe = generateBoardRecipe(makeDesign([['maple', 50_800], ['maple', widthUm]]))

    expect(recipe.errors).toEqual([expect.objectContaining({ code: 'invalid-dimension', stripIds: ['s2'] })])
    expect(codes(recipe.warnings)).not.toContain('narrow-rip')
    expect(recipe.steps).toEqual([])
    expect(verifySheetPlan).not.toHaveBeenCalled()
  })

  it('reports a layout that cutlist-core cannot verify', () => {
    vi.mocked(verifySheetPlan).mockReturnValueOnce({ valid: false, errors: [{ code: 'placements-overlap', message: 'overlap' }] })
    const recipe = generateBoardRecipe(example1())

    expect(recipe.errors).toEqual([expect.objectContaining({ code: 'layout-failed', speciesId: 'maple' })])
    expect(recipe.stockLayouts).toEqual([])
    expect(recipe.steps).toEqual([])
  })
})

describe('safety warnings', () => {
  const short = (finishedLengthUm: number) => makeDesign([['maple', 50_800]], { finishedLengthUm })
  const narrow = (ripWidthUm: number) => makeDesign([['maple', ripWidthUm - DEFAULT_ALLOWANCES.jointingUm], ['maple', 50_800]])

  it('warns about rough strips under 12" and says so in the steps', () => {
    const design = short(304_799 - 25_400)
    const recipe = generateBoardRecipe(design)

    expect(recipe.buildable).toBe(true)
    expect(codes(recipe.warnings)).toContain('short-piece')
    expect(recipe.steps.filter((step) => step.text.includes('without a sled')).map((step) => step.number)).toEqual([2, 6])
    expect(codes(generateBoardRecipe(short(304_800 - 25_400)).warnings)).not.toContain('short-piece')
  })

  it('warns about rips under 1/2" and says so in the steps', () => {
    const recipe = generateBoardRecipe(narrow(12_699))

    expect(recipe.buildable).toBe(true)
    expect(recipe.warnings.find((issue) => issue.code === 'narrow-rip')!.stripIds).toEqual(['s1'])
    expect(recipe.steps.filter((step) => step.text.includes('push block')).map((step) => step.number)).toEqual([3])
    expect(codes(generateBoardRecipe(narrow(12_700)).warnings)).not.toContain('narrow-rip')
  })

  it('never tells the builder to plane end grain', () => {
    const boards = (['face', 'edge'] as const).flatMap((grain) =>
      (['in', 'mm'] as const).map((unit) =>
        makeDesign([['maple', umFromInches(0.25)]], {
          grain,
          unit,
          finishedLengthUm: umFromInches(6),
          finishedThicknessUm: umFromInches(0.25),
        }),
      ),
    )
    for (const design of [example1(), example2(), ...boards]) {
      const text = stepText(design)
      expect(text).toContain('Flatten')
      expect(text).not.toMatch(/plane.*end\s*grain/i)
    }
  })
})

describe('exact fits after rounding', () => {
  const inches = umFromInches
  const trim = (endTrim: number) => ({ ...DEFAULT_ALLOWANCES, endTrimUm: inches(endTrim) })

  it.each([
    ['one rip as wide as the stock', makeDesign([['walnut', inches(5 + 15 / 16)]])],
    ['one length as long as the stock', makeDesign([['walnut', 50_800]], { finishedLengthUm: inches(47 + 1 / 16), allowances: trim(15 / 16) })],
    ['two rips and a kerf across the stock', makeDesign(times(2, 'walnut', inches(2 + 7 / 8)), { finishedLengthUm: inches(30) })],
    ['two lengths and a kerf along the stock', makeDesign(times(2, 'walnut', inches(4)), { finishedLengthUm: inches(23 + 7 / 8), allowances: trim(1 / 16) })],
  ])('fits %s on one board', (_name, design) => {
    const recipe = generateBoardRecipe(design)

    expect(recipe.errors).toEqual([])
    expect(recipe.summary.boardsRequired).toBe(1)
    // Reported layouts stay inside the true stock size.
    const [layout] = recipe.stockLayouts
    const [plan] = layout!.plans
    expect(plan!.wasteArea).toBe(Math.max(0, DEFAULT_STOCK.widthUm * DEFAULT_STOCK.lengthUm - plan!.usedArea))
    for (const { x, y, width, height } of [plan!.cutTree.type === 'cut' ? null : plan!.cutTree.rect, ...plan!.offcuts].filter((rect) => rect !== null)) {
      expect(x + width).toBeLessThanOrEqual(DEFAULT_STOCK.widthUm)
      expect(y + height).toBeLessThanOrEqual(DEFAULT_STOCK.lengthUm)
    }
  })

  it.each([
    ['wide', makeDesign([['walnut', inches(5 + 15 / 16 + 1 / 32)]]), 'strip-too-wide'],
    ['long', makeDesign([['walnut', 50_800]], { finishedLengthUm: inches(47 + 1 / 16 + 1 / 32), allowances: trim(15 / 16) }), 'strip-too-long'],
  ])('still blocks a strip 1/32" too %s', (_name, design, code) => {
    expect(codes(generateBoardRecipe(design).errors)).toEqual([code])
  })
})
