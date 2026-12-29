// Pure domain 3D board layout model converting micrometer cutting-board designs into
// millimeter-space plank descriptors aligned with BoardCanvas.
import { SPECIES } from '../shared/species'
import type { BoardStrip, CuttingBoardDesignV1, GrainMode, SpeciesId } from './types'

const UM_PER_MM = 1000

/** Maximum millimeter extent along any axis before uniform downscaling. */
export const MAX_SCENE_DIM_MM = 5000

/** Default eased-edge bevel size in millimeters for future edge-profile geometry. */
export const DEFAULT_EASED_BEVEL_MM = 0.45

const FALLBACK_COLOR_HEX = '#a68967'

const SPECIES_COLOR_BY_ID: ReadonlyMap<string, string> = new Map(
  SPECIES.map((species) => [species.id, species.color]),
)

export type SurfaceGrainKind = 'face' | 'edge' | 'end'

export type Vec3Mm = {
  x: number
  y: number
  z: number
}

export type BoardElementFaces3D = {
  px: SurfaceGrainKind
  nx: SurfaceGrainKind
  py: SurfaceGrainKind
  ny: SurfaceGrainKind
  pz: SurfaceGrainKind
  nz: SurfaceGrainKind
}

export type BoardElement3D = {
  id: string
  sourceStripId: string
  stripIndex: number
  speciesId: SpeciesId
  colorHex: string
  invalid: boolean
  centerMm: Vec3Mm
  sizeMm: Vec3Mm
  faces: BoardElementFaces3D
  ringParity: 1 | -1
}

export type EdgeProfileKind3D = 'eased' | 'chamfer' | 'roundover'

export type EdgeProfileSpec3D =
  | { kind: 'eased'; bevelMm: number }
  | { kind: 'chamfer'; bevelMm: number }
  | { kind: 'roundover'; radiusMm: number }

export type SurfaceFeatureKind3D = 'juice-groove' | 'finger-grip'

export type SurfaceFeatureSpec3D =
  | {
      kind: 'juice-groove'
      face: 'py' | 'ny'
      insetMm: number
      widthMm: number
      depthMm: number
    }
  | {
      kind: 'finger-grip'
      side: 'px' | 'nx' | 'pz' | 'nz'
      widthMm: number
      depthMm: number
    }

export type BoardBounds3D = {
  lengthX: number
  thicknessY: number
  widthZ: number
}

export type Board3DLayout = {
  empty: boolean
  scaleFactor: number
  boundsMm: BoardBounds3D
  elements: BoardElement3D[]
  edgeProfile: EdgeProfileSpec3D
  features: SurfaceFeatureSpec3D[]
}

function isPositiveFinite(value: number): boolean {
  return Number.isFinite(value) && value > 0
}

function defaultEdgeProfile(): EdgeProfileSpec3D {
  return { kind: 'eased', bevelMm: DEFAULT_EASED_BEVEL_MM }
}

function emptyLayout(): Board3DLayout {
  return {
    empty: true,
    scaleFactor: 1,
    boundsMm: { lengthX: 0, thicknessY: 0, widthZ: 0 },
    elements: [],
    edgeProfile: defaultEdgeProfile(),
    features: [],
  }
}

function grainFacesForMode(grain: GrainMode): BoardElementFaces3D {
  if (grain === 'edge') {
    return {
      px: 'end',
      nx: 'end',
      py: 'edge',
      ny: 'edge',
      pz: 'face',
      nz: 'face',
    }
  }
  return {
    px: 'end',
    nx: 'end',
    py: 'face',
    ny: 'face',
    pz: 'edge',
    nz: 'edge',
  }
}

function resolveStripColorHex(speciesId: SpeciesId): string {
  return SPECIES_COLOR_BY_ID.get(speciesId) ?? FALLBACK_COLOR_HEX
}

function computeUniformScaleFactor(maxRawMm: number): number {
  if (maxRawMm <= MAX_SCENE_DIM_MM) return 1
  const rawScale = MAX_SCENE_DIM_MM / maxRawMm
  // Guard against 1-ULP IEEE-754 overshoot above MAX_SCENE_DIM_MM.
  return maxRawMm * rawScale > MAX_SCENE_DIM_MM ? rawScale * (1 - Number.EPSILON) : rawScale
}

/**
 * Converts a micrometer CuttingBoardDesignV1 into a centered millimeter 3D layout
 * aligned with BoardCanvas (Strip #1 at -widthZ/2 to Strip #N at +widthZ/2).
 */
export function buildBoard3DLayout(
  design: CuttingBoardDesignV1,
  invalidStripIds: ReadonlySet<string> = new Set(),
): Board3DLayout {
  if (!isPositiveFinite(design.finishedLengthUm) || !isPositiveFinite(design.finishedThicknessUm)) {
    return emptyLayout()
  }

  const validStrips: BoardStrip[] = design.strips.filter((strip) => isPositiveFinite(strip.widthUm))
  if (validStrips.length === 0) {
    return emptyLayout()
  }

  let rawWidthUm = 0
  for (const strip of validStrips) {
    rawWidthUm += strip.widthUm
  }
  if (!isPositiveFinite(rawWidthUm)) {
    return emptyLayout()
  }

  const rawLengthMm = design.finishedLengthUm / UM_PER_MM
  const rawThicknessMm = design.finishedThicknessUm / UM_PER_MM
  const rawWidthMm = rawWidthUm / UM_PER_MM
  const maxRawMm = Math.max(rawLengthMm, rawThicknessMm, rawWidthMm)
  if (!isPositiveFinite(maxRawMm)) {
    return emptyLayout()
  }

  const scaleFactor = computeUniformScaleFactor(maxRawMm)
  const lengthX = rawLengthMm * scaleFactor
  const thicknessY = rawThicknessMm * scaleFactor
  const widthZ = rawWidthMm * scaleFactor

  const faces = grainFacesForMode(design.grain)
  const elements: BoardElement3D[] = []
  let cursorZ = -widthZ / 2

  for (let index = 0; index < validStrips.length; index++) {
    const strip = validStrips[index]
    if (!strip) continue
    const stripWidthMm = (strip.widthUm / UM_PER_MM) * scaleFactor
    const centerZ = cursorZ + stripWidthMm / 2
    cursorZ += stripWidthMm

    elements.push({
      id: strip.id,
      sourceStripId: strip.id,
      stripIndex: index,
      speciesId: strip.speciesId,
      colorHex: resolveStripColorHex(strip.speciesId),
      invalid: invalidStripIds.has(strip.id),
      centerMm: { x: 0, y: 0, z: centerZ },
      sizeMm: { x: lengthX, y: thicknessY, z: stripWidthMm },
      faces: { ...faces },
      ringParity: index % 2 === 0 ? 1 : -1,
    })
  }

  return {
    empty: false,
    scaleFactor,
    boundsMm: { lengthX, thicknessY, widthZ },
    elements,
    edgeProfile: defaultEdgeProfile(),
    features: [],
  }
}
