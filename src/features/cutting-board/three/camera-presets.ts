// Aspect-aware camera preset pose solver and zoom-bound helpers for the 3D board view.
import type { BoardBounds3D, Vec3Mm } from '@/domain/cutting-board/board-3d-model'

export type CameraPresetId = 'bench' | 'top' | 'end' | 'side'

export type CameraPresetMeta = {
  id: CameraPresetId
  label: string
}

export const CAMERA_PRESETS: readonly CameraPresetMeta[] = [
  { id: 'bench', label: '3/4 Bench' },
  { id: 'top', label: 'Top' },
  { id: 'end', label: 'End' },
  { id: 'side', label: 'Side' },
] as const

export type CameraZoomBounds = {
  minDistance: number
  maxDistance: number
}

export type CameraPresetPose = {
  position: Vec3Mm
  target: Vec3Mm
  up: Vec3Mm
  minDistance: number
  maxDistance: number
}

const DEG_TO_RAD = Math.PI / 180
const BENCH_AZIMUTH_RAD = 32 * DEG_TO_RAD
const BENCH_ELEVATION_RAD = 38 * DEG_TO_RAD
const FRAME_PADDING = 1.22
const MIN_FALLBACK_DIM_MM = 20
const MIN_ASPECT = 0.2

function positiveFiniteOr(value: number, fallback: number): number {
  return Number.isFinite(value) && value > 0 ? value : fallback
}

function normalize(vec: Vec3Mm): Vec3Mm {
  const len = Math.hypot(vec.x, vec.y, vec.z)
  if (len <= 0 || !Number.isFinite(len)) {
    return { x: 0, y: 0, z: 1 }
  }
  return { x: vec.x / len, y: vec.y / len, z: vec.z / len }
}

function cross(a: Vec3Mm, b: Vec3Mm): Vec3Mm {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  }
}

function presetBasis(preset: CameraPresetId): { forward: Vec3Mm; upHint: Vec3Mm } {
  switch (preset) {
    case 'top':
      // Keep camera.up at +Y to stay aligned with OrbitControls; nudge forward slightly
      // toward +Z so Strip #1 at -Z remains at the top of the screen.
      return {
        forward: normalize({ x: 0, y: 1, z: 0.001 }),
        upHint: { x: 0, y: 1, z: 0 },
      }
    case 'end':
      return {
        forward: { x: 1, y: 0, z: 0 },
        upHint: { x: 0, y: 1, z: 0 },
      }
    case 'side':
      return {
        forward: { x: 0, y: 0, z: 1 },
        upHint: { x: 0, y: 1, z: 0 },
      }
    case 'bench':
    default: {
      const cosEl = Math.cos(BENCH_ELEVATION_RAD)
      return {
        forward: normalize({
          x: Math.sin(BENCH_AZIMUTH_RAD) * cosEl,
          y: Math.sin(BENCH_ELEVATION_RAD),
          z: Math.cos(BENCH_AZIMUTH_RAD) * cosEl,
        }),
        upHint: { x: 0, y: 1, z: 0 },
      }
    }
  }
}

/**
 * Computes safe minimum and maximum orbit distances for the given board bounds.
 */
export function computeZoomBounds(boundsMm: BoardBounds3D): CameraZoomBounds {
  const lx = positiveFiniteOr(boundsMm.lengthX, MIN_FALLBACK_DIM_MM)
  const ty = positiveFiniteOr(boundsMm.thicknessY, MIN_FALLBACK_DIM_MM)
  const wz = positiveFiniteOr(boundsMm.widthZ, MIN_FALLBACK_DIM_MM)
  const radius = Math.hypot(lx, ty, wz) / 2
  return {
    minDistance: Math.max(radius * 0.35, 10),
    maxDistance: Math.max(radius * 12, 200),
  }
}

/**
 * Solves camera position, target, up vector, and zoom bounds for a preset so the full
 * board fits inside both vertical and horizontal FOV (including narrow portrait aspects).
 */
export function solveCameraPresetPose(
  preset: CameraPresetId,
  boundsMm: BoardBounds3D,
  fovDeg: number,
  aspect: number,
): CameraPresetPose {
  const hx = positiveFiniteOr(boundsMm.lengthX, MIN_FALLBACK_DIM_MM) / 2
  const hy = positiveFiniteOr(boundsMm.thicknessY, MIN_FALLBACK_DIM_MM) / 2
  const hz = positiveFiniteOr(boundsMm.widthZ, MIN_FALLBACK_DIM_MM) / 2

  const { forward, upHint } = presetBasis(preset)
  const right = normalize(cross(upHint, forward))
  const camUp = normalize(cross(forward, right))

  const projRight = Math.abs(right.x) * hx + Math.abs(right.y) * hy + Math.abs(right.z) * hz
  const projUp = Math.abs(camUp.x) * hx + Math.abs(camUp.y) * hy + Math.abs(camUp.z) * hz
  const projDepth = Math.abs(forward.x) * hx + Math.abs(forward.y) * hy + Math.abs(forward.z) * hz

  const safeFovDeg = Math.max(10, Math.min(120, positiveFiniteOr(fovDeg, 38)))
  const safeAspect = Math.max(MIN_ASPECT, positiveFiniteOr(aspect, 16 / 10))
  const tanHalfV = Math.tan((safeFovDeg * DEG_TO_RAD) / 2)
  const tanHalfH = tanHalfV * safeAspect

  const distanceV = (projUp * FRAME_PADDING) / tanHalfV
  const distanceH = (projRight * FRAME_PADDING) / tanHalfH
  const rawDistance = Math.max(distanceV, distanceH) + projDepth

  const zoomBounds = computeZoomBounds(boundsMm)
  const distance = Math.max(zoomBounds.minDistance, rawDistance)
  const maxDistance = Math.max(zoomBounds.maxDistance, distance * 2)

  return {
    position: {
      x: forward.x * distance,
      y: forward.y * distance,
      z: forward.z * distance,
    },
    target: { x: 0, y: 0, z: 0 },
    up: upHint,
    minDistance: zoomBounds.minDistance,
    maxDistance,
  }
}
