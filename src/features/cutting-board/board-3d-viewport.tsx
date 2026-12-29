// Lazy-loaded WebGL 3D cutting-board viewport with camera presets, keyboard navigation,
// empty state, recoverable context-loss handling, and axonometric SVG fallback/print view.
import { Warning } from '@phosphor-icons/react'
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useTheme } from '@/components/theme-context'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { buildBoard3DLayout } from '@/domain/cutting-board/board-3d-model'
import type { CuttingBoardDesignV1 } from '@/domain/cutting-board/types'
import { BoardAxonometricSvg } from './board-axonometric-svg'
import {
  BoardSceneController,
  type ResolvedThemeMode,
  type ThemeColors,
} from './three/board-scene-controller'
import { CAMERA_PRESETS, type CameraPresetId } from './three/camera-presets'

export { BoardAxonometricSvg } from './board-axonometric-svg'

export const CONTEXT_LOSS_TIMEOUT_MS = 5000

export type Board3DViewportProps = {
  design: CuttingBoardDesignV1
  designId: string
  selectedId: string | null
  invalidStripIds: ReadonlySet<string>
  onSelect: (id: string) => void
  onAddStrip: () => void
  onUndo: () => void
  onRedo: () => void
  onAnnounce: (message: string) => void
  onReturnTo2D: () => void
}

const DEG_TO_RAD = Math.PI / 180
const ORBIT_AZIMUTH_STEP_RAD = 15 * DEG_TO_RAD
const ORBIT_POLAR_STEP_RAD = 10 * DEG_TO_RAD
const ZOOM_IN_SCALE = 1 / 1.15
const ZOOM_OUT_SCALE = 1.15

const LIGHT_DEFAULTS: ThemeColors = {
  well: '#eaeae5',
  primary: '#234e70',
  danger: '#b42318',
}
const DARK_DEFAULTS: ThemeColors = {
  well: '#101215',
  primary: '#73b0de',
  danger: '#fda29b',
}

function readThemeColors(resolvedTheme: ResolvedThemeMode): ThemeColors {
  const defaults = resolvedTheme === 'dark' ? DARK_DEFAULTS : LIGHT_DEFAULTS
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') {
    return defaults
  }
  const styles = getComputedStyle(document.documentElement)
  return {
    well: styles.getPropertyValue('--well').trim() || defaults.well,
    primary: styles.getPropertyValue('--primary').trim() || defaults.primary,
    danger: styles.getPropertyValue('--danger').trim() || defaults.danger,
  }
}

export default function Board3DViewport({
  design,
  designId,
  selectedId,
  invalidStripIds,
  onSelect,
  onAddStrip,
  onUndo,
  onRedo,
  onAnnounce,
  onReturnTo2D,
}: Board3DViewportProps) {
  const { resolvedTheme } = useTheme()
  const hintId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const returnButtonRef = useRef<HTMLButtonElement>(null)
  const controllerRef = useRef<BoardSceneController | null>(null)
  const pendingFocusAfterAddRef = useRef(false)
  const restoreFocusToReturnRef = useRef(false)

  const layout = useMemo(
    () => buildBoard3DLayout(design, invalidStripIds),
    [design, invalidStripIds],
  )

  const [activePreset, setActivePreset] = useState<CameraPresetId | null>('bench')
  const [webglUnavailable, setWebglUnavailable] = useState(false)
  const [contextLost, setContextLost] = useState(false)

  // Keep latest callbacks and initial values in refs so the WebGL context is created once.
  const onSelectRef = useRef(onSelect)
  const layoutRef = useRef(layout)
  const designIdRef = useRef(designId)
  const selectedIdRef = useRef(selectedId)
  const themeRef = useRef<ResolvedThemeMode>(resolvedTheme)

  useEffect(() => {
    onSelectRef.current = onSelect
  }, [onSelect])
  useEffect(() => {
    layoutRef.current = layout
  }, [layout])
  useEffect(() => {
    designIdRef.current = designId
  }, [designId])
  useEffect(() => {
    selectedIdRef.current = selectedId
  }, [selectedId])
  useEffect(() => {
    themeRef.current = resolvedTheme
  }, [resolvedTheme])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const result = BoardSceneController.create(canvas, {
      initialTheme: themeRef.current,
      initialThemeColors: readThemeColors(themeRef.current),
      initialPreset: 'bench',
      onSelectStrip: (stripId) => onSelectRef.current(stripId),
      onManualOrbit: () => setActivePreset(null),
      onContextStateChange: (state) => setContextLost(state === 'lost'),
    })
    if (!result.ok) {
      setWebglUnavailable(true)
      return
    }
    const controller = result.controller
    controllerRef.current = controller
    controller.setLayout(designIdRef.current, layoutRef.current, selectedIdRef.current)
    controller.setTheme(themeRef.current, readThemeColors(themeRef.current))
    return () => {
      controller.dispose()
      controllerRef.current = null
    }
  }, [])

  useEffect(() => {
    controllerRef.current?.setLayout(designId, layout, selectedId)
  }, [designId, layout, selectedId])

  useEffect(() => {
    controllerRef.current?.setTheme(resolvedTheme, readThemeColors(resolvedTheme))
  }, [resolvedTheme])

  useEffect(() => {
    if (!contextLost) return
    const timerId = window.setTimeout(() => {
      restoreFocusToReturnRef.current = Boolean(
        rootRef.current?.contains(document.activeElement),
      )
      controllerRef.current?.dispose()
      controllerRef.current = null
      setWebglUnavailable(true)
    }, CONTEXT_LOSS_TIMEOUT_MS)
    return () => {
      window.clearTimeout(timerId)
    }
  }, [contextLost])

  useEffect(() => {
    if (!webglUnavailable || !restoreFocusToReturnRef.current) return
    restoreFocusToReturnRef.current = false
    returnButtonRef.current?.focus()
  }, [webglUnavailable])

  useEffect(() => {
    if (!pendingFocusAfterAddRef.current || layout.empty) return
    pendingFocusAfterAddRef.current = false
    requestAnimationFrame(() => {
      stageRef.current?.focus()
    })
  }, [layout.empty])

  function selectPreset(preset: CameraPresetId) {
    const meta = CAMERA_PRESETS.find((item) => item.id === preset)
    controllerRef.current?.applyPreset(preset)
    setActivePreset(preset)
    if (meta) {
      onAnnounce(`Camera view set to ${meta.label}.`)
    }
  }

  function resetCamera() {
    controllerRef.current?.resetView()
    setActivePreset('bench')
    onAnnounce('Camera view reset to 3/4 Bench.')
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if ((event.ctrlKey || event.metaKey) && !event.altKey) {
      const key = event.key.toLowerCase()
      if (key === 'z') {
        event.preventDefault()
        event.stopPropagation()
        if (event.shiftKey) onRedo()
        else onUndo()
      } else if (key === 'y' && !event.shiftKey) {
        event.preventDefault()
        event.stopPropagation()
        onRedo()
      }
      return
    }

    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (event.target !== event.currentTarget) return
    if (layout.empty || webglUnavailable || !controllerRef.current) return

    const controller = controllerRef.current
    switch (event.key) {
      case 'ArrowLeft':
        event.preventDefault()
        controller.orbitBy(-ORBIT_AZIMUTH_STEP_RAD, 0)
        setActivePreset(null)
        break
      case 'ArrowRight':
        event.preventDefault()
        controller.orbitBy(ORBIT_AZIMUTH_STEP_RAD, 0)
        setActivePreset(null)
        break
      case 'ArrowUp':
        event.preventDefault()
        controller.orbitBy(0, -ORBIT_POLAR_STEP_RAD)
        setActivePreset(null)
        break
      case 'ArrowDown':
        event.preventDefault()
        controller.orbitBy(0, ORBIT_POLAR_STEP_RAD)
        setActivePreset(null)
        break
      case '+':
      case '=':
        event.preventDefault()
        controller.zoomBy(ZOOM_IN_SCALE)
        break
      case '-':
      case '_':
        event.preventDefault()
        controller.zoomBy(ZOOM_OUT_SCALE)
        break
      case '1':
        event.preventDefault()
        selectPreset('bench')
        break
      case '2':
        event.preventDefault()
        selectPreset('top')
        break
      case '3':
        event.preventDefault()
        selectPreset('end')
        break
      case '4':
        event.preventDefault()
        selectPreset('side')
        break
      case '0':
        event.preventDefault()
        resetCamera()
        break
      default:
        break
    }
  }

  return (
    <div ref={rootRef} className="board-3d">
      {webglUnavailable ? (
        <div className="board-3d--fallback">
          <Alert variant="warning">
            <p className="editor__alert-title">
              <Warning aria-hidden="true" weight="bold" />
              3D preview is not available in this browser. Your board design is safe — continue editing in 2D.
            </p>
            {!layout.empty && (
              <BoardAxonometricSvg layout={layout} className="board-3d__fallback-svg" />
            )}
            <div className="editor__alert-action">
              <Button ref={returnButtonRef} variant="default" onClick={onReturnTo2D}>Return to 2D board</Button>
            </div>
          </Alert>
        </div>
      ) : (
        <>
          <div
            ref={stageRef}
            className="board-3d__stage"
            tabIndex={0}
            role="region"
            aria-label="3D board preview"
            aria-describedby={hintId}
            onKeyDown={handleKeyDown}
          >
            <canvas ref={canvasRef} className="board-3d__canvas" />
            {layout.empty && !contextLost && (
              <div className="board-3d__overlay">
                <div className="board-3d__overlay-panel">
                  <p>No strips on this board yet.</p>
                  <Button
                    onClick={() => {
                      pendingFocusAfterAddRef.current = true
                      onAddStrip()
                    }}
                  >
                    Add strip
                  </Button>
                </div>
              </div>
            )}
            {contextLost && (
              <div className="board-3d__overlay" role="status" aria-live="polite">
                <div className="board-3d__overlay-panel">
                  <p>Restoring 3D preview…</p>
                  <Button variant="default" onClick={onReturnTo2D}>Return to 2D board</Button>
                </div>
              </div>
            )}
          </div>
          <div className="board-3d__toolbar">
            <div className="board-3d__presets" role="group" aria-label="3D camera views">
              {CAMERA_PRESETS.map((preset) => (
                <Button
                  key={preset.id}
                  variant={activePreset === preset.id ? 'default' : 'outline'}
                  aria-pressed={activePreset === preset.id}
                  disabled={layout.empty}
                  onClick={() => selectPreset(preset.id)}
                >
                  {preset.label}
                </Button>
              ))}
              <Button
                variant="outline"
                disabled={layout.empty}
                onClick={resetCamera}
              >
                Reset
              </Button>
            </div>
          </div>
          <p id={hintId} className="board-3d__hint">
            Drag to orbit, scroll to zoom, tap a strip to select. Keys: arrows orbit, +/- zoom, 1–4 views, 0 reset.
          </p>
        </>
      )}
      {!webglUnavailable && (
        <div className="board-3d__print">
          {!layout.empty && <BoardAxonometricSvg layout={layout} />}
        </div>
      )}
    </div>
  )
}
