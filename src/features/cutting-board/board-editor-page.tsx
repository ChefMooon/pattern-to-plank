// The designer workspace: toolbar, buildability status, board drawing and inspector, with the
// first-open welcome view and the notice for saved data that cannot be read.
import { ArrowClockwise, ArrowCounterClockwise, CheckCircle, DownloadSimple, FlipVertical, FolderOpen, PencilSimple, Plus, SlidersHorizontal, Warning } from '@phosphor-icons/react'
import { Component, lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ButtonLink } from '@/components/ui/button-link'
import { Disclosure } from '@/components/ui/disclosure'
import { DropdownMenu, type DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Spinner } from '@/components/ui/spinner'
import { buildBoard3DLayout } from '@/domain/cutting-board/board-3d-model'
import { isPalindrome, MAX_MIRROR_STRIPS, mirrorAndDouble, mirrorAroundCenter, reverseStrips } from '@/domain/cutting-board/editing'
import type { BoardStrip, CuttingBoardDesignV1, GrainMode, SpeciesId, UnitSystem } from '@/domain/cutting-board/types'
import type { LockedLibrary } from '@/domain/shared/storage'
import { createId } from '@/domain/shared/id'
import { speciesName } from '@/domain/shared/species'
import { formatMeasurement, stepMeasurement, umFromInches, umFromMillimeters } from '@/domain/shared/units'
import { BoardAxonometricSvg } from './board-axonometric-svg'
import { BoardCanvas, BoardMiniature } from './board-canvas'
import { useBoardStore } from './board-store'
import { DesignsModal, downloadText } from './designs-modal'
import { money } from './money'
import { RenameField, useRenameTitle } from './rename-title'
import { StripInspector } from './strip-inspector'
import { usePhoneToolbar } from './use-phone-toolbar'
import { WelcomeView } from './welcome-view'
import './editor.css'

/** The widest a step or a drag can take a strip, matching the typed limit. */
const MAX_WIDTH_UM: Record<UnitSystem, number> = { in: umFromInches(120), mm: umFromMillimeters(3000) }
/** For the first strip of an empty board. It fits the default stock in both grain modes. */
const NEW_STRIP_UM: Record<UnitSystem, number> = { in: umFromInches(1.25), mm: umFromMillimeters(30) }

const GRAINS: [GrainMode, string, string][] = [['edge', 'Edge', ' grain'], ['face', 'Face', ' grain']]
const UNITS: [UnitSystem, string][] = [['in', 'Units set to inches.'], ['mm', 'Units set to millimetres.']]

const isTextEntry = (target: EventTarget | null) =>
  target instanceof Element && target.matches('textarea, input:not([type="checkbox"], [type="radio"]), [contenteditable]')

const count = (amount: number, noun: string) => `${amount} ${noun}${amount === 1 ? '' : 's'}`

const isUnavailable = (recovery: LockedLibrary | null) => recovery?.status === 'corrupt' && recovery.unavailable === true

/** Says why nothing is being saved, and offers the ways on from there. */
function RecoveryNotice({ onStart }: {
  /** Absent once the temporary session has started. */
  onStart?: () => void
}) {
  const { recovery, resetStorage } = useBoardStore()
  const [confirming, setConfirming] = useState(false)
  const resetRef = useRef<HTMLButtonElement>(null)
  const cancelled = useRef(false)

  useLayoutEffect(() => {
    if (confirming || !cancelled.current) return
    cancelled.current = false
    resetRef.current?.focus()
  }, [confirming])

  if (!recovery) return null
  const { raw } = recovery
  const unavailable = isUnavailable(recovery)

  return (
    <div className="recovery">
      <Alert variant="warning">
        <p className="editor__alert-title"><Warning aria-hidden="true" weight="bold" />{!onStart ? 'Temporary session: changes are not saved' : unavailable ? 'Designs cannot be saved here' : 'Your saved data was not changed'}</p>
        {unavailable ? (
          <p>This browser is blocking storage or it is not working, so designs cannot be loaded or saved. Export any design you make here to keep it.</p>
        ) : (
          <p>
            {recovery.status === 'newer-version'
              ? 'Saved designs on this device were made by a newer version of Pattern to Plank. Update the app to open them.'
              : recovery.reason}
            {' '}The data on this device is preserved untouched. Export any design you make here to keep it.
          </p>
        )}
      </Alert>
      {confirming ? (
        <div className="action-row" role="group" aria-label="Delete the saved data on this device?">
          <p>Delete the saved data on this device? Download a backup first to keep a copy.</p>
          <Button
            variant="destructive"
            onClick={() => {
              setConfirming(false)
              resetStorage()
            }}
          >
            Confirm
          </Button>
          <Button
            autoFocus
            variant="outline"
            onClick={() => {
              cancelled.current = true
              setConfirming(false)
            }}
          >
            Cancel
          </Button>
        </div>
      ) : (
        <div className="action-row">
          {onStart && <Button onClick={onStart}>Start temporary session</Button>}
          {raw && (
            <Button variant="outline" onClick={() => downloadText('pattern-to-plank-backup.json', raw)}>
              <DownloadSimple aria-hidden="true" />Download backup
            </Button>
          )}
          {!unavailable && <Button ref={resetRef} variant="outline" onClick={() => setConfirming(true)}>Reset saved data</Button>}
        </div>
      )}
    </div>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export const board3DViewportLoader = {
  load: () => import('./board-3d-viewport'),
}

function createLazyBoard3DViewport() {
  return lazy(() => board3DViewportLoader.load())
}

const CAMERA_PRESET_LABELS = ['3/4 Bench', 'Top', 'End', 'Side'] as const
const BOARD_3D_HINT =
  'Drag to orbit, scroll to zoom, tap a strip to select. Keys: arrows orbit, +/- zoom, 1–4 views, 0 reset.'

/** Returns true when an error looks like a network or dynamic-import chunk load failure. */
function isChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  return /chunk|dynamically imported module|importing a module script failed|unable to preload|failed to fetch|load failed|network|offline/i.test(
    `${error.name} ${error.message}`,
  )
}

/** Loading placeholder sized to match the full `.board-3d` footprint so Suspense swap causes no layout jump. */
export function Board3DLoadingPanel() {
  return (
    <div className="board-3d board-3d--loading" aria-busy="true">
      <div className="board-3d__stage board-3d__loading">
        <Spinner label="Loading 3D preview" />
        <p className="board-3d__loading-text">Loading 3D preview…</p>
      </div>
      <div className="board-3d__toolbar">
        <div className="board-3d__presets" role="group" aria-label="3D camera views">
          {CAMERA_PRESET_LABELS.map((label) => (
            <Button key={label} variant="outline" disabled>
              {label}
            </Button>
          ))}
          <Button variant="outline" disabled>
            Reset
          </Button>
        </div>
      </div>
      <p className="board-3d__hint">{BOARD_3D_HINT}</p>
    </div>
  )
}

type Board3DErrorBoundaryProps = {
  design?: CuttingBoardDesignV1
  invalidStripIds?: ReadonlySet<string>
  onReturnTo2D: () => void
  children: ReactNode
}

type Board3DErrorBoundaryState = {
  hasError: boolean
  error: unknown
}

export class Board3DErrorBoundary extends Component<Board3DErrorBoundaryProps, Board3DErrorBoundaryState> {
  override state: Board3DErrorBoundaryState = { hasError: false, error: null }

  static getDerivedStateFromError(error: unknown): Board3DErrorBoundaryState {
    return { hasError: true, error }
  }

  override render() {
    if (this.state.hasError) {
      const chunkError = isChunkLoadError(this.state.error)
      const fallbackLayout = this.props.design
        ? buildBoard3DLayout(this.props.design, this.props.invalidStripIds)
        : null
      return (
        <div className="board-3d board-3d--fallback">
          <Alert variant="warning" role="alert">
            <p className="editor__alert-title">
              <Warning aria-hidden="true" weight="bold" />
              {chunkError
                ? '3D preview could not be loaded while offline. Your board design is safe.'
                : '3D preview encountered an error. Your board design is safe — continue editing in 2D.'}
            </p>
            {fallbackLayout && !fallbackLayout.empty && (
              <BoardAxonometricSvg layout={fallbackLayout} className="board-3d__fallback-svg" />
            )}
            <div className="editor__alert-action action-row">
              {chunkError && (
                <Button variant="outline" onClick={() => window.location.reload()}>
                  Reload page
                </Button>
              )}
              <Button variant="default" onClick={this.props.onReturnTo2D}>Return to 2D board</Button>
            </div>
          </Alert>
        </div>
      )
    }
    return this.props.children
  }
}

export function BoardEditorPage() {
  const { previewDesign: design, recipe, savedDesigns, recovery, canUndo, canRedo, saveError, announcement, deletedElsewhere, updateDesign, renameDesign, undo, redo, announce } = useBoardStore()
  const { strips, unit, grain } = design
  const phoneToolbar = usePhoneToolbar()
  const renameButtonRef = useRef<HTMLButtonElement>(null)
  const view2DButtonRef = useRef<HTMLButtonElement>(null)
  const rename = useRenameTitle(design.id, design.name, renameDesign, renameButtonRef)

  const [viewMode, setViewMode] = useState<'2d' | '3d'>('2d')
  const [view3DAttempt, setView3DAttempt] = useState(0)
  const [LazyBoard3DViewport, setLazyBoard3DViewport] = useState(() => createLazyBoard3DViewport())
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [focusToken, setFocusToken] = useState(0)
  const [stockRequest, setStockRequest] = useState<{ speciesId: SpeciesId; token: number } | null>(null)
  const selected = strips.find((strip) => strip.id === selectedId) ?? strips[0] ?? null
  const focusStrip = () => setFocusToken((token) => token + 1)

  function selectViewMode(next: '2d' | '3d') {
    if (next === viewMode) return
    if (next === '3d') {
      setView3DAttempt((attempt) => attempt + 1)
      setLazyBoard3DViewport(() => createLazyBoard3DViewport())
    }
    setViewMode(next)
    announce(next === '3d' ? 'Switched to 3D board preview.' : 'Switched to 2D board editor.')
  }

  function returnTo2D() {
    if (viewMode !== '2d') {
      setViewMode('2d')
      announce('Switched to 2D board editor.')
    }
    requestAnimationFrame(() => {
      view2DButtonRef.current?.focus()
    })
  }

  const [designsOpen, setDesignsOpen] = useState(false)
  const [temporary, setTemporary] = useState(false)
  const blocked = recovery !== null && !temporary
  // A design deleted in another tab stays on screen rather than giving way to the picker.
  const picking = !recovery && savedDesigns.length === 0 && !deletedElsewhere

  // The control that changes the screen or resets the data goes with it, so focus moves to the heading.
  const headingRef = useRef<HTMLHeadingElement>(null)
  const view = `${blocked ? 'blocked' : picking ? 'picking' : 'board'}:${recovery ? 'recovery' : 'saved'}`
  const lastView = useRef(view)
  useLayoutEffect(() => {
    if (lastView.current !== view) {
      window.scrollTo({ top: 0, behavior: 'instant' })
      if (document.activeElement === document.body) headingRef.current?.focus({ preventScroll: true })
    }
    lastView.current = view
  }, [view])

  // Closing the dialog after the last design is deleted leaves focus on body because its opener is gone.
  const wasDesignsOpen = useRef(designsOpen)
  useEffect(() => {
    if (wasDesignsOpen.current && !designsOpen && document.activeElement === document.body) headingRef.current?.focus()
    wasDesignsOpen.current = designsOpen
  }, [designsOpen])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || isTextEntry(event.target)) return
      // The board behind an open dialog is not what the keys are aimed at.
      if (event.target instanceof Element && event.target.closest('dialog')) return
      const key = event.key.toLowerCase()
      const action = key === 'z' ? (event.shiftKey ? redo : undo) : key === 'y' && !event.shiftKey ? redo : null
      if (!action) return
      event.preventDefault()
      const inBoard = event.target instanceof Element && event.target.closest('.board, .board-empty')
      action()
      if (inBoard) setFocusToken((token) => token + 1)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [undo, redo])

  function setStrips(next: BoardStrip[], message: string) {
    updateDesign({ ...design, strips: next }, message)
  }

  const indexOf = (stripId: string) => strips.findIndex((strip) => strip.id === stripId)
  const patchStrip = (stripId: string, change: Partial<BoardStrip>) => strips.map((strip) => (strip.id === stripId ? { ...strip, ...change } : strip))

  function setWidth(stripId: string, widthUm: number) {
    setSelectedId(stripId)
    setStrips(patchStrip(stripId, { widthUm }), `Strip ${indexOf(stripId) + 1} width is now ${formatMeasurement(widthUm, unit)}.`)
  }

  function stepWidth(stripId: string, deltaSteps: number) {
    const strip = strips[indexOf(stripId)]
    if (!strip) return
    const widthUm = stepMeasurement(strip.widthUm, unit, deltaSteps)
    if (widthUm > 0 && widthUm <= MAX_WIDTH_UM[unit]) setWidth(stripId, widthUm)
  }

  function moveStrip(stripId: string, toIndex: number) {
    const from = indexOf(stripId)
    const next = [...strips]
    next.splice(toIndex, 0, ...next.splice(from, 1))
    setSelectedId(stripId)
    setStrips(next, `Moved strip ${from + 1} to position ${toIndex + 1}.`)
  }

  /** The inspector's move button is disabled at either end, so focus goes to the strip there. */
  function moveFromInspector(stripId: string, toIndex: number) {
    moveStrip(stripId, toIndex)
    if (toIndex === 0 || toIndex === strips.length - 1) focusStrip()
  }

  function deleteStrip(stripId: string) {
    const index = indexOf(stripId)
    const next = strips.filter((strip) => strip.id !== stripId)
    setSelectedId(next[Math.min(index, next.length - 1)]?.id ?? null)
    setStrips(next, `Deleted strip ${index + 1}. Undo restores it.`)
    focusStrip()
  }

  function duplicateStrip(stripId: string) {
    const index = indexOf(stripId)
    const copy = { ...strips[index]!, id: createId() }
    setSelectedId(copy.id)
    setStrips(strips.toSpliced(index + 1, 0, copy), `Duplicated strip ${index + 1}.`)
  }

  /** Inserts a copy of the selected strip after it, or maple at position 1 on an empty board. */
  function addStrip() {
    if (!selected) {
      const added: BoardStrip = { id: createId(), speciesId: 'maple', widthUm: NEW_STRIP_UM[unit] }
      setSelectedId(added.id)
      setStrips([added], `Added a ${speciesName(added.speciesId)} strip at position 1.`)
      focusStrip()
      return
    }
    const index = indexOf(selected.id)
    const added: BoardStrip = { ...selected, id: createId() }
    setSelectedId(added.id)
    setStrips(strips.toSpliced(index + 1, 0, added), `Added a ${speciesName(added.speciesId)} strip at position ${index + 2}.`)
  }

  const totalWidthUm = strips.reduce((sum, strip) => sum + strip.widthUm, 0)
  const maxWidthUm = MAX_WIDTH_UM[unit]
  const centerCount = strips.length * 2 - 1
  const centerWidthUm = totalWidthUm * 2 - (strips.at(-1)?.widthUm ?? 0)
  const centerLabel = centerCount > MAX_MIRROR_STRIPS
    ? 'Mirror around center strip (too many strips)'
    : centerWidthUm > maxWidthUm
      ? 'Mirror around center strip (board too wide)'
      : strips.length < 2
        ? 'Mirror around center strip (needs 2+ strips)'
        : 'Mirror around center strip'
  const doubleCount = strips.length * 2
  const doubleWidthUm = totalWidthUm * 2
  const doubleLabel = doubleCount > MAX_MIRROR_STRIPS
    ? 'Mirror & double (too many strips)'
    : doubleWidthUm > maxWidthUm
      ? 'Mirror & double (board too wide)'
      : 'Mirror & double'
  const symmetric = strips.length >= 2 && isPalindrome(strips)
  const reverseLabel = strips.length < 2
    ? 'Reverse order (needs 2+ strips)'
    : symmetric
      ? 'Reverse order (already symmetric)'
      : 'Reverse order'

  const symmetryItems: DropdownMenuItem[] = [
    {
      id: 'mirror-center',
      label: centerLabel,
      disabled: strips.length < 2 || centerCount > MAX_MIRROR_STRIPS || centerWidthUm > maxWidthUm,
      onSelect: () => {
        const next = mirrorAroundCenter(strips, createId)
        setSelectedId(selected?.id ?? next[0]?.id ?? null)
        setStrips(next, `Mirrored around the center strip. The board now has ${next.length} strips.`)
      },
    },
    {
      id: 'mirror-double',
      label: doubleLabel,
      disabled: strips.length < 1 || doubleCount > MAX_MIRROR_STRIPS || doubleWidthUm > maxWidthUm,
      onSelect: () => {
        const next = mirrorAndDouble(strips, createId)
        setSelectedId(selected?.id ?? next[0]?.id ?? null)
        setStrips(next, `Mirrored and doubled the board. The board now has ${next.length} strips.`)
      },
    },
    {
      id: 'reverse',
      label: reverseLabel,
      disabled: strips.length < 2 || symmetric,
      onSelect: () => {
        setSelectedId(selected?.id ?? null)
        setStrips(reverseStrips(strips), 'Reversed the strip order.')
      },
    },
  ]

  const invalidStripIds = useMemo(
    () => new Set(recipe.errors.flatMap((issue) => issue.stripIds ?? [])),
    [recipe.errors],
  )
  const size = (um: number) => formatMeasurement(um, unit)
  const { summary } = recipe
  const partialCost = summary.unpricedSpeciesIds.length > 0
  const stockErrorSpeciesId = recipe.errors.find((issue) => issue.speciesId)?.speciesId ?? null
  const safetyWarnings = recipe.warnings.filter((issue) => issue.code === 'short-piece' || issue.code === 'narrow-rip')
  const hasShortPiece = safetyWarnings.some((issue) => issue.code === 'short-piece')
  const hasNarrowRip = safetyWarnings.some((issue) => issue.code === 'narrow-rip')
  const safetySummary = hasShortPiece && hasNarrowRip
    ? 'Safety: short pieces and narrow rips'
    : hasShortPiece
      ? 'Safety: short pieces'
      : hasNarrowRip
        ? 'Safety: narrow rips'
        : null

  function selectStripFrom3D(stripId: string) {
    setSelectedId(stripId)
    const index = indexOf(stripId)
    const strip = strips[index]
    if (strip) {
      announce(`Selected strip #${index + 1} (${speciesName(strip.speciesId)}).`)
    }
  }

  return (
    <div className="editor">
      {!picking && (
        <div className="editor__toolbar">
          <div className="editor__title">
            <h1 ref={headingRef} tabIndex={-1} title={blocked ? undefined : design.name} className={!blocked && rename.isEditing ? 'visually-hidden' : undefined}>{blocked ? (isUnavailable(recovery) ? 'Storage is not available' : 'Saved designs could not be loaded') : design.name}</h1>
            {!blocked && <RenameField rename={rename} />}
            {!blocked && !phoneToolbar && !rename.isEditing && (
              <Button ref={renameButtonRef} variant="ghost" size="icon" aria-label="Rename board" title="Rename board" onClick={rename.start}>
                <PencilSimple aria-hidden="true" />
              </Button>
            )}
            {!blocked && <Badge variant={recipe.buildable ? 'success' : 'error'}>{recipe.buildable ? 'Buildable' : 'Not buildable'}</Badge>}
          </div>
          {!blocked && <>
          <div className="editor__toolbar-row editor__toolbar-row--view">
            <div className="editor__segment" role="group" aria-label="Grain">
              {GRAINS.map(([value, short, suffix]) => (
                <Button
                  key={value}
                  variant={grain === value ? 'default' : 'outline'}
                  aria-pressed={grain === value}
                  onClick={() => updateDesign({ ...design, grain: value }, `Grain set to ${(short + suffix).toLowerCase()}.`)}
                >
                  <span>{short}<span className="editor__grain-suffix">{suffix}</span></span>
                </Button>
              ))}
            </div>
            <div className="editor__segment editor__segment--view" role="group" aria-label="View">
              <Button
                ref={view2DButtonRef}
                className="mono"
                variant={viewMode === '2d' ? 'default' : 'outline'}
                aria-pressed={viewMode === '2d'}
                onClick={() => selectViewMode('2d')}
              >
                2D
              </Button>
              <Button
                className="mono"
                variant={viewMode === '3d' ? 'default' : 'outline'}
                aria-pressed={viewMode === '3d'}
                onClick={() => selectViewMode('3d')}
              >
                3D
              </Button>
            </div>
            <div className="editor__segment editor__segment--unit" role="group" aria-label="Units">
              {UNITS.map(([value, message]) => (
                <Button
                  key={value}
                  className="mono"
                  variant={unit === value ? 'default' : 'outline'}
                  aria-pressed={unit === value}
                  onClick={() => updateDesign({ ...design, unit: value }, message)}
                >
                  {value}
                </Button>
              ))}
            </div>
          </div>
          <div className="action-row editor__toolbar-row editor__toolbar-row--actions">
            <Button variant="outline" size="icon" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={undo}>
              <ArrowCounterClockwise aria-hidden="true" />
            </Button>
            <Button variant="outline" size="icon" aria-label="Redo" title="Redo (Ctrl+Y)" disabled={!canRedo} onClick={redo}>
              <ArrowClockwise aria-hidden="true" />
            </Button>
            <DropdownMenu
              label="Symmetry"
              icon={<FlipVertical aria-hidden="true" />}
              className="editor__compact editor__symmetry"
              items={symmetryItems}
              disabled={strips.length === 0}
            />
            <Button className="editor__compact" onClick={addStrip}><Plus aria-hidden="true" /><span className="editor__compact-label">Add strip</span></Button>
            {phoneToolbar && (
              <>
                <Button ref={renameButtonRef} variant="outline" size="icon" aria-label="Rename board" title="Rename board" disabled={rename.isEditing} onClick={rename.start}>
                  <PencilSimple aria-hidden="true" />
                </Button>
                <Button variant="outline" className="editor__compact editor__designs" onClick={() => setDesignsOpen(true)}><FolderOpen aria-hidden="true" /><span className="editor__compact-label">Designs</span></Button>
              </>
            )}
          </div>
          <ButtonLink to="/recipe" variant="outline" className="editor__recipe">View &amp; print recipe</ButtonLink>
          {!phoneToolbar && (
            <Button variant="outline" className="editor__compact editor__designs" onClick={() => setDesignsOpen(true)}><FolderOpen aria-hidden="true" /><span className="editor__compact-label">Designs</span></Button>
          )}
          </>}
        </div>
      )}

      <p className="visually-hidden" role="status" aria-live="polite">{announcement}</p>

      {picking ? (
        <WelcomeView headingRef={headingRef} />
      ) : blocked ? (
        <div className="editor__intro">
          {saveError && <Alert variant="error" role="alert">{saveError}</Alert>}
          <RecoveryNotice onStart={() => setTemporary(true)} />
        </div>
      ) : (
        <div className="editor__workspace">
          <div className="editor__bench">
            <RecoveryNotice />
            {saveError && <Alert variant="error" role="alert">{saveError}</Alert>}
            <div className="editor__summary">
              {strips.length > 0 && <BoardMiniature />}
              <div className="editor__figures">
                {recipe.buildable ? (
                  <>
                    <CheckCircle className="editor__ok" aria-hidden="true" weight="bold" />
                    <span className="visually-hidden">Buildable</span>
                  </>
                ) : (
                  <>
                    <Warning className="editor__err" aria-hidden="true" weight="bold" />
                    <span className="visually-hidden">Has build errors</span>
                  </>
                )}
                <span className="editor__size mono">
                  <span>{size(summary.finishedLengthUm)}</span>
                  <span aria-hidden="true">×</span>
                  <span>{size(summary.finishedWidthUm)}</span>
                  <span aria-hidden="true">×</span>
                  <span>{size(summary.finishedThicknessUm)}</span>
                </span>
                <span className="mono">{count(summary.stripCount, 'strip')}</span>
                {summary.boardsRequired !== null && <span className="mono">{count(summary.boardsRequired, 'board')}</span>}
                {summary.estimatedCostCents !== null && (
                  <span className="editor__cost mono" title={partialCost ? 'Excludes unpriced species' : undefined}>
                    <span className="visually-hidden">Estimated cost{partialCost ? ' for priced species only' : ''} </span>
                    {money(summary.estimatedCostCents)}{partialCost ? '+' : ''}
                  </span>
                )}
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="editor__jump"
                aria-label="Board and stock settings"
                title="Board and stock settings"
                onClick={() => {
                  const target = document.getElementById('board-settings')
                  if (!target) return
                  target.scrollIntoView?.({ block: 'start', behavior: 'instant' })
                  target.focus({ preventScroll: true })
                }}
              >
                <SlidersHorizontal aria-hidden="true" />
              </Button>
            </div>
            {!recipe.buildable && (
              <Alert variant="error">
                <p className="editor__alert-title"><Warning aria-hidden="true" weight="bold" />Board cannot be built yet</p>
                <ul>
                  {recipe.errors.map((issue) => <li key={`${issue.code}:${issue.message}`}>{issue.message}</li>)}
                </ul>
                {stockErrorSpeciesId && (
                  <div className="editor__alert-action">
                    <Button
                      variant="outline"
                      onClick={() => setStockRequest((prev) => ({ speciesId: stockErrorSpeciesId, token: (prev?.token ?? 0) + 1 }))}
                    >
                      Open Lumber stock
                    </Button>
                  </div>
                )}
              </Alert>
            )}
            {safetySummary && (
              <Disclosure
                key={design.id}
                className="editor__safety"
                summary={
                  <span className="editor__safety-summary">
                    <Warning aria-hidden="true" weight="bold" />
                    {safetySummary}
                  </span>
                }
              >
                <ul className="editor__safety-list">
                  {safetyWarnings.map((issue) => <li key={`${issue.code}:${issue.message}`}>{issue.message}</li>)}
                </ul>
              </Disclosure>
            )}
            {viewMode === '2d' ? (
              <BoardCanvas
                selectedId={selected?.id ?? null}
                maxWidthUm={MAX_WIDTH_UM[unit]}
                invalidStripIds={invalidStripIds}
                focusToken={focusToken}
                onSelect={setSelectedId}
                onFocusStrip={focusStrip}
                onMove={moveStrip}
                onStep={stepWidth}
                onDelete={deleteStrip}
                onAdd={addStrip}
              />
            ) : (
              <Board3DErrorBoundary
                key={view3DAttempt}
                design={design}
                invalidStripIds={invalidStripIds}
                onReturnTo2D={returnTo2D}
              >
                <Suspense fallback={<Board3DLoadingPanel />}>
                  <LazyBoard3DViewport
                    design={design}
                    designId={design.id}
                    selectedId={selected?.id ?? null}
                    invalidStripIds={invalidStripIds}
                    onSelect={selectStripFrom3D}
                    onAddStrip={addStrip}
                    onUndo={undo}
                    onRedo={redo}
                    onAnnounce={announce}
                    onReturnTo2D={returnTo2D}
                  />
                </Suspense>
              </Board3DErrorBoundary>
            )}
          </div>
          <StripInspector
            key={design.id}
            strip={selected}
            stockRequest={stockRequest}
            onSpecies={(stripId, speciesId) => {
              setSelectedId(stripId)
              setStrips(patchStrip(stripId, { speciesId }), `Strip ${indexOf(stripId) + 1} is now ${speciesName(speciesId)}.`)
            }}
            onWidth={setWidth}
            onStep={stepWidth}
            onMove={moveFromInspector}
            onDuplicate={duplicateStrip}
            onDelete={deleteStrip}
          />
        </div>
      )}
      {designsOpen && <DesignsModal onClose={() => setDesignsOpen(false)} />}
    </div>
  )
}
