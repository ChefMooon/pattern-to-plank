import { describe, expect, it } from 'vitest'
import { DEFAULT_STOCK } from '../shared/species'
import { formatMeasurement, umFromInches } from '../shared/units'
import {
  isPalindrome,
  MAX_MIRROR_STRIPS,
  maxFaceThickness,
  maxStripWidth,
  mirrorAndDouble,
  mirrorAroundCenter,
  reverseStrips,
} from './editing'
import { EXAMPLE_BOARDS } from './examples'
import { generateBoardRecipe } from './recipe'
import type { BoardStrip, CuttingBoardDesignV1 } from './types'

const strip = (id: string, speciesId: BoardStrip['speciesId'], widthUm: number): BoardStrip => ({ id, speciesId, widthUm })

const sequence = () => {
  let next = 1
  return () => `copy-${next++}`
}

const makeDesign = (overrides: Partial<CuttingBoardDesignV1> = {}): CuttingBoardDesignV1 => ({
  ...EXAMPLE_BOARDS[0].create(),
  ...overrides,
})

describe('strip editing helpers', () => {
  it('exposes MAX_MIRROR_STRIPS', () => {
    expect(MAX_MIRROR_STRIPS).toBe(100)
  })

  it('mirrors around center (A B C -> A B C B A) with unique copy ids and originals unchanged', () => {
    const a = strip('a', 'walnut', 10_000)
    const b = strip('b', 'maple', 20_000)
    const c = strip('c', 'cherry', 30_000)
    const input = [a, b, c]

    const result = mirrorAroundCenter(input, sequence())

    expect(result.map((s) => s.speciesId)).toEqual(['walnut', 'maple', 'cherry', 'maple', 'walnut'])
    expect(result.map((s) => s.widthUm)).toEqual([10_000, 20_000, 30_000, 20_000, 10_000])
    expect(result.map((s) => s.id)).toEqual(['a', 'b', 'c', 'copy-1', 'copy-2'])
    expect(new Set(result.map((s) => s.id)).size).toBe(5)
    expect(input).toEqual([a, b, c])
  })

  it('mirrors and doubles (A B C -> A B C C B A) with unique copy ids and originals unchanged', () => {
    const a = strip('a', 'walnut', 10_000)
    const b = strip('b', 'maple', 20_000)
    const c = strip('c', 'cherry', 30_000)
    const input = [a, b, c]

    const result = mirrorAndDouble(input, sequence())

    expect(result.map((s) => s.speciesId)).toEqual(['walnut', 'maple', 'cherry', 'cherry', 'maple', 'walnut'])
    expect(result.map((s) => s.widthUm)).toEqual([10_000, 20_000, 30_000, 30_000, 20_000, 10_000])
    expect(result.map((s) => s.id)).toEqual(['a', 'b', 'c', 'copy-1', 'copy-2', 'copy-3'])
    expect(new Set(result.map((s) => s.id)).size).toBe(6)
    expect(input).toEqual([a, b, c])
  })

  it('handles empty and single-strip arrays when mirroring', () => {
    expect(mirrorAroundCenter([], sequence())).toEqual([])
    expect(mirrorAndDouble([], sequence())).toEqual([])

    const single = [strip('a', 'walnut', 10_000)]
    expect(mirrorAroundCenter(single, sequence())).toEqual(single)
    expect(mirrorAndDouble(single, sequence())).toEqual([
      strip('a', 'walnut', 10_000),
      strip('copy-1', 'walnut', 10_000),
    ])
  })

  it('reverses strips without mutating the original array', () => {
    const input = [strip('a', 'walnut', 10_000), strip('b', 'maple', 20_000), strip('c', 'cherry', 30_000)]
    const reversed = reverseStrips(input)

    expect(reversed.map((s) => s.id)).toEqual(['c', 'b', 'a'])
    expect(input.map((s) => s.id)).toEqual(['a', 'b', 'c'])
    expect(reversed).not.toBe(input)
  })

  it('detects palindromes by species and exact width', () => {
    expect(isPalindrome([])).toBe(true)
    expect(isPalindrome([strip('a', 'walnut', 10_000)])).toBe(true)
    expect(isPalindrome([
      strip('a', 'walnut', 10_000),
      strip('b', 'maple', 20_000),
      strip('c', 'walnut', 10_000),
    ])).toBe(true)
    expect(isPalindrome([
      strip('a', 'walnut', 10_000),
      strip('b', 'walnut', 10_000),
    ])).toBe(true)
    expect(isPalindrome([
      strip('a', 'walnut', 10_000),
      strip('b', 'maple', 20_000),
      strip('c', 'walnut', 10_001),
    ])).toBe(false)
    expect(isPalindrome([
      strip('a', 'walnut', 10_000),
      strip('b', 'cherry', 10_000),
    ])).toBe(false)
  })
})

describe('maximum size helpers', () => {
  it('returns default-stock maximums for edge grain in in and mm', () => {
    const edgeIn = makeDesign({
      grain: 'edge',
      unit: 'in',
      stockBySpecies: { ...makeDesign().stockBySpecies, walnut: { ...DEFAULT_STOCK } },
    })
    const maxIn = maxStripWidth(edgeIn, 'walnut')!
    expect(maxIn).toMatchObject({ stockUm: DEFAULT_STOCK.thicknessUm, speciesId: 'walnut' })
    expect(formatMeasurement(maxIn.maxUm, 'in')).toBe('1\u00A07/16"')

    const edgeMm = { ...edgeIn, unit: 'mm' as const }
    const maxMm = maxStripWidth(edgeMm, 'walnut')!
    expect(formatMeasurement(maxMm.maxUm, 'mm')).toBe('36.5 mm')
  })

  it('returns 1 11/16" edge max on 1 3/4" stock', () => {
    const prep = EXAMPLE_BOARDS[0].create()
    const max = maxStripWidth(prep, 'walnut')!
    expect(max.stockUm).toBe(umFromInches(1.75))
    expect(formatMeasurement(max.maxUm, 'in')).toBe('1\u00A011/16"')
  })

  it('returns default-stock maximums for face grain width and thickness', () => {
    const serving = EXAMPLE_BOARDS[1].create()
    const maxWidth = maxStripWidth(serving, 'walnut')!
    expect(maxWidth.stockUm).toBe(DEFAULT_STOCK.widthUm)
    expect(formatMeasurement(maxWidth.maxUm, 'in')).toBe('5\u00A015/16"')

    const maxThickness = maxFaceThickness(serving)!
    expect(maxThickness.stockUm).toBe(DEFAULT_STOCK.thicknessUm)
    expect(formatMeasurement(maxThickness.maxUm, 'in')).toBe('1\u00A03/8"')
  })

  it('uses the thinnest used species stock for maxFaceThickness and returns null in edge grain', () => {
    const serving = EXAMPLE_BOARDS[1].create()
    const thinner = {
      ...serving,
      stockBySpecies: {
        ...serving.stockBySpecies,
        maple: { ...serving.stockBySpecies.maple, thicknessUm: umFromInches(1.25) },
        cherry: { ...serving.stockBySpecies.cherry, thicknessUm: umFromInches(1) }, // unused
      },
    }
    const maxThickness = maxFaceThickness(thinner)!
    expect(maxThickness.speciesId).toBe('maple')
    expect(maxThickness.stockUm).toBe(umFromInches(1.25))
    expect(formatMeasurement(maxThickness.maxUm, 'in')).toBe('1\u00A01/8"')

    expect(maxFaceThickness({ ...thinner, grain: 'edge' })).toBeNull()
  })

  it('returns null when stock entry is missing', () => {
    const design = makeDesign()
    const stockBySpecies = { ...design.stockBySpecies }
    delete (stockBySpecies as Partial<typeof stockBySpecies>).walnut
    const missing = { ...design, stockBySpecies }

    expect(maxStripWidth(missing, 'walnut')).toBeNull()
    expect(maxFaceThickness({ ...missing, grain: 'face' })).toBeNull()
  })

  it('returns non-positive maxUm instead of null when stock is too thin or narrow for allowances', () => {
    const prep = EXAMPLE_BOARDS[0].create()
    const thinEdge = {
      ...prep,
      allowances: { ...prep.allowances, jointingUm: prep.stockBySpecies.walnut.thicknessUm },
    }
    expect(maxStripWidth(thinEdge, 'walnut')).toEqual({
      maxUm: 0,
      stockUm: prep.stockBySpecies.walnut.thicknessUm,
      speciesId: 'walnut',
    })

    const serving = EXAMPLE_BOARDS[1].create()
    const thinFace = {
      ...serving,
      allowances: { ...serving.allowances, flatteningUm: umFromInches(2) },
    }
    const faceResult = maxFaceThickness(thinFace)!
    expect(faceResult.speciesId).toBe('maple')
    expect(faceResult.stockUm).toBe(DEFAULT_STOCK.thicknessUm)
    expect(faceResult.maxUm).toBeLessThan(0)
  })

  it('keeps the board buildable when setting a strip to maxStripWidth or thickness to maxFaceThickness', () => {
    const prep = EXAMPLE_BOARDS[0].create()
    const edgeMax = maxStripWidth(prep, 'walnut')!
    const edgeUpdated = {
      ...prep,
      strips: prep.strips.map((s, i) => (i === 0 ? { ...s, widthUm: edgeMax.maxUm } : s)),
    }
    expect(generateBoardRecipe(edgeUpdated).buildable).toBe(true)

    const serving = EXAMPLE_BOARDS[1].create()
    const faceMaxWidth = maxStripWidth(serving, 'walnut')!
    const faceMaxThickness = maxFaceThickness(serving)!
    const faceUpdated = {
      ...serving,
      finishedThicknessUm: faceMaxThickness.maxUm,
      strips: serving.strips.map((s) => (s.speciesId === 'walnut' ? { ...s, widthUm: faceMaxWidth.maxUm } : s)),
    }
    expect(generateBoardRecipe(faceUpdated).buildable).toBe(true)
  })
})
