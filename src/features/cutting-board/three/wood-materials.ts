// Procedural 256×256 canvas wood-grain material bank (face, edge, end) with
// deterministic lightness modulation and a flat matte fallback when 2D canvas is unavailable.
import {
  CanvasTexture,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three'
import type { BoardElement3D, SurfaceGrainKind } from '@/domain/cutting-board/board-3d-model'

export const WOOD_TEXTURE_SIZE = 256
const MAX_LIGHTNESS_DELTA = 0.07
const ROUGHNESS = 0.75
const METALNESS = 0
const BUMP_SCALE = 0.12
const TEXTURE_ANISOTROPY = 2
const TWO_PI = Math.PI * 2

export type WoodMaterialBankOptions = {
  createCanvas?: () => HTMLCanvasElement | null
}

type Rgb = {
  r: number
  g: number
  b: number
}

type Hsl = {
  h: number
  s: number
  l: number
}

type MaterialCacheEntry = {
  material: MeshStandardMaterial
  texture: CanvasTexture | null
}

export type FaceMaterialTuple = [
  MeshStandardMaterial,
  MeshStandardMaterial,
  MeshStandardMaterial,
  MeshStandardMaterial,
  MeshStandardMaterial,
  MeshStandardMaterial,
]

function defaultCreateCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return null
  }
  return document.createElement('canvas')
}

function hashString(input: string): number {
  let hash = 2166136261
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function parseHexColor(hex: string): Rgb {
  const normalized = hex.trim().replace(/^#/, '')
  const expanded =
    normalized.length === 3
      ? `${normalized[0]}${normalized[0]}${normalized[1]}${normalized[1]}${normalized[2]}${normalized[2]}`
      : normalized
  const parsed = Number.parseInt(expanded, 16)
  if (!Number.isFinite(parsed) || expanded.length !== 6) {
    return { r: 166, g: 137, b: 103 }
  }
  return {
    r: (parsed >> 16) & 255,
    g: (parsed >> 8) & 255,
    b: parsed & 255,
  }
}

function rgbToHsl(rgb: Rgb): Hsl {
  const r = rgb.r / 255
  const g = rgb.g / 255
  const b = rgb.b / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const delta = max - min
  const l = (max + min) / 2

  if (delta === 0) {
    return { h: 0, s: 0, l }
  }

  const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min)
  let h: number
  if (max === r) {
    h = ((g - b) / delta + (g < b ? 6 : 0)) / 6
  } else if (max === g) {
    h = ((b - r) / delta + 2) / 6
  } else {
    h = ((r - g) / delta + 4) / 6
  }
  return { h, s, l }
}

function hueToChannel(p: number, q: number, tInput: number): number {
  let t = tInput
  if (t < 0) t += 1
  if (t > 1) t -= 1
  if (t < 1 / 6) return p + (q - p) * 6 * t
  if (t < 1 / 2) return q
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6
  return p
}

function hslToRgb(hsl: Hsl): Rgb {
  if (hsl.s === 0) {
    const v = Math.round(hsl.l * 255)
    return { r: v, g: v, b: v }
  }
  const q = hsl.l < 0.5 ? hsl.l * (1 + hsl.s) : hsl.l + hsl.s - hsl.l * hsl.s
  const p = 2 * hsl.l - q
  return {
    r: Math.round(hueToChannel(p, q, hsl.h + 1 / 3) * 255),
    g: Math.round(hueToChannel(p, q, hsl.h) * 255),
    b: Math.round(hueToChannel(p, q, hsl.h - 1 / 3) * 255),
  }
}

function clamp01(value: number): number {
  if (value <= 0) return 0
  if (value >= 1) return 1
  return value
}

function clampSignedUnit(value: number): number {
  if (value <= -1) return -1
  if (value >= 1) return 1
  return value
}

function sampleGrainDelta(
  grainKind: SurfaceGrainKind,
  u: number,
  v: number,
  ringParity: 1 | -1,
  phase: number,
): number {
  if (grainKind === 'face') {
    // Sweeping tileable cathedral arcs along U with subtle pores.
    const arch = Math.cos(TWO_PI * (v - 0.5))
    const warp =
      0.22 * Math.sin(TWO_PI * u + phase) +
      0.08 * Math.sin(TWO_PI * 2 * u - phase * 0.7)
    const cathedral = Math.sin(TWO_PI * (6 * (v + 0.18 * arch * arch + warp)))
    const fineBand = Math.sin(TWO_PI * (14 * v + 0.35 * Math.sin(TWO_PI * u + phase)))
    const pores =
      Math.sin(TWO_PI * (19 * u + 3 * v + phase)) * Math.sin(TWO_PI * (27 * v + phase * 0.3))
    return clampSignedUnit(0.58 * cathedral + 0.24 * fineBand - 0.18 * Math.max(0, pores))
  }

  if (grainKind === 'edge') {
    // Tight parallel longitudinal fibers running along U.
    const slightWobble = 0.04 * Math.sin(TWO_PI * u + phase)
    const primaryFibers = Math.sin(TWO_PI * (18 * (v + slightWobble) + phase * 0.25))
    const secondaryFibers = Math.sin(TWO_PI * (34 * v + 0.06 * Math.cos(TWO_PI * u)))
    const subtleTone = Math.sin(TWO_PI * (4 * v + phase))
    return clampSignedUnit(0.55 * primaryFibers + 0.25 * secondaryFibers + 0.2 * subtleTone)
  }

  // End grain: concentric curved growth-ring arcs flipped vertically by ringParity.
  // CanvasTexture defaults to flipY = true, so canvas row y = 0 (v = 0) maps to
  // UV v = 1 (top / +Y) and y = size - 1 (v ≈ 1) maps to UV v = 0 (bottom / -Y).
  // ringParity === 1 uses 1.35 - v (pith below canvas / -Y) so rings arch upward;
  // ringParity === -1 uses v + 0.35 (pith above canvas / +Y) so rings arch downward.
  const du = u - 0.5
  const dv = ringParity === 1 ? 1.35 - v : v + 0.35
  const radial = Math.hypot(du * 1.15, dv)
  const wobble = 0.015 * Math.sin(TWO_PI * (2 * u + phase)) + 0.01 * Math.cos(TWO_PI * 3 * v)
  const rings = Math.sin(TWO_PI * (10.5 * (radial + wobble)))
  const rays = Math.sin(TWO_PI * (12 * Math.atan2(du, dv)))
  return clampSignedUnit(0.84 * rings + 0.16 * rays)
}

function paintWoodCanvas(
  canvas: HTMLCanvasElement,
  speciesId: string,
  colorHex: string,
  grainKind: SurfaceGrainKind,
  ringParity: 1 | -1,
): boolean {
  canvas.width = WOOD_TEXTURE_SIZE
  canvas.height = WOOD_TEXTURE_SIZE

  const ctx = canvas.getContext?.('2d') ?? null
  if (!ctx || typeof ctx.createImageData !== 'function' || typeof ctx.putImageData !== 'function') {
    return false
  }

  const baseHsl = rgbToHsl(parseHexColor(colorHex))
  const imageData = ctx.createImageData(WOOD_TEXTURE_SIZE, WOOD_TEXTURE_SIZE)
  const data = imageData.data
  const phase = (hashString(`${speciesId}:${grainKind}`) % 1000) / 1000 * TWO_PI

  for (let y = 0; y < WOOD_TEXTURE_SIZE; y++) {
    const v = y / WOOD_TEXTURE_SIZE
    for (let x = 0; x < WOOD_TEXTURE_SIZE; x++) {
      const u = x / WOOD_TEXTURE_SIZE
      const delta = sampleGrainDelta(grainKind, u, v, ringParity, phase)
      const modulated = hslToRgb({
        h: baseHsl.h,
        s: baseHsl.s,
        l: clamp01(baseHsl.l + delta * MAX_LIGHTNESS_DELTA),
      })
      const offset = (y * WOOD_TEXTURE_SIZE + x) * 4
      data[offset] = modulated.r
      data[offset + 1] = modulated.g
      data[offset + 2] = modulated.b
      data[offset + 3] = 255
    }
  }

  ctx.putImageData(imageData, 0, 0)
  return true
}

/**
 * Caches procedural 256×256 canvas-backed MeshStandardMaterials keyed by
 * `${speciesId}:${grainKind}:${ringParity}`, falling back cleanly to flat matte
 * species-colored materials when 2D canvas contexts are unavailable (e.g. jsdom).
 */
export class WoodMaterialBank {
  private readonly createCanvas: () => HTMLCanvasElement | null
  private readonly cache = new Map<string, MaterialCacheEntry>()

  constructor(options: WoodMaterialBankOptions = {}) {
    this.createCanvas = options.createCanvas ?? defaultCreateCanvas
  }

  getMaterial(
    speciesId: string,
    colorHex: string,
    grainKind: SurfaceGrainKind,
    ringParity: 1 | -1,
  ): MeshStandardMaterial {
    const key = `${speciesId}:${grainKind}:${ringParity}`
    const existing = this.cache.get(key)
    if (existing) {
      return existing.material
    }

    const canvas = this.createCanvas()
    const painted = canvas ? paintWoodCanvas(canvas, speciesId, colorHex, grainKind, ringParity) : false

    if (canvas && painted) {
      const texture = new CanvasTexture(canvas)
      texture.wrapS = RepeatWrapping
      texture.wrapT = RepeatWrapping
      texture.colorSpace = SRGBColorSpace
      texture.anisotropy = TEXTURE_ANISOTROPY
      texture.needsUpdate = true

      const material = new MeshStandardMaterial({
        map: texture,
        color: '#ffffff',
        roughness: ROUGHNESS,
        metalness: METALNESS,
        bumpMap: texture,
        bumpScale: BUMP_SCALE,
      })

      this.cache.set(key, { material, texture })
      return material
    }

    const fallbackMaterial = new MeshStandardMaterial({
      color: colorHex,
      roughness: ROUGHNESS,
      metalness: METALNESS,
    })

    this.cache.set(key, { material: fallbackMaterial, texture: null })
    return fallbackMaterial
  }

  /**
   * Returns a 6-tuple of materials aligned with `PLANK_FACE_GROUPS`:
   * `[+X, -X, +Y, -Y, +Z, -Z]`.
   */
  getFaceMaterials(element: BoardElement3D): FaceMaterialTuple {
    const { speciesId, colorHex, faces, ringParity } = element
    return [
      this.getMaterial(speciesId, colorHex, faces.px, ringParity),
      this.getMaterial(speciesId, colorHex, faces.nx, ringParity),
      this.getMaterial(speciesId, colorHex, faces.py, ringParity),
      this.getMaterial(speciesId, colorHex, faces.ny, ringParity),
      this.getMaterial(speciesId, colorHex, faces.pz, ringParity),
      this.getMaterial(speciesId, colorHex, faces.nz, ringParity),
    ]
  }

  get size(): number {
    return this.cache.size
  }

  dispose(): void {
    for (const entry of this.cache.values()) {
      entry.texture?.dispose()
      entry.material.dispose()
    }
    this.cache.clear()
  }
}
