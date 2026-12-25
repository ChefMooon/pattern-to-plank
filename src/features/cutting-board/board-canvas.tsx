// The scaled board drawing: rulers, the strip list and the pointer drags.
import { ArrowsVertical, DotsSixVertical, Plus, Warning } from '@phosphor-icons/react'
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { Button } from '@/components/ui/button'
import { finishedWidthUm } from '@/domain/cutting-board/geometry'
import type { UnitSystem } from '@/domain/cutting-board/types'
import { SPECIES, speciesName } from '@/domain/shared/species'
import { formatMeasurement, snapMeasurement, stepMeasurement, umFromInches, umFromMillimeters } from '@/domain/shared/units'
import { useBoardStore } from './board-store'

/** Major ruler intervals and the minor tick that goes with each, in inches or mm. */
const TICKS: Record<UnitSystem, [major: number, minor: number][]> = {
  in: [[1, 0.25], [2, 0.5], [3, 1], [6, 1], [12, 3], [24, 6], [48, 12]],
  mm: [[20, 4], [50, 10], [100, 20], [200, 40], [500, 100], [1000, 200]],
}

/** At most six major intervals. Past the table the last one doubles, so no size can draw endless ticks. */
function tickSteps(total: number, unit: UnitSystem): [major: number, minor: number] {
  const listed = TICKS[unit].find(([step]) => total / step <= 6)
  if (listed) return listed
  let [major, minor] = TICKS[unit].at(-1)!
  while (total / major > 6) [major, minor] = [major * 2, minor * 2]
  return [major, minor]
}

function Ruler({ axis, totalUm, unit }: { axis: 'length' | 'width'; totalUm: number; unit: UnitSystem }) {
  const total = totalUm / (unit === 'in' ? umFromInches(1) : umFromMillimeters(1))
  const [major, minor] = tickSteps(total, unit)
  const ticks = Array.from({ length: Math.floor(total / minor + 1e-6) + 1 }, (_, index) => index * minor)

  return (
    <div className={`ruler ruler--${axis}`}>
      <span className="ruler__total mono">
        <span className="visually-hidden">{axis === 'length' ? 'Finished length ' : 'Finished width '}</span>
        {formatMeasurement(totalUm, unit)}
      </span>
      <div className="ruler__scale" aria-hidden="true">
        {ticks.map((value) => {
          const isMajor = Number.isInteger(value / major)
          return (
            <span key={value} className={isMajor ? 'ruler__tick ruler__tick--major' : 'ruler__tick'} style={{ '--at': `${(value / total) * 100}%` } as CSSProperties}>
              {isMajor && <span className="ruler__label mono">{value}</span>}
            </span>
          )
        })}
      </div>
    </div>
  )
}

type Drag =
  | { kind: 'resize'; pointerId: number; stripId: string; startY: number; umPerPx: number; startWidthUm: number | null; widthUm: number | null }
  | { kind: 'reorder'; pointerId: number; stripId: string; dropIndex: number | null }

export type BoardCanvasProps = {
  selectedId: string | null
  /** The widest a resize can take a strip. */
  maxWidthUm: number
  invalidStripIds: ReadonlySet<string>
  /** Changes when focus should move to the selected strip. */
  focusToken: number
  onSelect: (stripId: string) => void
  onFocusStrip: () => void
  /** Moves a strip so it ends up at `toIndex`. */
  onMove: (stripId: string, toIndex: number) => void
  onStep: (stripId: string, deltaSteps: number) => void
  onDelete: (stripId: string) => void
  onAdd: () => void
}

export function BoardCanvas({ selectedId, maxWidthUm, invalidStripIds, focusToken, onSelect, onFocusStrip, onMove, onStep, onDelete, onAdd }: BoardCanvasProps) {
  const { design: committed, previewDesign: design, previewChange, commitPreview, cancelPreview, holdSync, releaseSync } = useBoardStore()
  const { strips, unit, finishedLengthUm } = design
  const widthUm = finishedWidthUm(design)

  const instructionsId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const boardRef = useRef<HTMLOListElement>(null)
  const dragRef = useRef<Drag | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)

  const updateDrag = (next: Drag | null) => {
    dragRef.current = next
    setDrag(next)
  }

  const cancelDrag = () => {
    if (!dragRef.current) return
    if (dragRef.current.kind === 'resize') cancelPreview()
    updateDrag(null)
  }

  // Changes from other tabs wait until the drag is over.
  const dragging = drag !== null
  const sync = useRef({ holdSync, releaseSync })
  useEffect(() => {
    if (!dragging) return
    const { holdSync, releaseSync } = sync.current
    holdSync()
    return releaseSync
  }, [dragging])

  // While dragging, Escape cancels and no other key reaches the editor.
  useEffect(() => {
    if (!dragging) return
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      event.stopPropagation()
      if (event.key === 'Escape' || event.ctrlKey || event.metaKey) event.preventDefault()
      if (event.key !== 'Escape') return
      if (dragRef.current?.kind === 'resize') cancelPreview()
      dragRef.current = null
      setDrag(null)
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [dragging, cancelPreview])

  // Leaving the page mid-drag must not leave a preview behind.
  const cancelRef = useRef(cancelPreview)
  useEffect(() => () => {
    if (dragRef.current?.kind === 'resize') cancelRef.current()
    dragRef.current = null
  }, [])

  const focused = useRef(focusToken)
  useLayoutEffect(() => {
    if (focused.current === focusToken) return
    focused.current = focusToken
    rootRef.current?.querySelector<HTMLElement>('[data-selected="true"] .strip__select, .board-empty button')?.focus()
  }, [focusToken])

  function startDrag(event: PointerEvent<HTMLElement>, stripId: string, kind: Drag['kind']) {
    if (event.button !== 0 || dragRef.current) return
    const base = { pointerId: event.pointerId, stripId }
    if (kind === 'resize') {
      const boardPx = boardRef.current?.getBoundingClientRect().width
      if (!boardPx) return
      updateDrag({ ...base, kind, startY: event.clientY, umPerPx: finishedLengthUm / boardPx, startWidthUm: null, widthUm: null })
    } else {
      updateDrag({ ...base, kind, dropIndex: null })
    }
    event.currentTarget.setPointerCapture?.(event.pointerId)
    onSelect(stripId)
  }

  /** The gap the pointer is over: 0 is above the first strip. */
  function dropIndexAt(clientY: number) {
    const items = [...(boardRef.current?.children ?? [])]
    return items.filter((item) => {
      const { top, height } = item.getBoundingClientRect()
      return top + height / 2 < clientY
    }).length
  }

  function moveDrag(event: PointerEvent) {
    const current = dragRef.current
    if (!current || event.pointerId !== current.pointerId) return

    if (current.kind === 'reorder') {
      const dropIndex = dropIndexAt(event.clientY)
      if (dropIndex !== current.dropIndex) updateDrag({ ...current, dropIndex })
      return
    }

    const strip = strips.find((item) => item.id === current.stripId)
    if (!strip) return
    const startWidthUm = current.startWidthUm ?? strip.widthUm
    const snapUm = stepMeasurement(0, unit, 1)
    const deltaUm = (event.clientY - current.startY) * current.umPerPx
    // Under half a step keeps the exact stored width, even when it is off the grid.
    const next = Math.abs(deltaUm) < snapUm / 2 ? startWidthUm : Math.min(maxWidthUm, Math.max(snapUm, snapMeasurement(startWidthUm + deltaUm, unit)))
    if (next === strip.widthUm) return
    updateDrag({ ...current, startWidthUm, widthUm: next })
    previewChange({ ...design, strips: strips.map((item) => (item.id === strip.id ? { ...item, widthUm: next } : item)) })
  }

  function endDrag(event: PointerEvent) {
    const current = dragRef.current
    if (!current || event.pointerId !== current.pointerId) return
    updateDrag(null)
    const index = strips.findIndex((item) => item.id === current.stripId)

    if (current.kind === 'resize') {
      const resized = current.widthUm !== null && current.widthUm !== current.startWidthUm
      commitPreview(resized ? `Strip ${index + 1} width is now ${formatMeasurement(current.widthUm!, unit)}.` : '')
    } else if (current.dropIndex !== null) {
      // Gaps below the strip shift up by one once it is lifted out.
      const toIndex = current.dropIndex > index ? current.dropIndex - 1 : current.dropIndex
      if (toIndex !== index) onMove(current.stripId, toIndex)
    }
    onFocusStrip()
  }

  const dragHandlers = { onPointerMove: moveDrag, onPointerUp: endDrag, onPointerCancel: cancelDrag, onLostPointerCapture: cancelDrag }

  function onKeyDown(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey) return
    const index = strips.findIndex((item) => item.id === selectedId)
    if (index < 0) return
    const { id } = strips[index]!
    const direction = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0

    if (direction) {
      const toIndex = index + direction
      if (toIndex >= 0 && toIndex < strips.length) {
        if (event.altKey) onMove(id, toIndex)
        else onSelect(strips[toIndex]!.id)
        onFocusStrip()
      }
    } else if (event.altKey) {
      return
    } else if (['+', '=', ']'].includes(event.key)) {
      onStep(id, 1)
    } else if (['-', '['].includes(event.key)) {
      onStep(id, -1)
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      onDelete(id)
    } else {
      return
    }
    event.preventDefault()
  }

  if (!strips.length) {
    return (
      <div ref={rootRef} className="board-empty">
        <p>No strips yet. Add a strip to start designing.</p>
        <Button onClick={onAdd}><Plus aria-hidden="true" />Add strip</Button>
      </div>
    )
  }

  // The size cap follows the committed board, so the scale holds still during a resize.
  const capRatio = committed.finishedLengthUm / (finishedWidthUm(committed) || widthUm)

  return (
    <div ref={rootRef} className="drawing" style={{ '--cap-ratio': capRatio } as CSSProperties}>
      <Ruler axis="length" totalUm={finishedLengthUm} unit={unit} />
      <Ruler axis="width" totalUm={widthUm} unit={unit} />
      <p id={instructionsId} className="visually-hidden">Use Up and Down arrows to select strips, Alt with arrows to reorder, plus or minus to resize, and Delete to remove.</p>
      <ol ref={boardRef} className="board" aria-label="Board strips" aria-describedby={instructionsId} style={{ aspectRatio: `${finishedLengthUm} / ${widthUm}` }} onKeyDown={onKeyDown}>
        {strips.map((strip, index) => {
          const species = SPECIES.find((item) => item.id === strip.speciesId)
          const selected = strip.id === selectedId
          const invalid = invalidStripIds.has(strip.id)
          const dropIndex = drag?.kind === 'reorder' ? drag.dropIndex : null
          return (
            <li
              key={strip.id}
              className={[
                'strip',
                invalid && 'strip--invalid',
                drag?.stripId === strip.id && 'strip--dragging',
                dropIndex === index && 'strip--drop-before',
                dropIndex === strips.length && index === strips.length - 1 && 'strip--drop-after',
              ].filter(Boolean).join(' ')}
              data-selected={selected}
              style={{ flexGrow: strip.widthUm, '--strip-fill': species?.color, '--strip-text': species?.textColor } as CSSProperties}
            >
              <span className="strip__grip" aria-hidden="true" onPointerDown={(event) => startDrag(event, strip.id, 'reorder')} {...dragHandlers}>
                <DotsSixVertical />
              </span>
              <button type="button" className="strip__select" aria-pressed={selected} tabIndex={selected ? 0 : -1} onClick={() => onSelect(strip.id)}>
                <span className="strip__index mono">#{index + 1}</span>
                <span className="strip__name">{speciesName(strip.speciesId)}</span>
                {invalid && <><Warning aria-hidden="true" weight="bold" /><span className="visually-hidden">Cannot be built</span></>}
                <span className="strip__width mono">{formatMeasurement(strip.widthUm, unit)}</span>
              </button>
              {selected && (
                <span className="strip__resize" aria-hidden="true" onPointerDown={(event) => startDrag(event, strip.id, 'resize')} {...dragHandlers}>
                  <ArrowsVertical />
                </span>
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
