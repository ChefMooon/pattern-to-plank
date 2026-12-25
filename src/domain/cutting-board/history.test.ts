import { describe, expect, it } from 'vitest'
import {
  cancelPreview,
  commitPreview,
  createHistory,
  HISTORY_LIMIT,
  pushSnapshot,
  redo,
  replacePresent,
  undo,
  type History,
} from './history'

const board = (width: number) => ({ width })

/** Ten live preview updates, as during one drag. */
function drag(history: History<{ width: number }>) {
  for (let width = 1; width <= 10; width += 1) history = replacePresent(history, board(width))
  return history
}

describe('drag preview', () => {
  it('shows each preview without adding undo steps', () => {
    const history = drag(createHistory(board(0)))
    expect(history.present).toEqual(board(10))
    expect(history.past).toEqual([])
  })

  it('commits one drag as one undo step', () => {
    const start = board(0)
    const committed = commitPreview(drag(createHistory(start)))
    expect(committed.past).toEqual([start])

    const undone = undo(committed)
    expect(undone.present).toBe(start)
    expect(undone.past).toEqual([])
    expect(redo(undone).present).toEqual(board(10))
  })

  it('restores the pre-drag state on cancel, and a late commit adds nothing', () => {
    const start = board(0)
    const cancelled = cancelPreview(drag(createHistory(start)))
    expect(cancelled.present).toBe(start)
    expect(commitPreview(cancelled).past).toEqual([])
  })

  it('adds no step when a drag ends where it started', () => {
    const start = board(0)
    const history = commitPreview(replacePresent(drag(createHistory(start)), board(0)))
    expect(history.present).toBe(start)
    expect(history.past).toEqual([])
  })

  it('keeps the dragged state as its own step when another edit or undo arrives mid-drag', () => {
    const pushed = pushSnapshot(drag(createHistory(board(0))), board(20))
    expect(pushed.past).toEqual([board(0), board(10)])
    expect(undo(drag(createHistory(board(0)))).present).toEqual(board(0))
  })
})

describe('undo and redo', () => {
  it('walks back and forward, and a new edit drops the redo stack', () => {
    let history = pushSnapshot(pushSnapshot(createHistory(board(1)), board(2)), board(3))
    history = undo(undo(history))
    expect(history.present).toEqual(board(1))
    history = redo(history)
    expect(history.present).toEqual(board(2))
    history = pushSnapshot(history, board(9))
    expect(history.future).toEqual([])
    expect(redo(history)).toBe(history)
  })

  it('ignores an unchanged edit and undo with nothing to undo', () => {
    const history = createHistory(board(1))
    expect(pushSnapshot(history, board(1))).toBe(history)
    expect(undo(history)).toBe(history)
  })

  it('keeps the last 50 steps', () => {
    let history = createHistory(board(0))
    for (let width = 1; width <= 60; width += 1) history = pushSnapshot(history, board(width))
    expect(HISTORY_LIMIT).toBe(50)
    expect(history.past).toHaveLength(50)
    expect(history.past[0]).toEqual(board(10))
  })
})
