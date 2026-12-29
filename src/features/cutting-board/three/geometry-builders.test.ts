import { describe, expect, it } from 'vitest'
import type { Board3DLayout, BoardElement3D, Vec3Mm } from '@/domain/cutting-board/board-3d-model'
import {
  buildBoardPlankGeometries,
  buildEasedPlankGeometry,
  buildInvalidTopOutlineGeometry,
  buildSelectionCageGeometry,
  END_GRAIN_UV_MM,
  GRAIN_UV_ACROSS_MM,
  GRAIN_UV_ALONG_MM,
  INSTANCED_ELEMENT_THRESHOLD,
  INVALID_OUTLINE_OFFSET_Y_MM,
  SELECTION_CAGE_OFFSET_MM,
} from './geometry-builders'

function makeElement(overrides: Partial<BoardElement3D> = {}): BoardElement3D {
  return {
    id: 'strip-1',
    sourceStripId: 'strip-1',
    stripIndex: 0,
    speciesId: 'walnut',
    colorHex: '#5c4033',
    invalid: false,
    centerMm: { x: 0, y: 0, z: 0 },
    sizeMm: { x: 400, y: 31.75, z: 50.8 },
    faces: {
      px: 'end',
      nx: 'end',
      py: 'face',
      ny: 'face',
      pz: 'edge',
      nz: 'edge',
    },
    ringParity: 1,
    ...overrides,
  }
}

function makeLayout(elements: BoardElement3D[], bevelMm = 0.45): Board3DLayout {
  return {
    empty: elements.length === 0,
    scaleFactor: 1,
    boundsMm: { lengthX: 400, thicknessY: 31.75, widthZ: 100 },
    elements,
    edgeProfile: { kind: 'eased', bevelMm },
    features: [],
  }
}

function uvDensityForGroup(
  geometry: ReturnType<typeof buildEasedPlankGeometry>,
  groupIndex: number,
  posAxis: 0 | 1 | 2,
  uvAxis: 0 | 1,
): number {
  const group = geometry.groups.find((g) => g.materialIndex === groupIndex)
  if (!group) throw new Error(`Missing group ${groupIndex}`)
  const index = geometry.getIndex()
  if (!index) throw new Error('Expected indexed geometry')
  const pos = geometry.getAttribute('position')
  const uv = geometry.getAttribute('uv')

  // First quad of each group contains the 4 main face vertices.
  const seen = new Set<number>()
  for (let i = group.start; i < group.start + 6; i++) {
    seen.add(index.getX(i))
  }
  const verts = [...seen]
  let minP = Infinity
  let maxP = -Infinity
  let minU = Infinity
  let maxU = -Infinity
  for (const v of verts) {
    const p = pos.array[v * 3 + posAxis] ?? 0
    const u = uv.array[v * 2 + uvAxis] ?? 0
    if (p < minP) minP = p
    if (p > maxP) maxP = p
    if (u < minU) minU = u
    if (u > maxU) maxU = u
  }
  return (maxU - minU) / (maxP - minP)
}

function signedVolume(geometry: ReturnType<typeof buildEasedPlankGeometry>): number {
  const index = geometry.getIndex()
  if (!index) throw new Error('Expected indexed geometry')
  const pos = geometry.getAttribute('position')
  let total = 0
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i) * 3
    const b = index.getX(i + 1) * 3
    const c = index.getX(i + 2) * 3
    const ax = pos.array[a] ?? 0
    const ay = pos.array[a + 1] ?? 0
    const az = pos.array[a + 2] ?? 0
    const bx = pos.array[b] ?? 0
    const by = pos.array[b + 1] ?? 0
    const bz = pos.array[b + 2] ?? 0
    const cx = pos.array[c] ?? 0
    const cy = pos.array[c + 1] ?? 0
    const cz = pos.array[c + 2] ?? 0
    total +=
      ax * (by * cz - bz * cy) +
      ay * (bz * cx - bx * cz) +
      az * (bx * cy - by * cx)
  }
  return total / 6
}

describe('buildEasedPlankGeometry', () => {
  it('matches the requested bounding box within 1e-4 mm', () => {
    const sizeMm: Vec3Mm = { x: 457.2, y: 31.75, z: 50.8 }
    const geom = buildEasedPlankGeometry(sizeMm, 0.45)

    expect(geom.boundingBox).not.toBeNull()
    const box = geom.boundingBox!
    expect(box.min.x).toBeCloseTo(-sizeMm.x / 2, 4)
    expect(box.min.y).toBeCloseTo(-sizeMm.y / 2, 4)
    expect(box.min.z).toBeCloseTo(-sizeMm.z / 2, 4)
    expect(box.max.x).toBeCloseTo(sizeMm.x / 2, 4)
    expect(box.max.y).toBeCloseTo(sizeMm.y / 2, 4)
    expect(box.max.z).toBeCloseTo(sizeMm.z / 2, 4)

    geom.dispose()
  })

  it('produces 24 vertices, 6 non-overlapping groups covering all triangles, and positive volume', () => {
    const sizeMm: Vec3Mm = { x: 300, y: 25, z: 40 }
    const geom = buildEasedPlankGeometry(sizeMm, 0.45)

    const pos = geom.getAttribute('position')
    const index = geom.getIndex()
    expect(pos.count).toBe(24)
    expect(index).not.toBeNull()
    expect(index!.count).toBe(132) // 44 triangles

    expect(geom.groups).toHaveLength(6)
    const materialIndices = geom.groups.map((g) => g.materialIndex).sort()
    expect(materialIndices).toEqual([0, 1, 2, 3, 4, 5])

    const covered = new Set<number>()
    for (const g of geom.groups) {
      expect(g.count % 3).toBe(0)
      expect(g.count).toBeGreaterThan(0)
      for (let i = g.start; i < g.start + g.count; i++) {
        expect(covered.has(i)).toBe(false)
        covered.add(i)
      }
    }
    expect(covered.size).toBe(index!.count)

    // Positive signed volume proves watertight outward-facing winding.
    const boxVolume = sizeMm.x * sizeMm.y * sizeMm.z
    const vol = signedVolume(geom)
    expect(vol).toBeGreaterThan(boxVolume * 0.9)
    expect(vol).toBeLessThan(boxVolume)

    geom.dispose()
  })

  it('produces finite unit-length outward normals and finite UVs', () => {
    const geom = buildEasedPlankGeometry({ x: 250, y: 20, z: 30 }, 0.45)
    const pos = geom.getAttribute('position')
    const norm = geom.getAttribute('normal')
    const uv = geom.getAttribute('uv')

    expect(norm.count).toBe(pos.count)
    expect(uv.count).toBe(pos.count)

    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i)
      const py = pos.getY(i)
      const pz = pos.getZ(i)
      const nx = norm.getX(i)
      const ny = norm.getY(i)
      const nz = norm.getZ(i)

      expect(Number.isFinite(nx)).toBe(true)
      expect(Number.isFinite(ny)).toBe(true)
      expect(Number.isFinite(nz)).toBe(true)
      expect(Math.hypot(nx, ny, nz)).toBeCloseTo(1, 5)
      // Dot with position vector from origin must be positive (outward normal).
      expect(px * nx + py * ny + pz * nz).toBeGreaterThan(0)

      expect(Number.isFinite(uv.getX(i))).toBe(true)
      expect(Number.isFinite(uv.getY(i))).toBe(true)
    }

    geom.dispose()
  })

  it('maintains identical UV density per millimeter across 3.175 mm and 100 mm strips', () => {
    const narrow = buildEasedPlankGeometry({ x: 400, y: 31.75, z: 3.175 }, 0.45)
    const wide = buildEasedPlankGeometry({ x: 400, y: 31.75, z: 100 }, 0.45)

    // +Y face (group 2): grain along X (120 mm), across Z (60 mm)
    expect(uvDensityForGroup(narrow, 2, 0, 0)).toBeCloseTo(1 / GRAIN_UV_ALONG_MM, 6)
    expect(uvDensityForGroup(wide, 2, 0, 0)).toBeCloseTo(1 / GRAIN_UV_ALONG_MM, 6)
    expect(uvDensityForGroup(narrow, 2, 2, 1)).toBeCloseTo(1 / GRAIN_UV_ACROSS_MM, 6)
    expect(uvDensityForGroup(wide, 2, 2, 1)).toBeCloseTo(1 / GRAIN_UV_ACROSS_MM, 6)

    // +Z side face (group 4): grain along X (120 mm), across Y (60 mm)
    expect(uvDensityForGroup(narrow, 4, 0, 0)).toBeCloseTo(1 / GRAIN_UV_ALONG_MM, 6)
    expect(uvDensityForGroup(wide, 4, 0, 0)).toBeCloseTo(1 / GRAIN_UV_ALONG_MM, 6)
    expect(uvDensityForGroup(narrow, 4, 1, 1)).toBeCloseTo(1 / GRAIN_UV_ACROSS_MM, 6)
    expect(uvDensityForGroup(wide, 4, 1, 1)).toBeCloseTo(1 / GRAIN_UV_ACROSS_MM, 6)

    // +X end-grain face (group 0): 60 mm × 60 mm
    expect(uvDensityForGroup(narrow, 0, 2, 0)).toBeCloseTo(1 / END_GRAIN_UV_MM, 6)
    expect(uvDensityForGroup(wide, 0, 2, 0)).toBeCloseTo(1 / END_GRAIN_UV_MM, 6)
    expect(uvDensityForGroup(narrow, 0, 1, 1)).toBeCloseTo(1 / END_GRAIN_UV_MM, 6)
    expect(uvDensityForGroup(wide, 0, 1, 1)).toBeCloseTo(1 / END_GRAIN_UV_MM, 6)

    narrow.dispose()
    wide.dispose()
  })

  it('clamps excessive bevels on ultra-thin strips so geometry remains valid', () => {
    const sizeMm: Vec3Mm = { x: 200, y: 15, z: 3.175 }
    const geom = buildEasedPlankGeometry(sizeMm, 5.0)
    const box = geom.boundingBox!
    expect(box.min.z).toBeCloseTo(-sizeMm.z / 2, 4)
    expect(box.max.z).toBeCloseTo(sizeMm.z / 2, 4)

    // Check +Z main face half-width across Z equals clamped bevel (20% of 3.175 = 0.635 mm).
    const pos = geom.getAttribute('position')
    // Vertex 8 is py0 at (-ix, +hy, +iz)
    const iz = pos.getZ(8)
    expect(iz).toBeCloseTo(sizeMm.z / 2 - sizeMm.z * 0.2, 4)
    expect(iz).toBeGreaterThan(0)
    expect(signedVolume(geom)).toBeGreaterThan(0)

    geom.dispose()
  })
})

describe('buildSelectionCageGeometry', () => {
  it('expands bounds outward by +0.15 mm on every side', () => {
    const el = makeElement({ sizeMm: { x: 300, y: 25, z: 40 } })
    const cage = buildSelectionCageGeometry(el)
    const box = cage.boundingBox!

    expect(box.min.x).toBeCloseTo(-150 - SELECTION_CAGE_OFFSET_MM, 4)
    expect(box.max.x).toBeCloseTo(150 + SELECTION_CAGE_OFFSET_MM, 4)
    expect(box.min.y).toBeCloseTo(-12.5 - SELECTION_CAGE_OFFSET_MM, 4)
    expect(box.max.y).toBeCloseTo(12.5 + SELECTION_CAGE_OFFSET_MM, 4)
    expect(box.min.z).toBeCloseTo(-20 - SELECTION_CAGE_OFFSET_MM, 4)
    expect(box.max.z).toBeCloseTo(20 + SELECTION_CAGE_OFFSET_MM, 4)

    cage.dispose()
  })
})

describe('buildInvalidTopOutlineGeometry', () => {
  it('builds a closed top-face outline lifted +0.18 mm with monotonic line distances', () => {
    const el = makeElement({ sizeMm: { x: 300, y: 25, z: 40 } })
    const outline = buildInvalidTopOutlineGeometry(el)
    const pos = outline.getAttribute('position')
    const dist = outline.getAttribute('lineDistance')

    expect(pos.count).toBe(5)
    expect(dist.count).toBe(5)
    expect(outline.boundingBox!.min.y).toBeCloseTo(12.5 + INVALID_OUTLINE_OFFSET_Y_MM, 4)
    expect(outline.boundingBox!.max.y).toBeCloseTo(12.5 + INVALID_OUTLINE_OFFSET_Y_MM, 4)

    // Closed loop: last point matches first point
    expect(pos.getX(4)).toBeCloseTo(pos.getX(0), 6)
    expect(pos.getZ(4)).toBeCloseTo(pos.getZ(0), 6)

    // Monotonic perimeter distance totaling 2 * (300 + 40) = 680 mm
    expect(dist.getX(0)).toBe(0)
    expect(dist.getX(4)).toBeCloseTo(680, 4)
    for (let i = 1; i < dist.count; i++) {
      expect(dist.getX(i)).toBeGreaterThan(dist.getX(i - 1))
    }

    outline.dispose()
  })
})

describe('buildBoardPlankGeometries', () => {
  it('maps disposable geometry records to sourceStripId and sets useInstancing threshold', () => {
    const els = [
      makeElement({ id: 'e-1', sourceStripId: 'strip-a' }),
      makeElement({ id: 'e-2', sourceStripId: 'strip-b', stripIndex: 1 }),
    ]
    const result = buildBoardPlankGeometries(makeLayout(els))

    expect(result.records).toHaveLength(2)
    expect(result.records.map((r) => r.sourceStripId)).toEqual(['strip-a', 'strip-b'])
    expect(result.instancedThreshold).toBe(INSTANCED_ELEMENT_THRESHOLD)
    expect(result.useInstancing).toBe(false)

    result.dispose()

    const many = Array.from({ length: INSTANCED_ELEMENT_THRESHOLD }, (_, i) =>
      makeElement({ id: `e-${i}`, sourceStripId: `strip-${i}`, stripIndex: i }),
    )
    const instanced = buildBoardPlankGeometries(makeLayout(many))
    expect(instanced.useInstancing).toBe(true)
    instanced.dispose()
  })
})
