// Imperative Three.js scene controller for the cutting-board 3D view with
// strictly on-demand single-rAF rendering (0 fps idle), picking, theme sync, and dispose.
import {
  CanvasTexture,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  NoToneMapping,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  SRGBColorSpace,
  Scene,
  Spherical,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import type { BufferGeometry, Object3D } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import type { Board3DLayout, BoardBounds3D } from '@/domain/cutting-board/board-3d-model'
import {
  buildBoardPlankGeometries,
  buildInvalidTopOutlineGeometry,
  buildSelectionCageGeometry,
} from './geometry-builders'
import { solveCameraPresetPose } from './camera-presets'
import type { CameraPresetId } from './camera-presets'
import { WoodMaterialBank } from './wood-materials'

export type ResolvedThemeMode = 'light' | 'dark'

export type ThemeColors = {
  well: string
  primary: string
  danger: string
}

export type WebGLContextState = 'lost' | 'restored'

export type BoardSceneRenderer = {
  domElement: HTMLCanvasElement
  outputColorSpace: WebGLRenderer['outputColorSpace']
  toneMapping: WebGLRenderer['toneMapping']
  shadowMap: { enabled: boolean }
  renderLists?: { dispose?: () => void }
  setPixelRatio: (ratio: number) => void
  setSize: (width: number, height: number, updateStyle?: boolean) => void
  setClearColor: (color: Color | string | number, alpha?: number) => void
  render: (scene: Scene, camera: PerspectiveCamera) => void
  dispose: () => void
}

export type BoardSceneControllerOptions = {
  fovDeg?: number
  initialTheme?: ResolvedThemeMode
  initialThemeColors?: ThemeColors
  initialPreset?: CameraPresetId
  onSelectStrip?: (stripId: string) => void
  onManualOrbit?: () => void
  onContextStateChange?: (state: WebGLContextState) => void
  createCanvas?: () => HTMLCanvasElement | null
  rendererFactory?: (canvas: HTMLCanvasElement) => BoardSceneRenderer
  requestFrame?: (callback: FrameRequestCallback) => number
  cancelFrame?: (id: number) => void
}

export type BoardSceneCreateResult =
  | { ok: true; controller: BoardSceneController }
  | { ok: false; reason: 'webgl-unavailable' }

const DEFAULT_FOV_DEG = 38
const DEFAULT_LIGHT_COLORS: ThemeColors = {
  well: '#ebe6de',
  primary: '#234e70',
  danger: '#b42318',
}
export const OUTLINE_HALO_COLORS: Record<ResolvedThemeMode, string> = {
  light: '#faf8f5',
  dark: '#000000',
}

const SHADOW_OPACITY_LIGHT = 0.14
const SHADOW_OPACITY_DARK = 0.38
const CONTACT_SHADOW_OFFSET_Y_MM = 0.2
const CONTACT_SHADOW_TEXTURE_SIZE = 256
const PICK_TAP_THRESHOLD_PX = 6
const DEG_TO_RAD = Math.PI / 180
const CONTROLS_MIN_POLAR_RAD = 1e-4
const MIN_POLAR_RAD = 5 * DEG_TO_RAD
const MAX_POLAR_RAD = 175 * DEG_TO_RAD
const CAMERA_NEAR_MM = 1
const CAMERA_FAR_MM = 25000
const OUTLINE_HALO_LINE_WIDTH_PX = 5
const OUTLINE_CORE_LINE_WIDTH_PX = 2.5
const INVALID_DASH_SIZE_MM = 6
const INVALID_GAP_SIZE_MM = 4
const RENDER_ORDER_SELECTION_HALO = 10
const RENDER_ORDER_SELECTION_CORE = 11
const RENDER_ORDER_INVALID_HALO = 12
const RENDER_ORDER_INVALID_CORE = 13

/** Computes WCAG relative luminance (0..1) for a `#rgb` or `#rrggbb` hex color. */
export function relativeLuminance(hex: string): number {
  const normalized = hex.trim().replace(/^#/, '')
  const expanded =
    normalized.length === 3
      ? `${normalized[0]}${normalized[0]}${normalized[1]}${normalized[1]}${normalized[2]}${normalized[2]}`
      : normalized
  const parsed = Number.parseInt(expanded, 16)
  if (!Number.isFinite(parsed) || expanded.length !== 6) return 0
  const toLinear = (channel: number) => {
    const srgb = channel / 255
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4
  }
  const r = toLinear((parsed >> 16) & 255)
  const g = toLinear((parsed >> 8) & 255)
  const b = toLinear(parsed & 255)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Computes WCAG contrast ratio (1..21) between two hex colors. */
export function contrastRatio(hexA: string, hexB: string): number {
  const lA = relativeLuminance(hexA)
  const lB = relativeLuminance(hexB)
  const lighter = Math.max(lA, lB)
  const darker = Math.min(lA, lB)
  return (lighter + 0.05) / (darker + 0.05)
}

/** Returns the two-tone outline colors (stroke + high-contrast halo) for a theme mode. */
export function getOutlineColors(
  resolvedTheme: ResolvedThemeMode,
  colors: ThemeColors,
): { selection: string; selectionHalo: string; invalid: string; invalidHalo: string } {
  const halo = OUTLINE_HALO_COLORS[resolvedTheme]
  return {
    selection: colors.primary,
    selectionHalo: halo,
    invalid: colors.danger,
    invalidHalo: halo,
  }
}

const EMPTY_BOUNDS: BoardBounds3D = { lengthX: 0, thicknessY: 0, widthZ: 0 }

type ActivePointer = {
  pointerId: number
  lastX: number
  lastY: number
  totalTravel: number
  multiTouch: boolean
}

function defaultCreateCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return null
  }
  return document.createElement('canvas')
}

function createContactShadowTexture(
  createCanvas: () => HTMLCanvasElement | null,
): CanvasTexture | null {
  const canvas = createCanvas()
  if (!canvas) return null
  canvas.width = CONTACT_SHADOW_TEXTURE_SIZE
  canvas.height = CONTACT_SHADOW_TEXTURE_SIZE
  const ctx = canvas.getContext?.('2d') ?? null
  if (!ctx || typeof ctx.createRadialGradient !== 'function') {
    return null
  }
  const half = CONTACT_SHADOW_TEXTURE_SIZE / 2
  const gradient = ctx.createRadialGradient(half, half, half * 0.12, half, half, half)
  gradient.addColorStop(0, 'rgba(0, 0, 0, 1)')
  gradient.addColorStop(0.58, 'rgba(0, 0, 0, 0.42)')
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, CONTACT_SHADOW_TEXTURE_SIZE, CONTACT_SHADOW_TEXTURE_SIZE)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.needsUpdate = true
  return texture
}

function readViewportSize(canvas: HTMLCanvasElement): { width: number; height: number } {
  const rect = typeof canvas.getBoundingClientRect === 'function' ? canvas.getBoundingClientRect() : null
  const width = rect && rect.width > 0 ? rect.width : canvas.clientWidth || canvas.width || 640
  const height = rect && rect.height > 0 ? rect.height : canvas.clientHeight || canvas.height || 400
  return {
    width: Math.max(1, width),
    height: Math.max(1, height),
  }
}

function defaultRequestFrame(callback: FrameRequestCallback): number {
  return window.requestAnimationFrame(callback)
}

function defaultCancelFrame(id: number): void {
  window.cancelAnimationFrame(id)
}

function disposeGroupGeometries(group: Group): void {
  const disposed = new Set<BufferGeometry>()
  for (const child of group.children) {
    const geom = (child as Object3D & { geometry?: BufferGeometry }).geometry
    if (geom && !disposed.has(geom)) {
      disposed.add(geom)
      geom.dispose()
    }
  }
  group.clear()
}

function toLineSegmentsGeometryFromPairs(source: BufferGeometry): LineSegmentsGeometry {
  const position = source.getAttribute('position')
  const lineGeom = new LineSegmentsGeometry()
  if (position && position.array.length >= 6) {
    lineGeom.setPositions(position.array as Float32Array)
  }
  source.dispose()
  return lineGeom
}

function toLineSegmentsGeometryFromClosedPolyline(source: BufferGeometry): LineSegmentsGeometry {
  const position = source.getAttribute('position')
  const lineGeom = new LineSegmentsGeometry()
  if (position && position.count >= 2) {
    const segmentCount = position.count - 1
    const pairs = new Float32Array(segmentCount * 6)
    for (let i = 0; i < segmentCount; i++) {
      const base = i * 6
      pairs[base] = position.getX(i)
      pairs[base + 1] = position.getY(i)
      pairs[base + 2] = position.getZ(i)
      pairs[base + 3] = position.getX(i + 1)
      pairs[base + 4] = position.getY(i + 1)
      pairs[base + 5] = position.getZ(i + 1)
    }
    lineGeom.setPositions(pairs)
  }
  source.dispose()
  return lineGeom
}

export class BoardSceneController {
  private readonly canvas: HTMLCanvasElement
  private readonly renderer: BoardSceneRenderer
  private readonly scene: Scene
  private readonly camera: PerspectiveCamera
  private readonly controls: OrbitControls
  private readonly materialBank: WoodMaterialBank
  private readonly plankGroup: Group
  private readonly selectionGroup: Group
  private readonly invalidGroup: Group
  private readonly selectionMaterial: LineMaterial
  private readonly selectionHaloMaterial: LineMaterial
  private readonly invalidMaterial: LineMaterial
  private readonly invalidHaloMaterial: LineMaterial
  private readonly contactShadowMesh: Mesh
  private readonly contactShadowGeometry: PlaneGeometry
  private readonly contactShadowMaterial: MeshBasicMaterial
  private readonly contactShadowTexture: CanvasTexture | null
  private readonly raycaster = new Raycaster()
  private readonly pointerNdc = new Vector2()
  private readonly tempSpherical = new Spherical()
  private readonly tempOffset = new Vector3()

  private readonly fovDeg: number
  private readonly onSelectStrip?: (stripId: string) => void
  private readonly onManualOrbit?: () => void
  private readonly onContextStateChange?: (state: WebGLContextState) => void
  private readonly requestFrame: (callback: FrameRequestCallback) => number
  private readonly cancelFrame: (id: number) => void

  private activePreset: CameraPresetId
  private currentTheme: ResolvedThemeMode
  private currentDesignId: string | null = null
  private currentBoundsMm: BoardBounds3D = { ...EMPTY_BOUNDS }
  private hasReceivedLayout = false
  private wasEmpty = true
  private isProgrammaticCameraUpdate = false
  private pendingRafId: number | null = null
  private contextLost = false
  private disposed = false
  private activePointer: ActivePointer | null = null
  private resizeObserver: ResizeObserver | null = null

  private readonly handleControlsChange = (): void => {
    if (!this.isProgrammaticCameraUpdate) {
      this.onManualOrbit?.()
    }
    this.invalidate()
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    if (this.disposed) return
    if (event.button !== 0) {
      this.activePointer = null
      return
    }
    if (this.activePointer !== null && this.activePointer.pointerId !== event.pointerId) {
      this.activePointer.multiTouch = true
      return
    }
    this.activePointer = {
      pointerId: event.pointerId,
      lastX: event.clientX,
      lastY: event.clientY,
      totalTravel: 0,
      multiTouch: false,
    }
  }

  private readonly handlePointerMove = (event: PointerEvent): void => {
    if (!this.activePointer || this.activePointer.pointerId !== event.pointerId) {
      return
    }
    const dx = event.clientX - this.activePointer.lastX
    const dy = event.clientY - this.activePointer.lastY
    this.activePointer.totalTravel += Math.hypot(dx, dy)
    this.activePointer.lastX = event.clientX
    this.activePointer.lastY = event.clientY
  }

  private readonly handlePointerUp = (event: PointerEvent): void => {
    const pointer = this.activePointer
    this.activePointer = null
    if (!pointer || pointer.pointerId !== event.pointerId || pointer.multiTouch) {
      return
    }
    if (pointer.totalTravel >= PICK_TAP_THRESHOLD_PX) {
      return
    }
    this.pickAtClientPosition(event.clientX, event.clientY)
  }

  private readonly handlePointerCancel = (): void => {
    this.activePointer = null
  }

  private readonly handleContextLost = (event: Event): void => {
    event.preventDefault()
    this.contextLost = true
    this.cancelPendingFrame()
    this.onContextStateChange?.('lost')
  }

  private readonly handleContextRestored = (): void => {
    this.contextLost = false
    this.onContextStateChange?.('restored')
    this.invalidate()
  }

  private constructor(
    canvas: HTMLCanvasElement,
    renderer: BoardSceneRenderer,
    options: BoardSceneControllerOptions,
  ) {
    this.canvas = canvas
    this.renderer = renderer
    this.fovDeg = options.fovDeg ?? DEFAULT_FOV_DEG
    this.activePreset = options.initialPreset ?? 'bench'
    this.currentTheme = options.initialTheme ?? 'light'
    this.onSelectStrip = options.onSelectStrip
    this.onManualOrbit = options.onManualOrbit
    this.onContextStateChange = options.onContextStateChange
    this.requestFrame = options.requestFrame ?? defaultRequestFrame
    this.cancelFrame = options.cancelFrame ?? defaultCancelFrame

    const createCanvas = options.createCanvas ?? defaultCreateCanvas
    const initialColors = options.initialThemeColors ?? DEFAULT_LIGHT_COLORS

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.outputColorSpace = SRGBColorSpace
    this.renderer.toneMapping = NoToneMapping
    this.renderer.shadowMap.enabled = false
    this.renderer.setClearColor(initialColors.well, 1)

    const { width, height } = readViewportSize(canvas)
    this.renderer.setSize(width, height, false)

    this.scene = new Scene()
    this.camera = new PerspectiveCamera(this.fovDeg, width / height, CAMERA_NEAR_MM, CAMERA_FAR_MM)

    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enableDamping = false
    this.controls.autoRotate = false
    this.controls.screenSpacePanning = true
    this.controls.minPolarAngle = CONTROLS_MIN_POLAR_RAD
    this.controls.maxPolarAngle = MAX_POLAR_RAD
    this.controls.addEventListener('change', this.handleControlsChange)

    // 3-light Bench Slate rig: sky/ground hemisphere, warm-neutral key, cool fill.
    const hemiLight = new HemisphereLight(0xf6f8fb, 0x8d8880, 0.95)
    const keyLight = new DirectionalLight(0xfff4e4, 1.35)
    keyLight.position.set(420, 680, 360)
    const fillLight = new DirectionalLight(0xdce8f8, 0.55)
    fillLight.position.set(-420, 260, -320)
    this.scene.add(hemiLight, keyLight, fillLight)

    // Analytic radial-gradient contact shadow quad slightly below -thicknessY / 2.
    this.contactShadowGeometry = new PlaneGeometry(1, 1)
    this.contactShadowGeometry.rotateX(-Math.PI / 2)
    this.contactShadowTexture = createContactShadowTexture(createCanvas)
    this.contactShadowMaterial = new MeshBasicMaterial({
      ...(this.contactShadowTexture ? { map: this.contactShadowTexture } : {}),
      color: 0x000000,
      transparent: true,
      opacity: this.currentTheme === 'dark' ? SHADOW_OPACITY_DARK : SHADOW_OPACITY_LIGHT,
      depthWrite: false,
    })
    this.contactShadowMesh = new Mesh(this.contactShadowGeometry, this.contactShadowMaterial)
    this.contactShadowMesh.visible = false
    this.scene.add(this.contactShadowMesh)

    this.materialBank = new WoodMaterialBank({ createCanvas })
    this.plankGroup = new Group()
    this.selectionGroup = new Group()
    this.invalidGroup = new Group()
    const outlineColors = getOutlineColors(this.currentTheme, initialColors)
    const initialResolution = new Vector2(width, height)
    this.selectionHaloMaterial = new LineMaterial({
      color: outlineColors.selectionHalo,
      linewidth: OUTLINE_HALO_LINE_WIDTH_PX,
      depthWrite: false,
      resolution: initialResolution.clone(),
    })
    this.selectionMaterial = new LineMaterial({
      color: outlineColors.selection,
      linewidth: OUTLINE_CORE_LINE_WIDTH_PX,
      depthWrite: false,
      resolution: initialResolution.clone(),
    })
    this.invalidHaloMaterial = new LineMaterial({
      color: outlineColors.invalidHalo,
      linewidth: OUTLINE_HALO_LINE_WIDTH_PX,
      dashed: true,
      dashSize: INVALID_DASH_SIZE_MM,
      gapSize: INVALID_GAP_SIZE_MM,
      depthWrite: false,
      resolution: initialResolution.clone(),
    })
    this.invalidMaterial = new LineMaterial({
      color: outlineColors.invalid,
      linewidth: OUTLINE_CORE_LINE_WIDTH_PX,
      dashed: true,
      dashSize: INVALID_DASH_SIZE_MM,
      gapSize: INVALID_GAP_SIZE_MM,
      depthWrite: false,
      resolution: initialResolution.clone(),
    })
    this.scene.add(this.plankGroup, this.selectionGroup, this.invalidGroup)

    this.applyPresetPose(this.activePreset)

    this.canvas.addEventListener('pointerdown', this.handlePointerDown)
    this.canvas.addEventListener('pointermove', this.handlePointerMove)
    this.canvas.addEventListener('pointerup', this.handlePointerUp)
    this.canvas.addEventListener('pointercancel', this.handlePointerCancel)
    this.canvas.addEventListener('webglcontextlost', this.handleContextLost)
    this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored)

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver((entries) => {
        if (this.disposed) return
        const entry = entries[0]
        const nextWidth = entry?.contentRect.width ?? readViewportSize(this.canvas).width
        const nextHeight = entry?.contentRect.height ?? readViewportSize(this.canvas).height
        if (nextWidth <= 0 || nextHeight <= 0) return
        this.renderer.setSize(nextWidth, nextHeight, false)
        this.updateLineResolution(nextWidth, nextHeight)
        this.camera.aspect = nextWidth / nextHeight
        this.camera.updateProjectionMatrix()
        this.invalidate()
      })
      this.resizeObserver.observe(this.canvas)
    }
  }

  /**
   * Creates a BoardSceneController or returns `{ ok: false, reason: 'webgl-unavailable' }`
   * if WebGL renderer creation fails.
   */
  static create(
    canvas: HTMLCanvasElement,
    options: BoardSceneControllerOptions = {},
  ): BoardSceneCreateResult {
    try {
      const renderer = options.rendererFactory
        ? options.rendererFactory(canvas)
        : new WebGLRenderer({
            canvas,
            antialias: true,
            alpha: false,
            powerPreference: 'low-power',
            stencil: false,
          })
      return {
        ok: true,
        controller: new BoardSceneController(canvas, renderer, options),
      }
    } catch {
      return { ok: false, reason: 'webgl-unavailable' }
    }
  }

  setLayout(designId: string, layout: Board3DLayout, selectedStripId: string | null): void {
    if (this.disposed) return

    const isInitialMount = !this.hasReceivedLayout
    const isDesignSwitch = this.currentDesignId !== null && this.currentDesignId !== designId
    const isEmptyToNonEmpty = this.wasEmpty && !layout.empty

    this.hasReceivedLayout = true
    this.currentDesignId = designId
    this.wasEmpty = layout.empty
    this.currentBoundsMm = { ...layout.boundsMm }

    disposeGroupGeometries(this.plankGroup)
    disposeGroupGeometries(this.selectionGroup)
    disposeGroupGeometries(this.invalidGroup)

    if (!layout.empty) {
      const built = buildBoardPlankGeometries(layout)
      for (let i = 0; i < layout.elements.length; i++) {
        const element = layout.elements[i]
        const record = built.records[i]
        if (!element || !record) continue

        const mesh = new Mesh(record.geometry, this.materialBank.getFaceMaterials(element))
        mesh.position.set(element.centerMm.x, element.centerMm.y, element.centerMm.z)
        mesh.userData['sourceStripId'] = element.sourceStripId
        this.plankGroup.add(mesh)

        if (selectedStripId !== null && element.sourceStripId === selectedStripId) {
          const cageHaloGeom = toLineSegmentsGeometryFromPairs(buildSelectionCageGeometry(element))
          const cageHalo = new LineSegments2(cageHaloGeom, this.selectionHaloMaterial)
          cageHalo.position.set(element.centerMm.x, element.centerMm.y, element.centerMm.z)
          cageHalo.renderOrder = RENDER_ORDER_SELECTION_HALO
          this.selectionGroup.add(cageHalo)

          const cageGeom = toLineSegmentsGeometryFromPairs(buildSelectionCageGeometry(element))
          const cage = new LineSegments2(cageGeom, this.selectionMaterial)
          cage.position.set(element.centerMm.x, element.centerMm.y, element.centerMm.z)
          cage.renderOrder = RENDER_ORDER_SELECTION_CORE
          this.selectionGroup.add(cage)
        }

        if (element.invalid) {
          const outlineHaloGeom = toLineSegmentsGeometryFromClosedPolyline(
            buildInvalidTopOutlineGeometry(element),
          )
          const outlineHalo = new LineSegments2(outlineHaloGeom, this.invalidHaloMaterial)
          outlineHalo.computeLineDistances()
          outlineHalo.position.set(element.centerMm.x, element.centerMm.y, element.centerMm.z)
          outlineHalo.renderOrder = RENDER_ORDER_INVALID_HALO
          this.invalidGroup.add(outlineHalo)

          const outlineGeom = toLineSegmentsGeometryFromClosedPolyline(
            buildInvalidTopOutlineGeometry(element),
          )
          const outline = new LineSegments2(outlineGeom, this.invalidMaterial)
          outline.computeLineDistances()
          outline.position.set(element.centerMm.x, element.centerMm.y, element.centerMm.z)
          outline.renderOrder = RENDER_ORDER_INVALID_CORE
          this.invalidGroup.add(outline)
        }
      }

      if (this.contactShadowTexture) {
        this.contactShadowMesh.visible = true
        this.contactShadowMesh.position.set(
          0,
          -layout.boundsMm.thicknessY / 2 - CONTACT_SHADOW_OFFSET_Y_MM,
          0,
        )
        this.contactShadowMesh.scale.set(
          Math.max(1, layout.boundsMm.lengthX * 1.24),
          1,
          Math.max(1, layout.boundsMm.widthZ * 1.32),
        )
      } else {
        this.contactShadowMesh.visible = false
      }
    } else {
      this.contactShadowMesh.visible = false
    }

    if (isInitialMount || isDesignSwitch || isEmptyToNonEmpty) {
      this.applyPresetPose(this.activePreset)
    }

    this.invalidate()
  }

  applyPreset(preset: CameraPresetId): void {
    if (this.disposed) return
    this.activePreset = preset
    this.applyPresetPose(preset)
    this.invalidate()
  }

  resetView(): void {
    if (this.disposed) return
    this.activePreset = 'bench'
    this.applyPresetPose('bench')
    this.invalidate()
  }

  orbitBy(deltaAzimuthRad: number, deltaPolarRad: number): void {
    if (this.disposed) return
    this.tempOffset.copy(this.camera.position).sub(this.controls.target)
    this.tempSpherical.setFromVector3(this.tempOffset)
    this.tempSpherical.theta += deltaAzimuthRad
    this.tempSpherical.phi = Math.max(
      MIN_POLAR_RAD,
      Math.min(MAX_POLAR_RAD, this.tempSpherical.phi + deltaPolarRad),
    )
    this.tempOffset.setFromSpherical(this.tempSpherical)

    this.isProgrammaticCameraUpdate = true
    try {
      this.camera.position.copy(this.controls.target).add(this.tempOffset)
      this.camera.up.set(0, 1, 0)
      this.controls.update()
    } finally {
      this.isProgrammaticCameraUpdate = false
    }
    this.invalidate()
  }

  zoomBy(scale: number): void {
    if (this.disposed || !Number.isFinite(scale) || scale <= 0) return
    this.tempOffset.copy(this.camera.position).sub(this.controls.target)
    const currentDistance = this.tempOffset.length()
    if (currentDistance <= 0) return
    const nextDistance = Math.max(
      this.controls.minDistance,
      Math.min(this.controls.maxDistance, currentDistance * scale),
    )
    this.tempOffset.setLength(nextDistance)

    this.isProgrammaticCameraUpdate = true
    try {
      this.camera.position.copy(this.controls.target).add(this.tempOffset)
      this.controls.update()
    } finally {
      this.isProgrammaticCameraUpdate = false
    }
    this.invalidate()
  }

  setTheme(resolvedTheme: ResolvedThemeMode, colors: ThemeColors): void {
    if (this.disposed) return
    this.currentTheme = resolvedTheme
    const outlineColors = getOutlineColors(resolvedTheme, colors)
    this.renderer.setClearColor(colors.well, 1)
    this.selectionMaterial.color.set(outlineColors.selection)
    this.selectionHaloMaterial.color.set(outlineColors.selectionHalo)
    this.invalidMaterial.color.set(outlineColors.invalid)
    this.invalidHaloMaterial.color.set(outlineColors.invalidHalo)
    this.contactShadowMaterial.opacity =
      resolvedTheme === 'dark' ? SHADOW_OPACITY_DARK : SHADOW_OPACITY_LIGHT
    this.invalidate()
  }

  invalidate(): void {
    if (this.disposed || this.contextLost || this.pendingRafId !== null) {
      return
    }
    this.pendingRafId = this.requestFrame(() => {
      this.pendingRafId = null
      if (this.disposed || this.contextLost) return
      this.renderer.render(this.scene, this.camera)
    })
  }

  /** Current camera pose snapshot (read-only copy for diagnostics/tests). */
  getCameraState(): {
    position: { x: number; y: number; z: number }
    target: { x: number; y: number; z: number }
    up: { x: number; y: number; z: number }
  } {
    return {
      position: {
        x: this.camera.position.x,
        y: this.camera.position.y,
        z: this.camera.position.z,
      },
      target: {
        x: this.controls.target.x,
        y: this.controls.target.y,
        z: this.controls.target.z,
      },
      up: {
        x: this.camera.up.x,
        y: this.camera.up.y,
        z: this.camera.up.z,
      },
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true

    this.cancelPendingFrame()

    this.resizeObserver?.disconnect()
    this.resizeObserver = null

    this.canvas.removeEventListener('pointerdown', this.handlePointerDown)
    this.canvas.removeEventListener('pointermove', this.handlePointerMove)
    this.canvas.removeEventListener('pointerup', this.handlePointerUp)
    this.canvas.removeEventListener('pointercancel', this.handlePointerCancel)
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost)
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored)

    this.controls.removeEventListener('change', this.handleControlsChange)
    this.controls.dispose()

    disposeGroupGeometries(this.plankGroup)
    disposeGroupGeometries(this.selectionGroup)
    disposeGroupGeometries(this.invalidGroup)

    this.selectionMaterial.dispose()
    this.selectionHaloMaterial.dispose()
    this.invalidMaterial.dispose()
    this.invalidHaloMaterial.dispose()

    this.contactShadowGeometry.dispose()
    this.contactShadowTexture?.dispose()
    this.contactShadowMaterial.dispose()

    this.materialBank.dispose()

    this.renderer.renderLists?.dispose?.()
    this.renderer.dispose()
  }

  private updateLineResolution(width: number, height: number): void {
    const w = Math.max(1, width)
    const h = Math.max(1, height)
    this.selectionMaterial.resolution.set(w, h)
    this.selectionHaloMaterial.resolution.set(w, h)
    this.invalidMaterial.resolution.set(w, h)
    this.invalidHaloMaterial.resolution.set(w, h)
  }

  private applyPresetPose(preset: CameraPresetId): void {
    const { width, height } = readViewportSize(this.canvas)
    const pose = solveCameraPresetPose(preset, this.currentBoundsMm, this.fovDeg, width / height)

    this.isProgrammaticCameraUpdate = true
    try {
      this.camera.aspect = width / height
      this.camera.up.set(pose.up.x, pose.up.y, pose.up.z)
      this.camera.position.set(pose.position.x, pose.position.y, pose.position.z)
      this.controls.target.set(pose.target.x, pose.target.y, pose.target.z)
      this.controls.minDistance = pose.minDistance
      this.controls.maxDistance = pose.maxDistance
      this.camera.updateProjectionMatrix()
      this.controls.update()
    } finally {
      this.isProgrammaticCameraUpdate = false
    }
  }

  private pickAtClientPosition(clientX: number, clientY: number): void {
    if (this.plankGroup.children.length === 0) return
    const rect = this.canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return

    this.pointerNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    )
    this.camera.updateMatrixWorld()
    this.plankGroup.updateMatrixWorld(true)
    this.raycaster.setFromCamera(this.pointerNdc, this.camera)
    const hits = this.raycaster.intersectObjects(this.plankGroup.children, false)
    const hitStripId = hits[0]?.object.userData['sourceStripId']
    if (typeof hitStripId === 'string') {
      this.onSelectStrip?.(hitStripId)
    }
  }

  private cancelPendingFrame(): void {
    if (this.pendingRafId !== null) {
      this.cancelFrame(this.pendingRafId)
      this.pendingRafId = null
    }
  }
}
