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

/** The least height of a strip on a touch screen, in rem: a 44px target and its 1px dividing line. */
const TOUCH_REM = 2.8125
/** How many times the least height the strips may average before the narrowest stop shrinking in scale. */
const MAX_TOUCH_STRETCH = 1.6
/** Desktop thin-strip floor (0.625rem) and the height below which strips show a hover title. */
const THIN_STRIP_PX = 10
const THIN_TITLE_PX = 12
/** How close to the edge of the screen a reorder drag starts scrolling, and how far it goes each frame. */
const SCROLL_EDGE_PX = 48
const SCROLL_STEP_PX = 6

/**
 * How tall touch screens draw the strips: rem per um of width. The narrowest strip gets the least
 * height and the rest follow in proportion, unless that would make the board too tall to work with.
 */
function touchScale({ strips }: { strips: { widthUm: number }[] }) {
  const total = strips.reduce((sum, strip) => sum + strip.widthUm, 0)
  const narrowest = Math.min(...strips.map((strip) => strip.widthUm))
  const longest = strips.length * MAX_TOUCH_STRETCH
  const even = total / narrowest <= longest
  return { even, remPerUm: TOUCH_REM * (even ? 1 / narrowest : longest / total) }
}

/** The board as it will look, to scale, for screens that stretch the strips to fit a finger. */
export function BoardMiniature() {
  const { previewDesign: design } = useBoardStore()
  return (
    <span className="board-miniature" aria-hidden="true" style={{ aspectRatio: `${design.finishedLengthUm} / ${finishedWidthUm(design)}` }}>
      {design.strips.map((strip) => (
        <span key={strip.id} style={{ flexGrow: strip.widthUm, background: SPECIES.find((item) => item.id === strip.speciesId)?.color }} />
      ))}
    </span>
  )
}

/** The gap between strips at a height on the screen: 0 is above the first strip. */
function dropIndexAt(board: Element | null, clientY: number) {
  return [...(board?.children ?? [])].filter((item) => {
    const { top, height } = item.getBoundingClientRect()
    return top + height / 2 < clientY
  }).length
}

type Drag =
  | { kind: 'resize'; pointerId: number; stripId: string; startY: number; umPerPx: number; startWidthUm: number | null; widthUm: number | null }
  | { kind: 'reorder'; pointerId: number; stripId: string; startY: number; dropIndex: number | null }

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
  const [boardWidthPx, setBoardWidthPx] = useState(0)

  const hasStrips = strips.length > 0
  useLayoutEffect(() => {
    const board = boardRef.current
    if (!board) {
      setBoardWidthPx(0)
      return
    }
    const measure = () => setBoardWidthPx(board.getBoundingClientRect().width)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(board)
    return () => observer.disconnect()
  }, [hasStrips])

  // The size cap and thin-strip mode follow the committed board, so the scale holds still during a resize.
  const scaleDesign = committed.strips.length ? committed : design
  const narrowestCommittedWidthUm = scaleDesign.strips.length ? Math.min(...scaleDesign.strips.map((strip) => strip.widthUm)) : 0
  const thin = boardWidthPx > 0 && scaleDesign.strips.length > 0 && (boardWidthPx * narrowestCommittedWidthUm) / scaleDesign.finishedLengthUm < THIN_STRIP_PX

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
      const boardPx = boardRef.current?.getBoundingClientRect().height
      if (!boardPx) return
      // Strips held at the least height are out of scale, so the scale is then read off the others.
      const umPerPx = !window.matchMedia?.('(pointer: coarse)').matches && thin
        ? finishedLengthUm / boardWidthPx
        : touchScale(committed).even
          ? widthUm / boardPx
          : Math.max(...strips.map((strip, index) => strip.widthUm / boardRef.current!.children[index]!.getBoundingClientRect().height))
      updateDrag({ ...base, kind, startY: event.clientY, umPerPx, startWidthUm: null, widthUm: null })
    } else {
      updateDrag({ ...base, kind, startY: event.clientY, dropIndex: null })
    }
    event.currentTarget.setPointerCapture?.(event.pointerId)
    onSelect(stripId)
  }

  // Holding a strip near the top or bottom of the screen scrolls to the strips beyond it.
  const reordering = drag?.kind === 'reorder'
  const pointerY = useRef<number | null>(null)
  useEffect(() => {
    if (!reordering) return
    pointerY.current = null
    let frame = requestAnimationFrame(function scroll() {
      frame = requestAnimationFrame(scroll)
      const y = pointerY.current
      const current = dragRef.current
      if (y === null || current?.kind !== 'reorder') return
      const board = boardRef.current!.getBoundingClientRect()
      // The strip controls cover the bottom of a phone screen.
      const dock = document.querySelector('.inspector__strip')
      const bottom = dock && getComputedStyle(dock).position === 'sticky' ? dock.getBoundingClientRect().top : window.innerHeight
      // Only towards the edge the strip is being taken to, as it may have been picked up beside the other.
      const up = y < current.startY && y < SCROLL_EDGE_PX && board.top < 0
      const down = y > current.startY && y > bottom - SCROLL_EDGE_PX && board.bottom > bottom
      const step = up ? -SCROLL_STEP_PX : down ? SCROLL_STEP_PX : 0
      if (!step) return
      window.scrollBy({ top: step, behavior: 'instant' })
      const dropIndex = dropIndexAt(boardRef.current, y)
      if (dropIndex !== current.dropIndex) updateDrag({ ...current, dropIndex })
    })
    return () => cancelAnimationFrame(frame)
  }, [reordering])

  // Touch screens show less of the board and keep the controls in reach, so the strip they act on is kept in view.
  const selectedIndex = strips.findIndex((strip) => strip.id === selectedId)
  const shown = useRef(`${selectedId}:${selectedIndex}`)
  useEffect(() => {
    const now = `${selectedId}:${selectedIndex}`
    if (shown.current === now) return
    shown.current = now
    if (dragRef.current || !window.matchMedia?.('(pointer: coarse)').matches) return
    boardRef.current?.children[selectedIndex]?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [selectedId, selectedIndex])

  function moveDrag(event: PointerEvent) {
    const current = dragRef.current
    if (!current || event.pointerId !== current.pointerId) return

    if (current.kind === 'reorder') {
      pointerY.current = event.clientY
      const dropIndex = dropIndexAt(boardRef.current, event.clientY)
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
    } else if (event.key === 'Home' || event.key === 'End') {
      const toIndex = event.key === 'Home' ? 0 : strips.length - 1
      if (toIndex !== index) {
        if (event.altKey) onMove(id, toIndex)
        else onSelect(strips[toIndex]!.id)
      }
      onFocusStrip()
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

  const capRatio = committed.finishedLengthUm / (finishedWidthUm(committed) || widthUm)
  const touch = touchScale(scaleDesign)
  const isCoarse = typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches)

  return (
    <div ref={rootRef} className={['drawing', !touch.even && 'drawing--uneven', thin && 'drawing--thin'].filter(Boolean).join(' ')} style={{ '--cap-ratio': capRatio } as CSSProperties}>
      <Ruler axis="length" totalUm={finishedLengthUm} unit={unit} />
      <Ruler axis="width" totalUm={widthUm} unit={unit} />
      <p id={instructionsId} className="visually-hidden">Use Up and Down arrows to select strips, Alt with arrows to reorder, Home and End to jump to the first or last strip (with Alt to move it there), plus or minus to resize, and Delete to remove.</p>
      <ol ref={boardRef} className="board" aria-label="Board strips" aria-describedby={instructionsId} style={{ '--board-ratio': `${finishedLengthUm} / ${widthUm}` } as CSSProperties} onKeyDown={onKeyDown}>
        {strips.map((strip, index) => {
          const species = SPECIES.find((item) => item.id === strip.speciesId)
          const selected = strip.id === selectedId
          const invalid = invalidStripIds.has(strip.id)
          const dropIndex = drag?.kind === 'reorder' ? drag.dropIndex : null
          const stripPx = boardWidthPx > 0 ? (boardWidthPx * strip.widthUm) / finishedLengthUm : Infinity
          const title = !isCoarse && stripPx < THIN_TITLE_PX
            ? `#${index + 1} ${speciesName(strip.speciesId)} ${formatMeasurement(strip.widthUm, unit)}`
            : undefined
          return (
            <li
              key={strip.id}
              title={title}
              className={[
                'strip',
                invalid && 'strip--invalid',
                drag?.stripId === strip.id && 'strip--dragging',
                dropIndex === index && 'strip--drop-before',
                dropIndex === strips.length && index === strips.length - 1 && 'strip--drop-after',
              ].filter(Boolean).join(' ')}
              data-selected={selected}
              style={{ flexGrow: strip.widthUm, '--strip-ratio': strip.widthUm / finishedLengthUm, '--strip-touch': `${strip.widthUm * touch.remPerUm}rem`, '--strip-fill': species?.color, '--strip-text': species?.textColor } as CSSProperties}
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
