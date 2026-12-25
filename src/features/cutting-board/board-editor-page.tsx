// The designer workspace: toolbar, buildability status, board drawing and inspector.
import { ArrowClockwise, ArrowCounterClockwise, CheckCircle, Plus, Warning } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import type { BoardStrip, GrainMode, UnitSystem } from '@/domain/cutting-board/types'
import { createId } from '@/domain/shared/id'
import { speciesName } from '@/domain/shared/species'
import { formatMeasurement, stepMeasurement, umFromInches, umFromMillimeters } from '@/domain/shared/units'
import { BoardCanvas } from './board-canvas'
import { useBoardStore } from './board-store'
import { StripInspector } from './strip-inspector'
import './editor.css'

/** The widest a step or a drag can take a strip, matching the typed limit. */
const MAX_WIDTH_UM: Record<UnitSystem, number> = { in: umFromInches(120), mm: umFromMillimeters(3000) }
/** For the first strip of an empty board. It fits the default stock in both grain modes. */
const NEW_STRIP_UM: Record<UnitSystem, number> = { in: umFromInches(1.25), mm: umFromMillimeters(30) }

const GRAINS: [GrainMode, string][] = [['edge', 'Edge grain'], ['face', 'Face grain']]
const UNITS: [UnitSystem, string][] = [['in', 'Units set to inches.'], ['mm', 'Units set to millimetres.']]

const isTextEntry = (target: EventTarget | null) =>
  target instanceof Element && target.matches('textarea, input:not([type="checkbox"], [type="radio"]), [contenteditable]')

const count = (amount: number, noun: string) => `${amount} ${noun}${amount === 1 ? '' : 's'}`

export function BoardEditorPage() {
  const { previewDesign: design, recipe, canUndo, canRedo, saveError, announcement, updateDesign, undo, redo, announce } = useBoardStore()
  const { strips, unit, grain } = design

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [focusToken, setFocusToken] = useState(0)
  const selected = strips.find((strip) => strip.id === selectedId) ?? strips[0] ?? null
  const focusStrip = () => setFocusToken((token) => token + 1)

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || isTextEntry(event.target)) return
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
    updateDesign({ ...design, strips: next })
    announce(message)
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

  /** Adds to the end of the board, matching the selected strip. */
  function addStrip() {
    const added: BoardStrip = selected ? { ...selected, id: createId() } : { id: createId(), speciesId: 'maple', widthUm: NEW_STRIP_UM[unit] }
    setSelectedId(added.id)
    setStrips([...strips, added], `Added a ${speciesName(added.speciesId)} strip at position ${strips.length + 1}.`)
    if (!strips.length) focusStrip()
  }

  function mirror() {
    setSelectedId(selected?.id ?? null)
    setStrips(strips.toReversed(), 'Mirrored the strip order.')
  }

  const size = (um: number) => formatMeasurement(um, unit)
  const { summary } = recipe

  return (
    <div className="editor">
      <div className="editor__toolbar">
        <h1>{design.name}</h1>
        <div className="editor__segment" role="group" aria-label="Grain">
          {GRAINS.map(([value, label]) => (
            <Button
              key={value}
              variant={grain === value ? 'default' : 'outline'}
              aria-pressed={grain === value}
              onClick={() => {
                updateDesign({ ...design, grain: value })
                announce(`Grain set to ${label.toLowerCase()}.`)
              }}
            >
              {label}
            </Button>
          ))}
        </div>
        <div className="editor__segment editor__segment--unit" role="group" aria-label="Units">
          {UNITS.map(([value, message]) => (
            <Button
              key={value}
              className="mono"
              variant={unit === value ? 'default' : 'outline'}
              aria-pressed={unit === value}
              onClick={() => {
                updateDesign({ ...design, unit: value })
                announce(message)
              }}
            >
              {value}
            </Button>
          ))}
        </div>
        <div className="action-row">
          <Button variant="outline" size="icon" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={undo}>
            <ArrowCounterClockwise aria-hidden="true" />
          </Button>
          <Button variant="outline" size="icon" aria-label="Redo" title="Redo (Ctrl+Y)" disabled={!canRedo} onClick={redo}>
            <ArrowClockwise aria-hidden="true" />
          </Button>
          <Button variant="outline" disabled={strips.length < 2} onClick={mirror}>Mirror</Button>
          <Button onClick={addStrip}><Plus aria-hidden="true" />Add strip</Button>
        </div>
      </div>

      <p className="visually-hidden" role="status" aria-live="polite">{announcement}</p>

      <div className="editor__workspace">
        <div className="editor__bench">
          {saveError && <Alert variant="error" role="alert">{saveError}</Alert>}
          {recipe.buildable ? (
            <div className="editor__summary">
              <CheckCircle className="editor__ok" aria-hidden="true" weight="bold" />
              <span className="visually-hidden">Buildable</span>
              <span className="editor__size mono">
                <span>{size(summary.finishedLengthUm)}</span>
                <span aria-hidden="true">×</span>
                <span>{size(summary.finishedWidthUm)}</span>
                <span aria-hidden="true">×</span>
                <span>{size(summary.finishedThicknessUm)}</span>
              </span>
              <span className="mono">{count(summary.stripCount, 'strip')}</span>
              <span className="mono">{count(summary.boardsRequired ?? 0, 'board')}</span>
            </div>
          ) : (
            <Alert variant="error">
              <p className="editor__alert-title"><Warning aria-hidden="true" weight="bold" />Board cannot be built yet</p>
              <ul>
                {recipe.errors.map((issue) => <li key={`${issue.code}:${issue.message}`}>{issue.message}</li>)}
              </ul>
            </Alert>
          )}
          <BoardCanvas
            selectedId={selected?.id ?? null}
            maxWidthUm={MAX_WIDTH_UM[unit]}
            invalidStripIds={new Set(recipe.errors.flatMap((issue) => issue.stripIds ?? []))}
            focusToken={focusToken}
            onSelect={setSelectedId}
            onFocusStrip={focusStrip}
            onMove={moveStrip}
            onStep={stepWidth}
            onDelete={deleteStrip}
            onAdd={addStrip}
          />
        </div>
        <StripInspector
          strip={selected}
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
    </div>
  )
}
