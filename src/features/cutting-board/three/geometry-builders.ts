// Pure Three.js BufferGeometry builders for eased-edge planks, selection cages,
// and dashed invalid-strip outlines using world-millimeter UV scaling.
import { BoxGeometry, BufferGeometry, EdgesGeometry, Float32BufferAttribute } from 'three'
import type { Board3DLayout, BoardElement3D, Vec3Mm } from '@/domain/cutting-board/board-3d-model'

/** Element count at or above which callers should switch to InstancedMesh rendering. */
export const INSTANCED_ELEMENT_THRESHOLD = 48

/** Millimeter repeat period along the grain direction for side/face UV coordinates. */
export const GRAIN_UV_ALONG_MM = 120

/** Millimeter repeat period across the grain direction for side/face UV coordinates. */
export const GRAIN_UV_ACROSS_MM = 60

/** Millimeter repeat period for end-grain UV coordinates (+X / -X faces). */
export const END_GRAIN_UV_MM = 60

/** Outward offset (mm) applied on every axis for the selected-strip cage. */
export const SELECTION_CAGE_OFFSET_MM = 0.15

/** Upward offset (mm) above +sizeMm.y/2 for the dashed invalid-strip top outline. */
export const INVALID_OUTLINE_OFFSET_Y_MM = 0.18

/** Material group slot indices matching BoardElementFaces3D order: +X, -X, +Y, -Y, +Z, -Z. */
export const PLANK_FACE_GROUPS = {
  px: 0,
  nx: 1,
  py: 2,
  ny: 3,
  pz: 4,
  nz: 5,
} as const

export type BoardPlankGeometryRecord = {
  elementId: string
  sourceStripId: string
  geometry: BufferGeometry
  dispose: () => void
}

export type BoardPlankGeometriesResult = {
  records: BoardPlankGeometryRecord[]
  useInstancing: boolean
  instancedThreshold: number
  dispose: () => void
}

function clampBevelMm(sizeMm: Vec3Mm, bevelMm: number): number {
  return Math.max(0, Math.min(bevelMm, sizeMm.x * 0.2, sizeMm.y * 0.2, sizeMm.z * 0.2))
}

/**
 * Builds a watertight 24-vertex beveled rectangular prism centered at the local origin
 * with bounding box exactly matching `sizeMm` and 6 non-overlapping material groups:
 *   0: +X (end grain, 60 × 60 mm UV scale)
 *   1: -X (end grain, 60 × 60 mm UV scale)
 *   2: +Y (grain along X, 120 × 60 mm UV scale)
 *   3: -Y (grain along X, 120 × 60 mm UV scale)
 *   4: +Z (grain along X, 120 × 60 mm UV scale)
 *   5: -Z (grain along X, 120 × 60 mm UV scale)
 *
 * Edge bevels and corner triangles are partitioned across groups 2–5 so all 44 triangles
 * are covered exactly once with zero gaps and zero overlaps.
 */
export function buildEasedPlankGeometry(sizeMm: Vec3Mm, bevelMm: number): BufferGeometry {
  const hx = sizeMm.x / 2
  const hy = sizeMm.y / 2
  const hz = sizeMm.z / 2
  const b = clampBevelMm(sizeMm, bevelMm)
  const ix = hx - b
  const iy = hy - b
  const iz = hz - b

  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  const addVertex = (x: number, y: number, z: number, u: number, v: number): number => {
    const idx = positions.length / 3
    positions.push(x, y, z)
    uvs.push(u, v)
    return idx
  }

  const addTri = (a: number, c: number, d: number): void => {
    indices.push(a, c, d)
  }

  const addQuad = (a: number, c: number, d: number, e: number): void => {
    indices.push(a, c, d, a, d, e)
  }

  // +X face (group 0): end grain, 60 mm × 60 mm
  const px0 = addVertex(hx, -iy, iz, iz / END_GRAIN_UV_MM, -iy / END_GRAIN_UV_MM)
  const px1 = addVertex(hx, -iy, -iz, -iz / END_GRAIN_UV_MM, -iy / END_GRAIN_UV_MM)
  const px2 = addVertex(hx, iy, -iz, -iz / END_GRAIN_UV_MM, iy / END_GRAIN_UV_MM)
  const px3 = addVertex(hx, iy, iz, iz / END_GRAIN_UV_MM, iy / END_GRAIN_UV_MM)

  // -X face (group 1): end grain, 60 mm × 60 mm
  const nx0 = addVertex(-hx, -iy, -iz, -iz / END_GRAIN_UV_MM, -iy / END_GRAIN_UV_MM)
  const nx1 = addVertex(-hx, -iy, iz, iz / END_GRAIN_UV_MM, -iy / END_GRAIN_UV_MM)
  const nx2 = addVertex(-hx, iy, iz, iz / END_GRAIN_UV_MM, iy / END_GRAIN_UV_MM)
  const nx3 = addVertex(-hx, iy, -iz, -iz / END_GRAIN_UV_MM, iy / END_GRAIN_UV_MM)

  // +Y face (group 2): grain along X, 120 mm × 60 mm
  const py0 = addVertex(-ix, hy, iz, -ix / GRAIN_UV_ALONG_MM, iz / GRAIN_UV_ACROSS_MM)
  const py1 = addVertex(ix, hy, iz, ix / GRAIN_UV_ALONG_MM, iz / GRAIN_UV_ACROSS_MM)
  const py2 = addVertex(ix, hy, -iz, ix / GRAIN_UV_ALONG_MM, -iz / GRAIN_UV_ACROSS_MM)
  const py3 = addVertex(-ix, hy, -iz, -ix / GRAIN_UV_ALONG_MM, -iz / GRAIN_UV_ACROSS_MM)

  // -Y face (group 3): grain along X, 120 mm × 60 mm
  const ny0 = addVertex(-ix, -hy, -iz, -ix / GRAIN_UV_ALONG_MM, iz / GRAIN_UV_ACROSS_MM)
  const ny1 = addVertex(ix, -hy, -iz, ix / GRAIN_UV_ALONG_MM, iz / GRAIN_UV_ACROSS_MM)
  const ny2 = addVertex(ix, -hy, iz, ix / GRAIN_UV_ALONG_MM, -iz / GRAIN_UV_ACROSS_MM)
  const ny3 = addVertex(-ix, -hy, iz, -ix / GRAIN_UV_ALONG_MM, -iz / GRAIN_UV_ACROSS_MM)

  // +Z face (group 4): grain along X, 120 mm × 60 mm
  const pz0 = addVertex(-ix, -iy, hz, -ix / GRAIN_UV_ALONG_MM, -iy / GRAIN_UV_ACROSS_MM)
  const pz1 = addVertex(ix, -iy, hz, ix / GRAIN_UV_ALONG_MM, -iy / GRAIN_UV_ACROSS_MM)
  const pz2 = addVertex(ix, iy, hz, ix / GRAIN_UV_ALONG_MM, iy / GRAIN_UV_ACROSS_MM)
  const pz3 = addVertex(-ix, iy, hz, -ix / GRAIN_UV_ALONG_MM, iy / GRAIN_UV_ACROSS_MM)

  // -Z face (group 5): grain along X, 120 mm × 60 mm
  const nz0 = addVertex(ix, -iy, -hz, -ix / GRAIN_UV_ALONG_MM, -iy / GRAIN_UV_ACROSS_MM)
  const nz1 = addVertex(-ix, -iy, -hz, ix / GRAIN_UV_ALONG_MM, -iy / GRAIN_UV_ACROSS_MM)
  const nz2 = addVertex(-ix, iy, -hz, ix / GRAIN_UV_ALONG_MM, iy / GRAIN_UV_ACROSS_MM)
  const nz3 = addVertex(ix, iy, -hz, -ix / GRAIN_UV_ALONG_MM, iy / GRAIN_UV_ACROSS_MM)

  const geometry = new BufferGeometry()

  // Group 0: +X main face (2 tris)
  const g0Start = indices.length
  addQuad(px0, px1, px2, px3)
  geometry.addGroup(g0Start, indices.length - g0Start, PLANK_FACE_GROUPS.px)

  // Group 1: -X main face (2 tris)
  const g1Start = indices.length
  addQuad(nx0, nx1, nx2, nx3)
  geometry.addGroup(g1Start, indices.length - g1Start, PLANK_FACE_GROUPS.nx)

  // Group 2: +Y main face + 4 upper bevel quads + 4 upper corner tris (14 tris)
  const g2Start = indices.length
  addQuad(py0, py1, py2, py3)
  addQuad(py0, pz3, pz2, py1)
  addQuad(py1, px3, px2, py2)
  addQuad(py2, nz3, nz2, py3)
  addQuad(py3, nx3, nx2, py0)
  addTri(py1, pz2, px3)
  addTri(py2, px2, nz3)
  addTri(py3, nz2, nx3)
  addTri(py0, nx2, pz3)
  geometry.addGroup(g2Start, indices.length - g2Start, PLANK_FACE_GROUPS.py)

  // Group 3: -Y main face + 4 lower bevel quads + 4 lower corner tris (14 tris)
  const g3Start = indices.length
  addQuad(ny0, ny1, ny2, ny3)
  addQuad(ny0, nz1, nz0, ny1)
  addQuad(ny1, px1, px0, ny2)
  addQuad(ny2, pz1, pz0, ny3)
  addQuad(ny3, nx1, nx0, ny0)
  addTri(ny2, px0, pz1)
  addTri(ny1, nz0, px1)
  addTri(ny0, nx0, nz1)
  addTri(ny3, pz0, nx1)
  geometry.addGroup(g3Start, indices.length - g3Start, PLANK_FACE_GROUPS.ny)

  // Group 4: +Z main face + 2 vertical +Z bevel quads (6 tris)
  const g4Start = indices.length
  addQuad(pz0, pz1, pz2, pz3)
  addQuad(pz1, px0, px3, pz2)
  addQuad(pz0, pz3, nx2, nx1)
  geometry.addGroup(g4Start, indices.length - g4Start, PLANK_FACE_GROUPS.pz)

  // Group 5: -Z main face + 2 vertical -Z bevel quads (6 tris)
  const g5Start = indices.length
  addQuad(nz0, nz1, nz2, nz3)
  addQuad(nz0, nz3, px2, px1)
  addQuad(nz1, nx0, nx3, nz2)
  geometry.addGroup(g5Start, indices.length - g5Start, PLANK_FACE_GROUPS.nz)

  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()

  return geometry
}

/**
 * Builds a perimeter line-segment cage centered at the element's local origin,
 * expanded outward by +0.15 mm on every side. Position the resulting LineSegments
 * at `element.centerMm`.
 */
export function buildSelectionCageGeometry(element: BoardElement3D): BufferGeometry {
  const pad = SELECTION_CAGE_OFFSET_MM * 2
  const box = new BoxGeometry(
    element.sizeMm.x + pad,
    element.sizeMm.y + pad,
    element.sizeMm.z + pad,
  )
  const edges = new EdgesGeometry(box)
  box.dispose()
  edges.computeBoundingBox()
  edges.computeBoundingSphere()
  return edges
}

/**
 * Builds a closed top-face (+Y) perimeter rectangle centered at the element's local
 * origin, lifted +0.18 mm above +sizeMm.y/2. Includes a precomputed `lineDistance`
 * attribute for dashed `LineDashedMaterial` rendering. Position the resulting Line
 * at `element.centerMm`.
 */
export function buildInvalidTopOutlineGeometry(element: BoardElement3D): BufferGeometry {
  const hx = element.sizeMm.x / 2
  const hz = element.sizeMm.z / 2
  const y = element.sizeMm.y / 2 + INVALID_OUTLINE_OFFSET_Y_MM

  const positions = new Float32Array([
    -hx, y, -hz,
    hx, y, -hz,
    hx, y, hz,
    -hx, y, hz,
    -hx, y, -hz,
  ])

  const spanX = element.sizeMm.x
  const spanZ = element.sizeMm.z
  const lineDistances = new Float32Array([
    0,
    spanX,
    spanX + spanZ,
    spanX * 2 + spanZ,
    (spanX + spanZ) * 2,
  ])

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('lineDistance', new Float32BufferAttribute(lineDistances, 1))
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

/**
 * Builds disposable eased-plank geometries for every element in a Board3DLayout,
 * mapped to `sourceStripId`, along with instancing threshold metadata.
 */
export function buildBoardPlankGeometries(layout: Board3DLayout): BoardPlankGeometriesResult {
  const bevelMm =
    layout.edgeProfile.kind === 'eased' || layout.edgeProfile.kind === 'chamfer'
      ? layout.edgeProfile.bevelMm
      : 0

  const records: BoardPlankGeometryRecord[] = layout.elements.map((element) => {
    const geometry = buildEasedPlankGeometry(element.sizeMm, bevelMm)
    return {
      elementId: element.id,
      sourceStripId: element.sourceStripId,
      geometry,
      dispose: () => geometry.dispose(),
    }
  })

  return {
    records,
    useInstancing: layout.elements.length >= INSTANCED_ELEMENT_THRESHOLD,
    instancedThreshold: INSTANCED_ELEMENT_THRESHOLD,
    dispose: () => {
      for (const record of records) {
        record.dispose()
      }
    },
  }
}
