import { describe, expect, it } from 'vitest'
import { SPECIES } from '../shared/species'
import {
  buildBoard3DLayout,
  DEFAULT_EASED_BEVEL_MM,
  MAX_SCENE_DIM_MM,
  type Board3DLayout,
} from './board-3d-model'
import { EXAMPLE_BOARDS } from './examples'
import { finishedWidthUm } from './geometry'
import type { BoardStrip, CuttingBoardDesignV1, SpeciesId } from './types'

function makeDesign(overrides: Partial<CuttingBoardDesignV1> = {}): CuttingBoardDesignV1 {
  return {
    ...EXAMPLE_BOARDS[0].create(),
    ...overrides,
  }
}

function strip(id: string, speciesId: SpeciesId, widthUm: number): BoardStrip {
  return { id, speciesId, widthUm }
}

function assertFiniteLayout(layout: Board3DLayout): void {
  expect(Number.isFinite(layout.scaleFactor)).toBe(true)
  expect(Number.isFinite(layout.boundsMm.lengthX)).toBe(true)
  expect(Number.isFinite(layout.boundsMm.thicknessY)).toBe(true)
  expect(Number.isFinite(layout.boundsMm.widthZ)).toBe(true)
  for (const el of layout.elements) {
    expect(Number.isFinite(el.centerMm.x)).toBe(true)
    expect(Number.isFinite(el.centerMm.y)).toBe(true)
    expect(Number.isFinite(el.centerMm.z)).toBe(true)
    expect(Number.isFinite(el.sizeMm.x)).toBe(true)
    expect(Number.isFinite(el.sizeMm.y)).toBe(true)
    expect(Number.isFinite(el.sizeMm.z)).toBe(true)
  }
}

describe('buildBoard3DLayout', () => {
  it('converts all default example boards to millimeter layouts aligned with finishedWidthUm', () => {
    for (const example of EXAMPLE_BOARDS) {
      const design = example.create()
      const layout = buildBoard3DLayout(design)

      expect(layout.empty).toBe(false)
      expect(layout.scaleFactor).toBe(1)
      expect(layout.boundsMm.lengthX).toBeCloseTo(design.finishedLengthUm / 1000, 6)
      expect(layout.boundsMm.thicknessY).toBeCloseTo(design.finishedThicknessUm / 1000, 6)
      expect(layout.boundsMm.widthZ).toBeCloseTo(finishedWidthUm(design) / 1000, 6)
      expect(layout.elements).toHaveLength(design.strips.length)
      expect(layout.edgeProfile).toEqual({ kind: 'eased', bevelMm: DEFAULT_EASED_BEVEL_MM })
      expect(layout.features).toEqual([])

      const totalElementWidthMm = layout.elements.reduce((sum, el) => sum + el.sizeMm.z, 0)
      expect(totalElementWidthMm).toBeCloseTo(finishedWidthUm(design) / 1000, 6)

      for (const [index, el] of layout.elements.entries()) {
        const src = design.strips[index]!
        const expectedColor = SPECIES.find((s) => s.id === src.speciesId)?.color
        expect(el.sourceStripId).toBe(src.id)
        expect(el.stripIndex).toBe(index)
        expect(el.speciesId).toBe(src.speciesId)
        expect(el.colorHex).toBe(expectedColor)
        expect(el.invalid).toBe(false)
        expect(el.centerMm.x).toBe(0)
        expect(el.centerMm.y).toBe(0)
        expect(el.sizeMm.x).toBeCloseTo(layout.boundsMm.lengthX, 6)
        expect(el.sizeMm.y).toBeCloseTo(layout.boundsMm.thicknessY, 6)
      }
    }
  })

  it('places strips contiguously along Z from -widthZ/2 (#1) to +widthZ/2 (#N)', () => {
    const design = makeDesign({
      finishedLengthUm: 400_000,
      finishedThicknessUm: 30_000,
      strips: [
        strip('s1', 'walnut', 20_000),
        strip('s2', 'maple', 40_000),
        strip('s3', 'cherry', 10_000),
      ],
    })

    const layout = buildBoard3DLayout(design)
    const halfW = layout.boundsMm.widthZ / 2

    expect(layout.boundsMm.widthZ).toBeCloseTo(70, 6)
    expect(layout.elements.map((el) => el.sourceStripId)).toEqual(['s1', 's2', 's3'])

    const first = layout.elements[0]!
    const second = layout.elements[1]!
    const third = layout.elements[2]!

    expect(first.centerMm.z - first.sizeMm.z / 2).toBeCloseTo(-halfW, 6)
    expect(first.centerMm.z).toBeCloseTo(-25, 6)
    expect(second.centerMm.z - second.sizeMm.z / 2).toBeCloseTo(first.centerMm.z + first.sizeMm.z / 2, 6)
    expect(second.centerMm.z).toBeCloseTo(5, 6)
    expect(third.centerMm.z - third.sizeMm.z / 2).toBeCloseTo(second.centerMm.z + second.sizeMm.z / 2, 6)
    expect(third.centerMm.z).toBeCloseTo(30, 6)
    expect(third.centerMm.z + third.sizeMm.z / 2).toBeCloseTo(halfW, 6)
  })

  it('maps botanical grain faces for face and edge grain modes', () => {
    const baseStrips = [strip('s1', 'walnut', 25_000), strip('s2', 'maple', 25_000)]

    const faceLayout = buildBoard3DLayout(makeDesign({ grain: 'face', strips: baseStrips }))
    const edgeLayout = buildBoard3DLayout(makeDesign({ grain: 'edge', strips: baseStrips }))

    for (const el of faceLayout.elements) {
      expect(el.faces).toEqual({
        px: 'end',
        nx: 'end',
        py: 'face',
        ny: 'face',
        pz: 'edge',
        nz: 'edge',
      })
    }

    for (const el of edgeLayout.elements) {
      expect(el.faces).toEqual({
        px: 'end',
        nx: 'end',
        py: 'edge',
        ny: 'edge',
        pz: 'face',
        nz: 'face',
      })
    }
  })

  it('alternates ringParity across adjacent strips starting at 1', () => {
    const design = makeDesign({
      strips: [
        strip('s0', 'walnut', 15_000),
        strip('s1', 'maple', 15_000),
        strip('s2', 'cherry', 15_000),
        strip('s3', 'white-oak', 15_000),
        strip('s4', 'padauk', 15_000),
      ],
    })

    const layout = buildBoard3DLayout(design)
    expect(layout.elements.map((el) => el.ringParity)).toEqual([1, -1, 1, -1, 1])
  })

  it('propagates invalidStripIds to matching elements only', () => {
    const design = makeDesign({
      strips: [
        strip('ok-1', 'walnut', 20_000),
        strip('bad-1', 'maple', 20_000),
        strip('ok-2', 'cherry', 20_000),
        strip('bad-2', 'wenge', 20_000),
      ],
    })

    const layout = buildBoard3DLayout(design, new Set(['bad-1', 'bad-2', 'nonexistent']))
    expect(layout.elements.map((el) => [el.sourceStripId, el.invalid])).toEqual([
      ['ok-1', false],
      ['bad-1', true],
      ['ok-2', false],
      ['bad-2', true],
    ])
  })

  it('returns an empty layout when strips is empty or board dimensions are non-positive or non-finite', () => {
    const cases: CuttingBoardDesignV1[] = [
      makeDesign({ strips: [] }),
      makeDesign({ finishedLengthUm: 0 }),
      makeDesign({ finishedLengthUm: -50_000 }),
      makeDesign({ finishedLengthUm: Number.NaN }),
      makeDesign({ finishedThicknessUm: 0 }),
      makeDesign({ finishedThicknessUm: Number.POSITIVE_INFINITY }),
      makeDesign({ strips: [strip('zero', 'walnut', 0), strip('neg', 'maple', -1000), strip('nan', 'cherry', Number.NaN)] }),
    ]

    for (const design of cases) {
      const layout = buildBoard3DLayout(design)
      expect(layout.empty).toBe(true)
      expect(layout.scaleFactor).toBe(1)
      expect(layout.boundsMm).toEqual({ lengthX: 0, thicknessY: 0, widthZ: 0 })
      expect(layout.elements).toEqual([])
      assertFiniteLayout(layout)
    }
  })

  it('filters out non-finite or non-positive strips while keeping valid strips contiguous', () => {
    const design = makeDesign({
      finishedLengthUm: 300_000,
      finishedThicknessUm: 25_000,
      strips: [
        strip('bad-zero', 'walnut', 0),
        strip('good-1', 'maple', 30_000),
        strip('bad-inf', 'cherry', Number.POSITIVE_INFINITY),
        strip('good-2', 'walnut', 20_000),
        strip('bad-neg', 'padauk', -5_000),
      ],
    })

    const layout = buildBoard3DLayout(design)
    expect(layout.empty).toBe(false)
    expect(layout.boundsMm.widthZ).toBeCloseTo(50, 6)
    expect(layout.elements.map((el) => el.sourceStripId)).toEqual(['good-1', 'good-2'])
    expect(layout.elements.map((el) => el.ringParity)).toEqual([1, -1])

    const first = layout.elements[0]!
    const second = layout.elements[1]!
    expect(first.centerMm.z - first.sizeMm.z / 2).toBeCloseTo(-25, 6)
    expect(second.centerMm.z + second.sizeMm.z / 2).toBeCloseTo(25, 6)
  })

  it('falls back to a safe hex color if an unknown speciesId appears at runtime', () => {
    const design = makeDesign({
      strips: [strip('unknown', 'zebrawood' as SpeciesId, 25_000)],
    })

    const layout = buildBoard3DLayout(design)
    expect(layout.elements[0]?.colorHex).toMatch(/^#[0-9a-f]{6}$/i)
  })

  it('uniformly clamps extreme 6e11 um dimensions within MAX_SCENE_DIM_MM without NaN or Infinity', () => {
    const design = makeDesign({
      finishedLengthUm: 6e11,
      finishedThicknessUm: 3e11,
      strips: [
        strip('s1', 'walnut', 2e11),
        strip('s2', 'maple', 1e11),
      ],
    })

    const layout = buildBoard3DLayout(design)
    expect(layout.empty).toBe(false)
    expect(layout.scaleFactor).toBeGreaterThan(0)
    expect(layout.scaleFactor).toBeLessThan(1)
    assertFiniteLayout(layout)

    expect(layout.boundsMm.lengthX).toBeLessThanOrEqual(MAX_SCENE_DIM_MM)
    expect(layout.boundsMm.thicknessY).toBeLessThanOrEqual(MAX_SCENE_DIM_MM)
    expect(layout.boundsMm.widthZ).toBeLessThanOrEqual(MAX_SCENE_DIM_MM)
    expect(layout.boundsMm.lengthX).toBeCloseTo(MAX_SCENE_DIM_MM, 6)
    expect(layout.boundsMm.thicknessY).toBeCloseTo(MAX_SCENE_DIM_MM / 2, 6)
    expect(layout.boundsMm.widthZ).toBeCloseTo(MAX_SCENE_DIM_MM / 2, 6)

    const first = layout.elements[0]!
    const last = layout.elements[1]!
    expect(first.centerMm.z - first.sizeMm.z / 2).toBeCloseTo(-layout.boundsMm.widthZ / 2, 6)
    expect(last.centerMm.z + last.sizeMm.z / 2).toBeCloseTo(layout.boundsMm.widthZ / 2, 6)
    for (const el of layout.elements) {
      expect(Math.abs(el.centerMm.z) + el.sizeMm.z / 2).toBeLessThanOrEqual(MAX_SCENE_DIM_MM)
    }
  })

  it('never overshoots MAX_SCENE_DIM_MM due to floating-point rounding on awkward large scales', () => {
    const design = makeDesign({
      finishedLengthUm: 3e11,
      finishedThicknessUm: 3e11,
      strips: [strip('s1', 'walnut', 3e11)],
    })

    const layout = buildBoard3DLayout(design)
    expect(layout.boundsMm.lengthX).toBeLessThanOrEqual(MAX_SCENE_DIM_MM)
    expect(layout.boundsMm.thicknessY).toBeLessThanOrEqual(MAX_SCENE_DIM_MM)
    expect(layout.boundsMm.widthZ).toBeLessThanOrEqual(MAX_SCENE_DIM_MM)
    assertFiniteLayout(layout)
  })
})
