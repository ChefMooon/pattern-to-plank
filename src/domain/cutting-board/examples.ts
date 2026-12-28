// Starter boards. Each one is buildable as it stands, and every call returns a fresh design.
import { DEFAULT_ALLOWANCES } from '../shared/allowances'
import { createId } from '../shared/id'
import { DEFAULT_STOCK, SPECIES } from '../shared/species'
import { umFromInches, umFromMillimeters } from '../shared/units'
import type { CuttingBoardDesignV1, SpeciesId, SpeciesStock, UnitSystem } from './types'

type BoardSpec = Pick<CuttingBoardDesignV1, 'name' | 'grain' | 'unit' | 'finishedLengthUm' | 'finishedThicknessUm'> & {
  /** [species, finished width in um], in board order. */
  strips: [SpeciesId, number][]
  /** Species bought thicker than the default stock. */
  thickStock?: { speciesIds: SpeciesId[]; thicknessUm: number }
}

function createDesign({ strips, thickStock, ...board }: BoardSpec): CuttingBoardDesignV1 {
  const stockBySpecies = Object.fromEntries(SPECIES.map(({ id }) => [id, { ...DEFAULT_STOCK }])) as Record<SpeciesId, SpeciesStock>
  for (const id of thickStock?.speciesIds ?? []) stockBySpecies[id].thicknessUm = thickStock!.thicknessUm

  return {
    id: createId(),
    ...board,
    strips: strips.map(([speciesId, widthUm]) => ({ id: createId(), speciesId, widthUm })),
    allowances: { ...DEFAULT_ALLOWANCES },
    stockBySpecies,
    updatedAt: new Date().toISOString(),
  }
}

function prepBoard(): CuttingBoardDesignV1 {
  const walnut: [SpeciesId, number] = ['walnut', umFromInches(1.5)]
  const maple: [SpeciesId, number] = ['maple', umFromInches(1.25)]
  const cherry: [SpeciesId, number] = ['cherry', umFromInches(1.5)]

  return createDesign({
    name: 'Walnut & Maple Prep Board',
    grain: 'edge',
    unit: 'in',
    finishedLengthUm: umFromInches(18),
    finishedThicknessUm: umFromInches(1.5),
    strips: [walnut, maple, cherry, maple, walnut, maple, cherry, maple, walnut],
    // Edge grain strips this wide need more than 1 1/2" stock once jointed.
    thickStock: { speciesIds: ['walnut', 'maple', 'cherry'], thicknessUm: umFromInches(1.75) },
  })
}

function servingBoard(): CuttingBoardDesignV1 {
  const maple: [SpeciesId, number] = ['maple', umFromInches(1.5)]
  const walnut: [SpeciesId, number] = ['walnut', umFromInches(1.25)]
  const oak: [SpeciesId, number] = ['white-oak', umFromInches(1.5)]

  return createDesign({
    name: 'Classic Striped Serving Board',
    grain: 'face',
    unit: 'in',
    finishedLengthUm: umFromInches(16),
    finishedThicknessUm: umFromInches(1),
    strips: [maple, walnut, oak, maple, oak, walnut, maple],
  })
}

function butcherBlock(): CuttingBoardDesignV1 {
  const walnut: [SpeciesId, number] = ['walnut', umFromMillimeters(25)]
  const maple: [SpeciesId, number] = ['maple', umFromMillimeters(20)]

  return createDesign({
    name: 'Walnut & Maple Butcher Block',
    grain: 'edge',
    unit: 'mm',
    finishedLengthUm: umFromMillimeters(450),
    finishedThicknessUm: umFromMillimeters(38),
    strips: [walnut, maple, walnut, maple, walnut, walnut, maple, walnut, maple, walnut],
  })
}

/** The first one is what an empty device opens with. */
export const EXAMPLE_BOARDS = [
  { id: 'prep-board', name: 'Walnut & Maple Prep Board', create: prepBoard },
  { id: 'serving-board', name: 'Classic Striped Serving Board', create: servingBoard },
  { id: 'butcher-block', name: 'Walnut & Maple Butcher Block', create: butcherBlock },
] as const

/** The sample board shown before anything is saved: Butcher Block for mm, Prep Board for in. */
export function sampleBoard(unit: UnitSystem): CuttingBoardDesignV1 {
  return unit === 'mm' ? butcherBlock() : prepBoard()
}

export function createBlankDesign(unit: UnitSystem): CuttingBoardDesignV1 {
  const metric = unit === 'mm'
  return createDesign({
    name: 'Untitled board',
    grain: 'face',
    unit,
    finishedLengthUm: metric ? umFromMillimeters(400) : umFromInches(16),
    finishedThicknessUm: metric ? umFromMillimeters(25) : umFromInches(1),
    strips: [['maple', metric ? umFromMillimeters(50) : umFromInches(2)]],
  })
}
