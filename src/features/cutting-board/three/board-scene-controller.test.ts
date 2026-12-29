// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import {
  BufferGeometry,
  CanvasTexture,
  Material,
  NoToneMapping,
  SRGBColorSpace,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import type { Board3DLayout, BoardElement3D } from '@/domain/cutting-board/board-3d-model'
import { buildBoard3DLayout } from '@/domain/cutting-board/board-3d-model'
import { DEFAULT_ALLOWANCES } from '@/domain/shared/allowances'
import { SPECIES } from '@/domain/shared/species'
import type { CuttingBoardDesignV1 } from '@/domain/cutting-board/types'
import {
  BoardSceneController,
  OUTLINE_HALO_COLORS,
  contrastRatio,
  getOutlineColors,
  type BoardSceneRenderer,
} from './board-scene-controller'
import { solveCameraPresetPose } from './camera-presets'
import { WOOD_TEXTURE_SIZE, WoodMaterialBank } from './wood-materials'

function makeDesign(
  id: string,
  strips: CuttingBoardDesignV1['strips'],
  lengthUm = 400_000,
  thicknessUm = 30_000,
): CuttingBoardDesignV1 {
  return {
    id,
    name: 'Test Board',
    grain: 'edge',
    unit: 'mm',
    finishedLengthUm: lengthUm,
    finishedThicknessUm: thicknessUm,
    strips,
    allowances: { ...DEFAULT_ALLOWANCES },
    stockBySpecies: {} as CuttingBoardDesignV1['stockBySpecies'],
    updatedAt: '2026-01-01T00:00:00Z',
  }
}

function makeFakeCanvasFactory() {
  const captured: Array<{ data: Uint8ClampedArray }> = []
  const createCanvas = () => {
    const canvas = {
      width: 0,
      height: 0,
      getContext: (kind: string) => {
        if (kind !== '2d') return null
        return {
          createImageData: (w: number, h: number) => ({
            width: w,
            height: h,
            data: new Uint8ClampedArray(w * h * 4),
          }),
          putImageData: (imageData: { data: Uint8ClampedArray }) => {
            captured.push({ data: new Uint8ClampedArray(imageData.data) })
          },
          createRadialGradient: () => ({
            addColorStop: () => {},
          }),
          fillStyle: '',
          fillRect: () => {},
        }
      },
    }
    return canvas as unknown as HTMLCanvasElement
  }
  return { createCanvas, captured }
}

function makeFakeRenderer(canvas: HTMLCanvasElement) {
  const render = vi.fn()
  const dispose = vi.fn()
  const renderListsDispose = vi.fn()
  const setSize = vi.fn()
  const setPixelRatio = vi.fn()
  const setClearColor = vi.fn()

  const renderer: BoardSceneRenderer = {
    domElement: canvas,
    outputColorSpace: SRGBColorSpace,
    toneMapping: NoToneMapping,
    shadowMap: { enabled: false },
    renderLists: { dispose: renderListsDispose },
    setPixelRatio,
    setSize,
    setClearColor,
    render,
    dispose,
  }

  return { renderer, render, dispose, renderListsDispose, setSize, setPixelRatio, setClearColor }
}

function makeRafHarness() {
  let nextId = 1
  const pending = new Map<number, FrameRequestCallback>()
  const requestFrame = vi.fn((cb: FrameRequestCallback) => {
    const id = nextId++
    pending.set(id, cb)
    return id
  })
  const cancelFrame = vi.fn((id: number) => {
    pending.delete(id)
  })
  const flush = () => {
    const entries = [...pending.entries()]
    pending.clear()
    for (const [, cb] of entries) {
      cb(16.67)
    }
  }
  return { requestFrame, cancelFrame, flush, pendingCount: () => pending.size }
}

function createSizedCanvas(width = 800, height = 500): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  Object.defineProperty(canvas, 'clientWidth', { value: width, configurable: true })
  Object.defineProperty(canvas, 'clientHeight', { value: height, configurable: true })
  canvas.setPointerCapture = () => {}
  canvas.releasePointerCapture = () => {}
  canvas.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      right: width,
      bottom: height,
      width,
      height,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect
  return canvas
}

function dispatchPointer(
  target: HTMLCanvasElement,
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
  init: { pointerId: number; button: number; clientX: number; clientY: number },
): void {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: init.button,
    clientX: init.clientX,
    clientY: init.clientY,
  })
  Object.defineProperty(event, 'pointerId', { value: init.pointerId })
  target.dispatchEvent(event)
}

function buffersEqual(a: Uint8ClampedArray, b: Uint8ClampedArray): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false
  }
  return true
}

describe('WoodMaterialBank', () => {
  it('deduplicates cached materials by speciesId:grainKind:ringParity and generates distinct pixels across grains and ring parity', () => {
    const { createCanvas, captured } = makeFakeCanvasFactory()
    const bank = new WoodMaterialBank({ createCanvas })

    const mFaceA = bank.getMaterial('walnut', '#6b4423', 'face', 1)
    const mFaceB = bank.getMaterial('walnut', '#6b4423', 'face', 1)
    const mEdge = bank.getMaterial('walnut', '#6b4423', 'edge', 1)
    const mEndPos = bank.getMaterial('walnut', '#6b4423', 'end', 1)
    const mEndNeg = bank.getMaterial('walnut', '#6b4423', 'end', -1)

    expect(mFaceA).toBe(mFaceB)
    expect(bank.size).toBe(4)
    expect(captured).toHaveLength(4)
    expect(captured[0]?.data.length).toBe(WOOD_TEXTURE_SIZE * WOOD_TEXTURE_SIZE * 4)

    expect(buffersEqual(captured[0]!.data, captured[1]!.data)).toBe(false)
    expect(buffersEqual(captured[0]!.data, captured[2]!.data)).toBe(false)
    expect(buffersEqual(captured[1]!.data, captured[2]!.data)).toBe(false)
    expect(buffersEqual(captured[2]!.data, captured[3]!.data)).toBe(false)

    expect(mFaceA.map).not.toBeNull()
    expect(mFaceA.map?.colorSpace).toBe(SRGBColorSpace)
    expect(mFaceA.roughness).toBe(0.75)
    expect(mFaceA.metalness).toBe(0)
    expect(mFaceA.bumpScale).toBe(0.12)

    const disposedTextures: number[] = []
    const disposedMaterials: number[] = []
    for (const mat of [mFaceA, mEdge, mEndPos, mEndNeg]) {
      const tex = mat.map!
      const origTexDispose = tex.dispose.bind(tex)
      const origMatDispose = mat.dispose.bind(mat)
      tex.dispose = () => {
        disposedTextures.push(1)
        origTexDispose()
      }
      mat.dispose = () => {
        disposedMaterials.push(1)
        origMatDispose()
      }
    }

    bank.dispose()
    expect(bank.size).toBe(0)
    expect(disposedTextures).toHaveLength(4)
    expect(disposedMaterials).toHaveLength(4)
  })

  it('orients end-grain ring curvature upward for ringParity=1 and downward for ringParity=-1 (CanvasTexture flipY=true)', () => {
    const { createCanvas, captured } = makeFakeCanvasFactory()
    const bank = new WoodMaterialBank({ createCanvas })

    bank.getMaterial('walnut', '#6b4423', 'end', 1)
    bank.getMaterial('walnut', '#6b4423', 'end', -1)

    const pos = captured[0]!.data
    const neg = captured[1]!.data
    const size = WOOD_TEXTURE_SIZE
    const rowAt = (buf: Uint8ClampedArray, x: number, y: number) => buf[(y * size + x) * 4]!

    // With flipY = true, row y=0 maps to top (+Y) and y=size-1 maps to bottom (-Y).
    // Near the pith, growth-ring arcs are tightly curved and cross each row at steeper
    // angles, producing much higher horizontal pixel variation than far from the pith.
    // For ringParity=1 (pith below canvas / -Y, rings arch upward), the bottom band
    // has higher horizontal variation than the top band; for ringParity=-1, the reverse.
    const bandHorizontalVariation = (buf: Uint8ClampedArray, yStart: number, yEnd: number) => {
      let total = 0
      for (let y = yStart; y < yEnd; y++) {
        for (let x = 0; x < size - 1; x++) {
          total += Math.abs(rowAt(buf, x + 1, y) - rowAt(buf, x, y))
        }
      }
      return total
    }

    const quarter = Math.floor(size / 4)
    expect(bandHorizontalVariation(pos, size - quarter, size)).toBeGreaterThan(
      bandHorizontalVariation(pos, 0, quarter),
    )
    expect(bandHorizontalVariation(neg, 0, quarter)).toBeGreaterThan(
      bandHorizontalVariation(neg, size - quarter, size),
    )

    bank.dispose()
  })

  it('degrades cleanly to flat matte species colors when canvas 2D context is null (jsdom)', () => {
    const bank = new WoodMaterialBank()
    const element: BoardElement3D = {
      id: 's1',
      sourceStripId: 's1',
      stripIndex: 0,
      speciesId: 'maple',
      colorHex: '#d8be98',
      invalid: false,
      centerMm: { x: 0, y: 0, z: 0 },
      sizeMm: { x: 400, y: 30, z: 50 },
      faces: { px: 'end', nx: 'end', py: 'edge', ny: 'edge', pz: 'face', nz: 'face' },
      ringParity: 1,
    }

    const tuple = bank.getFaceMaterials(element)
    expect(tuple).toHaveLength(6)
    for (const mat of tuple) {
      expect(mat.map).toBeNull()
      expect(mat.roughness).toBe(0.75)
      expect(mat.metalness).toBe(0)
      expect(`#${mat.color.getHexString()}`).toBe('#d8be98')
    }
    bank.dispose()
  })
})

describe('solveCameraPresetPose', () => {
  const bounds = { lengthX: 450, thicknessY: 38, widthZ: 300 }

  it('pushes camera distance farther out on narrow portrait aspect so board width fits', () => {
    const landscape = solveCameraPresetPose('top', bounds, 38, 1440 / 900)
    const portrait = solveCameraPresetPose('top', bounds, 38, 320 / 640)

    expect(portrait.position.y).toBeGreaterThan(landscape.position.y)
    expect(portrait.up).toEqual({ x: 0, y: 1, z: 0 })
    expect(landscape.up).toEqual({ x: 0, y: 1, z: 0 })
    expect(Number.isFinite(portrait.maxDistance)).toBe(true)
    expect(portrait.minDistance).toBeGreaterThan(0)
  })

  it('handles zero bounds safely with finite positive distances', () => {
    const pose = solveCameraPresetPose('bench', { lengthX: 0, thicknessY: 0, widthZ: 0 }, 38, 1.5)
    const dist = Math.hypot(pose.position.x, pose.position.y, pose.position.z)
    expect(Number.isFinite(dist)).toBe(true)
    expect(dist).toBeGreaterThan(0)
    expect(pose.maxDistance).toBeGreaterThan(pose.minDistance)
  })
})

describe('BoardSceneController', () => {
  it('returns webgl-unavailable when renderer creation throws', () => {
    const canvas = createSizedCanvas()
    const result = BoardSceneController.create(canvas, {
      rendererFactory: () => {
        throw new Error('no webgl')
      },
    })
    expect(result).toEqual({ ok: false, reason: 'webgl-unavailable' })
  })

  it('coalesces 5 synchronous mutations into 1 rAF render and stays idle at 0 fps afterwards', () => {
    const canvas = createSizedCanvas()
    const fakeRenderer = makeFakeRenderer(canvas)
    const raf = makeRafHarness()
    const layout = buildBoard3DLayout(
      makeDesign('d1', [{ id: 's1', speciesId: 'walnut', widthUm: 50_000 }]),
    )

    const result = BoardSceneController.create(canvas, {
      rendererFactory: () => fakeRenderer.renderer,
      requestFrame: raf.requestFrame,
      cancelFrame: raf.cancelFrame,
      createCanvas: makeFakeCanvasFactory().createCanvas,
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return

    const { controller } = result
    controller.setLayout('d1', layout, 's1')
    controller.setTheme('dark', { well: '#1f2328', primary: '#5aa07f', danger: '#e06c60' })
    controller.applyPreset('top')
    controller.orbitBy(0.1, 0.05)
    controller.zoomBy(0.9)

    expect(raf.pendingCount()).toBe(1)
    expect(fakeRenderer.render).toHaveBeenCalledTimes(0)

    raf.flush()
    expect(fakeRenderer.render).toHaveBeenCalledTimes(1)
    expect(raf.pendingCount()).toBe(0)

    controller.dispose()
  })

  it('preserves camera orbit across live edits for the same designId and reframes on design switch or empty-to-non-empty', () => {
    const canvas = createSizedCanvas()
    const fakeRenderer = makeFakeRenderer(canvas)
    const raf = makeRafHarness()
    const layout1 = buildBoard3DLayout(
      makeDesign('d1', [{ id: 's1', speciesId: 'walnut', widthUm: 60_000 }]),
    )
    const layout1Edited = buildBoard3DLayout(
      makeDesign('d1', [
        { id: 's1', speciesId: 'walnut', widthUm: 90_000 },
        { id: 's2', speciesId: 'maple', widthUm: 70_000 },
      ]),
    )
    const layout2 = buildBoard3DLayout(
      makeDesign('d2', [{ id: 's3', speciesId: 'cherry', widthUm: 80_000 }]),
    )
    const emptyLayout: Board3DLayout = buildBoard3DLayout(makeDesign('d2', []))

    const result = BoardSceneController.create(canvas, {
      rendererFactory: () => fakeRenderer.renderer,
      requestFrame: raf.requestFrame,
      cancelFrame: raf.cancelFrame,
      createCanvas: makeFakeCanvasFactory().createCanvas,
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return

    const { controller } = result
    controller.setLayout('d1', layout1, 's1')
    controller.orbitBy(0.45, -0.1)
    const afterOrbit = controller.getCameraState().position

    // Live edit on same designId preserves camera angle.
    controller.setLayout('d1', layout1Edited, 's2')
    expect(controller.getCameraState().position.x).toBeCloseTo(afterOrbit.x, 4)
    expect(controller.getCameraState().position.y).toBeCloseTo(afterOrbit.y, 4)
    expect(controller.getCameraState().position.z).toBeCloseTo(afterOrbit.z, 4)

    // Design switch reframes back to active preset pose.
    controller.setLayout('d2', layout2, 's3')
    const afterSwitch = controller.getCameraState().position
    expect(afterSwitch.x).not.toBeCloseTo(afterOrbit.x, 1)

    // Orbit again, go empty, then non-empty -> reframes.
    controller.orbitBy(0.6, 0.1)
    const beforeEmpty = controller.getCameraState().position
    controller.setLayout('d2', emptyLayout, null)
    controller.setLayout('d2', layout2, 's3')
    const afterRefill = controller.getCameraState().position
    expect(afterRefill.x).not.toBeCloseTo(beforeEmpty.x, 1)

    controller.dispose()
  })

  it('picks a plank on < 6px tap and suppresses picking on >= 6px drag', () => {
    const canvas = createSizedCanvas(800, 500)
    const fakeRenderer = makeFakeRenderer(canvas)
    const raf = makeRafHarness()
    const onSelectStrip = vi.fn()
    const layout = buildBoard3DLayout(
      makeDesign('d1', [{ id: 'strip-center', speciesId: 'walnut', widthUm: 120_000 }]),
    )

    const result = BoardSceneController.create(canvas, {
      rendererFactory: () => fakeRenderer.renderer,
      requestFrame: raf.requestFrame,
      cancelFrame: raf.cancelFrame,
      createCanvas: makeFakeCanvasFactory().createCanvas,
      onSelectStrip,
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return

    const { controller } = result
    controller.setLayout('d1', layout, null)
    controller.applyPreset('top')

    // Small tap (< 6px) at center hits the plank.
    dispatchPointer(canvas, 'pointerdown', { pointerId: 1, button: 0, clientX: 400, clientY: 250 })
    dispatchPointer(canvas, 'pointermove', { pointerId: 1, button: 0, clientX: 403, clientY: 251 })
    dispatchPointer(canvas, 'pointerup', { pointerId: 1, button: 0, clientX: 403, clientY: 251 })
    expect(onSelectStrip).toHaveBeenCalledTimes(1)
    expect(onSelectStrip).toHaveBeenCalledWith('strip-center')

    // Drag (>= 6px) suppresses picking.
    onSelectStrip.mockClear()
    dispatchPointer(canvas, 'pointerdown', { pointerId: 2, button: 0, clientX: 400, clientY: 250 })
    dispatchPointer(canvas, 'pointermove', { pointerId: 2, button: 0, clientX: 408, clientY: 250 })
    dispatchPointer(canvas, 'pointerup', { pointerId: 2, button: 0, clientX: 408, clientY: 250 })
    expect(onSelectStrip).not.toHaveBeenCalled()

    controller.dispose()
  })

  it('handles webglcontextlost and webglcontextrestored cleanly', () => {
    const canvas = createSizedCanvas()
    const fakeRenderer = makeFakeRenderer(canvas)
    const raf = makeRafHarness()
    const onContextStateChange = vi.fn()

    const result = BoardSceneController.create(canvas, {
      rendererFactory: () => fakeRenderer.renderer,
      requestFrame: raf.requestFrame,
      cancelFrame: raf.cancelFrame,
      createCanvas: makeFakeCanvasFactory().createCanvas,
      onContextStateChange,
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return

    const { controller } = result
    controller.invalidate()
    expect(raf.pendingCount()).toBe(1)

    const lostEvent = new Event('webglcontextlost', { cancelable: true })
    canvas.dispatchEvent(lostEvent)
    expect(lostEvent.defaultPrevented).toBe(true)
    expect(raf.pendingCount()).toBe(0)
    expect(raf.cancelFrame).toHaveBeenCalledTimes(1)
    expect(onContextStateChange).toHaveBeenCalledWith('lost')

    canvas.dispatchEvent(new Event('webglcontextrestored'))
    expect(onContextStateChange).toHaveBeenCalledWith('restored')
    expect(raf.pendingCount()).toBe(1)

    controller.dispose()
  })

  it('keeps camera.up at (0,1,0) from Top preset and through subsequent orbiting with near-zero tilt', () => {
    const canvas = createSizedCanvas()
    const fakeRenderer = makeFakeRenderer(canvas)
    const raf = makeRafHarness()
    const layout = buildBoard3DLayout(
      makeDesign('d1', [{ id: 's1', speciesId: 'walnut', widthUm: 60_000 }]),
    )

    const result = BoardSceneController.create(canvas, {
      rendererFactory: () => fakeRenderer.renderer,
      requestFrame: raf.requestFrame,
      cancelFrame: raf.cancelFrame,
      createCanvas: makeFakeCanvasFactory().createCanvas,
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return

    const { controller } = result
    controller.setLayout('d1', layout, null)
    controller.applyPreset('top')

    const topState = controller.getCameraState()
    expect(topState.up).toEqual({ x: 0, y: 1, z: 0 })
    const topDist = Math.hypot(topState.position.x, topState.position.y, topState.position.z)
    const topPolar = Math.acos(Math.max(-1, Math.min(1, topState.position.y / topDist)))
    expect(topPolar).toBeLessThan(0.01)
    expect(topState.position.z).toBeGreaterThan(0)

    controller.orbitBy(0.35, 0.25)
    const orbited = controller.getCameraState()
    expect(orbited.up).toEqual({ x: 0, y: 1, z: 0 })
    expect(Number.isFinite(orbited.position.x)).toBe(true)
    expect(Number.isFinite(orbited.position.y)).toBe(true)
    expect(Number.isFinite(orbited.position.z)).toBe(true)
    expect(orbited.position.y).toBeGreaterThan(0)

    controller.dispose()
  })

  it('guarantees >= 3:1 WCAG contrast for two-tone selection and invalid outlines against every species and well background', () => {
    const themes = [
      { mode: 'light' as const, colors: { well: '#eaeae5', primary: '#234e70', danger: '#b42318' } },
      { mode: 'dark' as const, colors: { well: '#101215', primary: '#73b0de', danger: '#fda29b' } },
    ]
    for (const theme of themes) {
      const outline = getOutlineColors(theme.mode, theme.colors)
      const backgrounds = [...SPECIES.map((s) => s.color), theme.colors.well]
      for (const bg of backgrounds) {
        const selectionBest = Math.max(
          contrastRatio(outline.selection, bg),
          contrastRatio(outline.selectionHalo, bg),
        )
        const invalidBest = Math.max(
          contrastRatio(outline.invalid, bg),
          contrastRatio(outline.invalidHalo, bg),
        )
        expect(selectionBest, `selection contrast on ${bg} (${theme.mode})`).toBeGreaterThanOrEqual(3.0)
        expect(invalidBest, `invalid contrast on ${bg} (${theme.mode})`).toBeGreaterThanOrEqual(3.0)
      }
    }
  })

  it('renders selection and invalid outlines as screen-space LineSegments2 with halo behind core and synced resolution', () => {
    let resizeCallback: ResizeObserverCallback | null = null
    const OriginalResizeObserver = globalThis.ResizeObserver
    globalThis.ResizeObserver = class {
      constructor(cb: ResizeObserverCallback) {
        resizeCallback = cb
      }
      observe = vi.fn()
      unobserve = vi.fn()
      disconnect = vi.fn()
    } as unknown as typeof ResizeObserver

    try {
      const canvas = createSizedCanvas(800, 500)
      const fakeRenderer = makeFakeRenderer(canvas)
      const raf = makeRafHarness()

      const result = BoardSceneController.create(canvas, {
        rendererFactory: () => fakeRenderer.renderer,
        requestFrame: raf.requestFrame,
        cancelFrame: raf.cancelFrame,
        createCanvas: makeFakeCanvasFactory().createCanvas,
        initialTheme: 'light',
        initialThemeColors: { well: '#eaeae5', primary: '#234e70', danger: '#b42318' },
      })
      expect(result.ok).toBe(true)
      if (!result.ok) return

      const { controller } = result
      controller.setLayout(
        'd1',
        buildBoard3DLayout(
          makeDesign('d1', [{ id: 's1', speciesId: 'walnut', widthUm: 60_000 }]),
          new Set(['s1']),
        ),
        's1',
      )
      raf.flush()

      const scene = fakeRenderer.render.mock.calls[0]?.[0]
      expect(scene).toBeDefined()

      const lineObjects: LineSegments2[] = []
      scene.traverse((obj: unknown) => {
        if (obj instanceof LineSegments2) {
          lineObjects.push(obj)
        }
      })

      expect(lineObjects).toHaveLength(4)

      for (const line of lineObjects) {
        expect(line.material).toBeInstanceOf(LineMaterial)
        expect(line.material.depthWrite).toBe(false)
        expect(line.material.resolution.x).toBe(800)
        expect(line.material.resolution.y).toBe(500)
      }

      const selectionCore = lineObjects.find(
        (l) => !l.material.dashed && `#${l.material.color.getHexString()}` === '#234e70',
      )
      const invalidCore = lineObjects.find(
        (l) => l.material.dashed && `#${l.material.color.getHexString()}` === '#b42318',
      )
      expect(selectionCore).toBeDefined()
      expect(invalidCore).toBeDefined()

      const halos = lineObjects.filter((l) => l !== selectionCore && l !== invalidCore)
      expect(halos).toHaveLength(2)

      const selectionHalo = halos.find((l) => !l.material.dashed)
      const invalidHalo = halos.find((l) => l.material.dashed)
      expect(selectionHalo).toBeDefined()
      expect(invalidHalo).toBeDefined()

      expect(selectionCore!.material.linewidth).toBeGreaterThan(1)
      expect(selectionHalo!.material.linewidth).toBeGreaterThan(selectionCore!.material.linewidth)
      expect(selectionHalo!.renderOrder).toBeLessThan(selectionCore!.renderOrder)
      expect(`#${selectionHalo!.material.color.getHexString()}`).toBe(OUTLINE_HALO_COLORS.light)

      expect(invalidCore!.material.dashed).toBe(true)
      expect(invalidCore!.material.linewidth).toBeGreaterThan(1)
      expect(invalidHalo!.material.linewidth).toBeGreaterThan(invalidCore!.material.linewidth)
      expect(invalidHalo!.renderOrder).toBeLessThan(invalidCore!.renderOrder)
      expect(invalidHalo!.renderOrder).toBeGreaterThan(selectionCore!.renderOrder)
      expect(invalidCore!.renderOrder).toBeGreaterThan(selectionCore!.renderOrder)
      expect(`#${invalidHalo!.material.color.getHexString()}`).toBe(OUTLINE_HALO_COLORS.light)
      expect(invalidCore!.geometry.attributes['instanceDistanceStart']).toBeDefined()

      // Resize updates resolution on all four LineMaterial instances.
      expect(resizeCallback).not.toBeNull()
      resizeCallback!(
        [{ contentRect: { width: 1024, height: 768 } } as ResizeObserverEntry],
        {} as ResizeObserver,
      )
      for (const line of lineObjects) {
        expect(line.material.resolution.x).toBe(1024)
        expect(line.material.resolution.y).toBe(768)
      }

      // Theme switch updates all four LineMaterial colors.
      controller.setTheme('dark', { well: '#101215', primary: '#73b0de', danger: '#fda29b' })
      expect(`#${selectionCore!.material.color.getHexString()}`).toBe('#73b0de')
      expect(`#${invalidCore!.material.color.getHexString()}`).toBe('#fda29b')
      expect(`#${selectionHalo!.material.color.getHexString()}`).toBe(OUTLINE_HALO_COLORS.dark)
      expect(`#${invalidHalo!.material.color.getHexString()}`).toBe(OUTLINE_HALO_COLORS.dark)

      controller.dispose()
    } finally {
      globalThis.ResizeObserver = OriginalResizeObserver
    }
  })

  it('disposes renderer, renderLists, pending rAF, ResizeObserver, geometries, materials, textures, controls, and listeners idempotently', () => {
    const disconnect = vi.fn()
    const observe = vi.fn()
    const OriginalResizeObserver = globalThis.ResizeObserver
    globalThis.ResizeObserver = class {
      observe = observe
      unobserve = vi.fn()
      disconnect = disconnect
    } as unknown as typeof ResizeObserver

    const disposedMaterialClasses: string[] = []
    const disposedGeometryClasses: string[] = []
    const geomDisposeSpy = vi.spyOn(BufferGeometry.prototype, 'dispose').mockImplementation(function (this: BufferGeometry) {
      disposedGeometryClasses.push(this.constructor.name)
    })
    const matDisposeSpy = vi.spyOn(Material.prototype, 'dispose').mockImplementation(function (this: Material) {
      disposedMaterialClasses.push(this.constructor.name)
    })
    const texDisposeSpy = vi.spyOn(CanvasTexture.prototype, 'dispose')
    const controlsDisposeSpy = vi.spyOn(OrbitControls.prototype, 'dispose')

    try {
      const canvas = createSizedCanvas()
      const removeSpy = vi.spyOn(canvas, 'removeEventListener')
      const fakeRenderer = makeFakeRenderer(canvas)
      const raf = makeRafHarness()

      const result = BoardSceneController.create(canvas, {
        rendererFactory: () => fakeRenderer.renderer,
        requestFrame: raf.requestFrame,
        cancelFrame: raf.cancelFrame,
        createCanvas: makeFakeCanvasFactory().createCanvas,
      })
      expect(result.ok).toBe(true)
      if (!result.ok) return

      const { controller } = result
      controller.setLayout(
        'd1',
        buildBoard3DLayout(
          makeDesign('d1', [{ id: 's1', speciesId: 'walnut', widthUm: 60_000 }]),
          new Set(['s1']),
        ),
        's1',
      )
      expect(observe).toHaveBeenCalledTimes(1)
      expect(raf.pendingCount()).toBe(1)

      geomDisposeSpy.mockClear()
      disposedGeometryClasses.length = 0
      matDisposeSpy.mockClear()
      disposedMaterialClasses.length = 0
      texDisposeSpy.mockClear()
      controlsDisposeSpy.mockClear()

      controller.dispose()
      controller.dispose()

      expect(raf.pendingCount()).toBe(0)
      expect(raf.cancelFrame).toHaveBeenCalledTimes(1)
      expect(disconnect).toHaveBeenCalledTimes(1)
      expect(fakeRenderer.renderListsDispose).toHaveBeenCalledTimes(1)
      expect(fakeRenderer.dispose).toHaveBeenCalledTimes(1)
      expect(controlsDisposeSpy).toHaveBeenCalledTimes(1)
      // 1 plank + 2 selection cages + 2 invalid outlines + 1 contact shadow plane = 6
      expect(geomDisposeSpy.mock.calls.length).toBeGreaterThanOrEqual(6)
      // 2 selection LineSegmentsGeometry + 2 invalid LineSegmentsGeometry = 4
      expect(disposedGeometryClasses.filter((name) => name === 'LineSegmentsGeometry')).toHaveLength(4)
      // selection + selectionHalo + invalid + invalidHalo LineMaterial
      expect(disposedMaterialClasses.filter((name) => name === 'LineMaterial')).toHaveLength(4)
      // contact shadow material
      expect(disposedMaterialClasses.filter((name) => name === 'MeshBasicMaterial')).toHaveLength(1)
      // wood materials from bank (>= 1)
      expect(disposedMaterialClasses.filter((name) => name === 'MeshStandardMaterial').length).toBeGreaterThanOrEqual(1)
      // contact shadow texture + wood canvas textures (>= 2)
      expect(texDisposeSpy.mock.calls.length).toBeGreaterThanOrEqual(2)
      expect(removeSpy).toHaveBeenCalledWith('pointerdown', expect.any(Function))
      expect(removeSpy).toHaveBeenCalledWith('webglcontextlost', expect.any(Function))
    } finally {
      geomDisposeSpy.mockRestore()
      matDisposeSpy.mockRestore()
      texDisposeSpy.mockRestore()
      controlsDisposeSpy.mockRestore()
      globalThis.ResizeObserver = OriginalResizeObserver
    }
  })
})
