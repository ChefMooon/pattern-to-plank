import { describe, expect, it } from 'vitest'
import { createBlankDesign, EXAMPLE_BOARDS } from '../cutting-board/examples'
import { generateBoardRecipe } from '../cutting-board/recipe'
import type { CuttingBoardDesignV1 } from '../cutting-board/types'
import {
  CURRENT_SCHEMA_VERSION,
  loadLibrary,
  mergeImportedDesign,
  parseDesignImport,
  saveLibrary,
  serializeDesignExport,
  STORAGE_KEY,
  type DesignLibrary,
} from './storage'
import { umFromInches, umFromMillimeters } from './units'

function memoryStorage(raw?: string) {
  const items = new Map(raw === undefined ? [] : [[STORAGE_KEY, raw]])
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  }
}

const libraryOf = (...designs: CuttingBoardDesignV1[]): DesignLibrary => ({ schemaVersion: 1, activeDesignId: designs[0]?.id ?? null, designs })

const design = () => EXAMPLE_BOARDS[0]!.create()

/** Untyped on purpose: the tests break it. */
type Tampered = ReturnType<typeof JSON.parse>

/** The export envelope as plain data, for tampering with. */
const envelope = (source = design()) => JSON.parse(serializeDesignExport(source))

describe('starter boards', () => {
  const sizes = [
    ['Walnut & Maple Prep Board', 'edge', umFromInches(18), umFromInches(12.5), umFromInches(1.5), 9, ['cherry', 'maple', 'walnut']],
    ['Classic Striped Serving Board', 'face', umFromInches(16), umFromInches(10), umFromInches(1), 7, ['maple', 'walnut', 'white-oak']],
    ['Walnut & Maple Butcher Block', 'edge', umFromMillimeters(450), umFromMillimeters(230), umFromMillimeters(38), 10, ['maple', 'walnut']],
  ] as const

  it('offers the three examples', () => {
    expect(EXAMPLE_BOARDS.map((example) => example.name)).toEqual(sizes.map(([name]) => name))
  })

  it.each(sizes)('%s is buildable at its stated size', (name, grain, lengthUm, widthUm, thicknessUm, count, species) => {
    const board = EXAMPLE_BOARDS.find((example) => example.name === name)!.create()
    const recipe = generateBoardRecipe(board)
    expect(recipe.errors).toEqual([])
    expect(recipe.buildable).toBe(true)
    expect(recipe.summary).toMatchObject({ grain, finishedLengthUm: lengthUm, finishedWidthUm: widthUm, finishedThicknessUm: thicknessUm, stripCount: count })
    expect([...new Set(board.strips.map((strip) => strip.speciesId))].sort()).toEqual(species)
    expect(board.name).toBe(name)
  })

  it('makes a fresh design each time', () => {
    expect(design().id).not.toBe(design().id)
  })

  it.each([
    ['in', umFromInches(16), umFromInches(1), umFromInches(2)],
    ['mm', umFromMillimeters(400), umFromMillimeters(25), umFromMillimeters(50)],
  ] as const)('makes a buildable %s blank board with one maple strip', (unit, lengthUm, thicknessUm, stripWidthUm) => {
    const board = createBlankDesign(unit)
    expect(board).toMatchObject({ grain: 'face', unit, finishedLengthUm: lengthUm, finishedThicknessUm: thicknessUm })
    expect(board.strips.map(({ speciesId, widthUm }) => [speciesId, widthUm])).toEqual([['maple', stripWidthUm]])
    expect(generateBoardRecipe(board).buildable).toBe(true)
  })
})

describe('library storage', () => {
  it('reports empty storage', () => {
    expect(loadLibrary(memoryStorage())).toEqual({ status: 'empty' })
  })

  it('round-trips a library', () => {
    const storage = memoryStorage()
    const library = libraryOf(design(), createBlankDesign('in'))
    expect(saveLibrary(storage, library)).toEqual({ ok: true })
    expect(loadLibrary(storage)).toEqual({ status: 'ok', library })
    expect(CURRENT_SCHEMA_VERSION).toBe(1)
    expect(STORAGE_KEY).toBe('pattern-to-plank-designs-v1')
  })

  it('round-trips a board with no strips', () => {
    const storage = memoryStorage()
    const library = libraryOf({ ...design(), strips: [] })
    expect(saveLibrary(storage, library)).toEqual({ ok: true })
    expect(loadLibrary(storage)).toEqual({ status: 'ok', library })
  })

  it.each([
    ['broken JSON', '{"schemaVersion":1,'],
    ['a different shape', '{"hello":true}'],
    ['a damaged design', JSON.stringify({ schemaVersion: 1, activeDesignId: 'x', designs: [{ id: 'x' }] })],
  ])('leaves %s in place and refuses to save over it', (_, raw) => {
    const storage = memoryStorage(raw)
    expect(loadLibrary(storage)).toMatchObject({ status: 'corrupt', raw })
    expect(saveLibrary(storage, libraryOf(design()))).toMatchObject({ ok: false })
    expect(storage.getItem(STORAGE_KEY)).toBe(raw)
  })

  it('treats two designs with one id as damaged', () => {
    const board = design()
    const raw = JSON.stringify(libraryOf(board, { ...board, name: 'Copy' }))
    const storage = memoryStorage(raw)
    expect(loadLibrary(storage)).toMatchObject({ status: 'corrupt', raw })
    expect(saveLibrary(storage, libraryOf(board))).toMatchObject({ ok: false })
    expect(storage.getItem(STORAGE_KEY)).toBe(raw)
  })

  it('leaves a newer version in place and refuses to save over it', () => {
    const raw = JSON.stringify({ schemaVersion: 2, designs: [] })
    const storage = memoryStorage(raw)
    expect(loadLibrary(storage)).toEqual({ status: 'newer-version', raw, foundVersion: 2 })
    expect(saveLibrary(storage, libraryOf(design()))).toMatchObject({ ok: false })
    expect(storage.getItem(STORAGE_KEY)).toBe(raw)
  })

  it('treats unreadable storage as locked', () => {
    const storage = {
      getItem: (): string | null => {
        throw new DOMException('blocked', 'SecurityError')
      },
      setItem: () => {
        throw new Error('must not write')
      },
    }
    expect(loadLibrary(storage)).toMatchObject({ status: 'corrupt' })
    expect(saveLibrary(storage, libraryOf(design()))).toMatchObject({ ok: false, error: expect.not.stringContaining('must not write') })
  })

  it('reports a full device without throwing', () => {
    const storage = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError')
      },
    }
    const library = libraryOf(design())
    const before = structuredClone(library)
    expect(saveLibrary(storage, library)).toEqual({ ok: false, error: expect.stringContaining('Storage is full') })
    expect(library).toEqual(before)
  })

  it('refuses to write a library it could not load again', () => {
    const good = libraryOf(design())
    const storage = memoryStorage()
    saveLibrary(storage, good)
    const raw = storage.getItem(STORAGE_KEY)
    const broken = libraryOf({ ...design(), finishedLengthUm: 0 })
    expect(saveLibrary(storage, broken)).toMatchObject({ ok: false })
    expect(storage.getItem(STORAGE_KEY)).toBe(raw)
  })
})

describe('design import and export', () => {
  it('exports a versioned envelope and imports it again', () => {
    const source = design()
    expect(envelope(source)).toEqual({ format: 'pattern-to-plank-design', schemaVersion: 1, exportedAt: expect.any(String), design: source })
    expect(parseDesignImport(serializeDesignExport(source))).toEqual({ ok: true, design: source })
  })

  it('accepts a missing price and drops unknown properties', () => {
    const file = envelope()
    delete file.design.stockBySpecies.walnut.priceCents
    file.design.colorOfTheDay = 'blue'
    file.design.strips[0].note = 'knot'
    file.extra = 1

    const result = parseDesignImport(JSON.stringify(file))

    expect(result).toEqual({ ok: true, design: expect.any(Object) })
    const imported = result.ok ? result.design : null
    expect(imported!.stockBySpecies.walnut.priceCents).toBeNull()
    expect(imported).not.toHaveProperty('colorOfTheDay')
    expect(imported!.strips[0]).not.toHaveProperty('note')
  })

  it.each([
    ['corrupt JSON', () => '{"format":', /not valid JSON/],
    ['another format', () => JSON.stringify({ ...envelope(), format: 'other' }), /not a Pattern to Plank design/],
    ['a newer version', () => JSON.stringify({ ...envelope(), schemaVersion: 2 }), /newer version/],
    ['a missing design', () => JSON.stringify({ ...envelope(), design: undefined }), /missing information/],
  ])('rejects %s', (_, file, message) => {
    expect(parseDesignImport(file())).toEqual({ ok: false, error: expect.stringMatching(message) })
  })

  it.each([
    ['grain', (board: Tampered) => (board.grain = 'end')],
    ['unit', (board: Tampered) => (board.unit = 'cm')],
    ['length', (board: Tampered) => (board.finishedLengthUm = -1)],
    ['strip width', (board: Tampered) => (board.strips[0].widthUm = '38100')],
    ['species', (board: Tampered) => (board.strips[0].speciesId = 'balsa')],
    ['allowance', (board: Tampered) => delete board.allowances.kerfUm],
    ['stock', (board: Tampered) => (board.stockBySpecies.walnut.thicknessUm = 0)],
    ['repeated strip id', (board: Tampered) => (board.strips[1].id = board.strips[0].id)],
  ])('rejects an invalid %s', (_, tamper) => {
    const file = envelope()
    tamper(file.design)
    expect(parseDesignImport(JSON.stringify(file))).toMatchObject({ ok: false })
  })

  it('adds an import with a new id as it is', () => {
    const existing = design()
    const incoming = createBlankDesign('in')
    const merged = mergeImportedDesign(libraryOf(existing), incoming)
    expect(merged.design).toEqual(incoming)
    expect(merged.library.designs).toEqual([existing, incoming])
    expect(merged.library.activeDesignId).toBe(existing.id)
  })

  it('never overwrites a design with a colliding id', () => {
    const existing = design()
    const before = structuredClone(existing)
    const library = libraryOf(existing)

    const merged = mergeImportedDesign(library, { ...structuredClone(existing), finishedLengthUm: umFromInches(20) })

    expect(merged.library.designs).toHaveLength(2)
    expect(merged.library.designs[0]).toEqual(before)
    expect(merged.design.id).not.toBe(existing.id)
    expect(merged.design.name).toBe(`${existing.name} (imported)`)
    expect(library.designs).toEqual([before])

    const renamed = mergeImportedDesign(library, { ...existing, name: 'Other name' })
    expect(renamed.design.id).not.toBe(existing.id)
    expect(renamed.design.name).toBe('Other name')
  })
})
