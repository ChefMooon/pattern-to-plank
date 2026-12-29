import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EXAMPLE_BOARDS } from '@/domain/cutting-board/examples'
import type { CuttingBoardDesignV1 } from '@/domain/cutting-board/types'
import { STORAGE_KEY, type DesignLibrary } from '@/domain/shared/storage'
import { BoardStoreProvider, useBoardStore } from './board-store'

/** Each call is one tab: its own store on the same device storage. */
const openTab = () => renderHook(() => useBoardStore(), { wrapper: BoardStoreProvider })
type Tab = ReturnType<typeof openTab>

const library = (): DesignLibrary => JSON.parse(localStorage.getItem(STORAGE_KEY)!)
const names = () => library().designs.map((design) => design.name)
const prep = () => EXAMPLE_BOARDS[0].create()
const serving = () => EXAMPLE_BOARDS[1].create()
const PREP = 'Walnut & Maple Prep Board'
const SERVING = 'Classic Striped Serving Board'

function seed(...designs: CuttingBoardDesignV1[]) {
  const saved = designs.map((design) => ({ ...design, updatedAt: '2026-01-01T00:00:00.000Z' }))
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: 1, activeDesignId: saved[0]?.id ?? null, designs: saved }))
  return saved
}

/** jsdom does not tell a window about its own writes, so the event another tab causes is sent by hand. */
const announceStorage = () => act(() => void window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY })))

const longer = (tab: Tab, finishedLengthUm: number) => act(() => tab.result.current.updateDesign({ ...tab.result.current.design, finishedLengthUm }))

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-02-01T00:00:00Z') })
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('two tabs on one device', () => {
  it('keeps a design added elsewhere when a stale tab saves', () => {
    const [first] = seed(prep())
    const a = openTab()
    const b = openTab()

    act(() => a.result.current.duplicateDesign(first!.id))
    longer(b, 500_000)

    expect(names()).toEqual([PREP, `${PREP} (copy)`])
    expect(library().designs[0]!.finishedLengthUm).toBe(500_000)
  })

  it('keeps an edit to another design when a stale tab renames, duplicates or imports', () => {
    const [first, second] = seed(prep(), serving())
    const a = openTab()
    const b = openTab()

    longer(a, 500_000)
    act(() => b.result.current.renameDesign(second!.id, 'Cheese board'))
    act(() => b.result.current.duplicateDesign(second!.id))
    act(() => void b.result.current.importDesign(b.result.current.exportDesign(second!.id)!))

    expect(library().designs.find((design) => design.id === first!.id)!.finishedLengthUm).toBe(500_000)
    expect(names()).toEqual([PREP, 'Cheese board', 'Cheese board (copy)', 'Cheese board (imported)'])
  })

  it('does not bring back a design deleted elsewhere with an unrelated write', () => {
    const [, second] = seed(prep(), serving())
    const a = openTab()
    const b = openTab()

    act(() => a.result.current.deleteDesign(second!.id))
    longer(b, 500_000)

    expect(names()).toEqual([PREP])
  })

  it('keeps the open design when it is deleted elsewhere, and saves it again on the next change', () => {
    const [first] = seed(prep())
    const a = openTab()
    const b = openTab()

    act(() => a.result.current.deleteDesign(first!.id))
    announceStorage()
    expect(b.result.current.design.id).toBe(first!.id)
    expect(b.result.current.deletedElsewhere).toBe(true)
    expect(names()).toEqual([])

    act(() => void b.result.current.importDesign(a.result.current.exportDesign(a.result.current.design.id)!))
    expect(b.result.current.design.id).toBe(first!.id)

    longer(b, 500_000)
    expect(library().designs.find((design) => design.id === first!.id)!.finishedLengthUm).toBe(500_000)
    expect(b.result.current.deletedElsewhere).toBe(false)
  })

  it('shows a change made elsewhere and clears the undo history of the changed design', () => {
    seed(prep())
    const a = openTab()
    const b = openTab()

    longer(b, 480_000)
    announceStorage()
    longer(a, 500_000)
    announceStorage()

    expect(b.result.current.design.finishedLengthUm).toBe(500_000)
    expect(b.result.current.savedDesigns[0]!.finishedLengthUm).toBe(500_000)
    expect(b.result.current.canUndo).toBe(false)
  })

  it('keeps the undo history when a different design changes elsewhere', () => {
    const [, second] = seed(prep(), serving())
    const a = openTab()
    const b = openTab()

    longer(b, 480_000)
    act(() => a.result.current.renameDesign(second!.id, 'Cheese board'))
    announceStorage()

    expect(b.result.current.savedDesigns.map((design) => design.name)).toEqual([PREP, 'Cheese board'])
    expect(b.result.current.canUndo).toBe(true)
  })

  it('waits for a drag to end before showing a change made elsewhere', () => {
    seed(prep())
    const a = openTab()
    const b = openTab()

    act(() => b.result.current.holdSync())
    longer(a, 500_000)
    announceStorage()
    expect(b.result.current.design.finishedLengthUm).not.toBe(500_000)

    act(() => b.result.current.releaseSync())
    expect(b.result.current.design.finishedLengthUm).toBe(500_000)
  })

  it('shows designs saved elsewhere to a tab still on the starter picker', () => {
    const a = openTab()
    const b = openTab()

    act(() => a.result.current.createFromExample('serving-board'))
    announceStorage()

    expect(b.result.current.design.name).toBe(SERVING)
    expect(b.result.current.savedDesigns).toHaveLength(1)
  })

  it('keeps changes that could not be saved while taking in changes from elsewhere', () => {
    seed(prep(), serving())
    const a = openTab()
    const b = openTab()

    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    longer(b, 480_000)
    expect(b.result.current.saveError).toContain('Storage is full')
    full.mockRestore()

    act(() => a.result.current.duplicateDesign(a.result.current.savedDesigns[1]!.id))
    act(() => b.result.current.renameDesign(b.result.current.savedDesigns[1]!.id, 'Cheese board'))

    expect(names()).toEqual([PREP, 'Cheese board', `${SERVING} (copy)`])
    expect(library().designs[0]!.finishedLengthUm).toBe(480_000)
  })

  it('shows data saved elsewhere, without rewriting it, when a tab in recovery resets', () => {
    localStorage.setItem(STORAGE_KEY, '{not json')
    const b = openTab()
    const [first] = seed(serving())
    const stored = localStorage.getItem(STORAGE_KEY)

    act(() => b.result.current.resetStorage())

    expect(localStorage.getItem(STORAGE_KEY)).toBe(stored)
    expect(b.result.current.design.id).toBe(first!.id)
    expect(b.result.current.savedDesigns).toHaveLength(1)
    expect(b.result.current.recovery).toBeNull()
  })

  it('adds the temporary designs to data saved elsewhere when a tab in recovery resets', () => {
    localStorage.setItem(STORAGE_KEY, '{not json')
    const b = openTab()
    act(() => b.result.current.createFromExample('prep-board'))
    seed(serving())

    act(() => b.result.current.resetStorage())

    expect(names()).toEqual([SERVING, PREP])
    expect(b.result.current.design.name).toBe(PREP)
    expect(library().activeDesignId).toBe(b.result.current.design.id)
  })

  it('stops listening when it closes', () => {
    const removed = vi.spyOn(window, 'removeEventListener')
    openTab().unmount()
    expect(removed).toHaveBeenCalledWith('storage', expect.any(Function))
  })
})

describe('start unit and starter creation', () => {
  it('setting the start unit writes nothing to storage', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    const tab = openTab()

    expect(tab.result.current.startUnit).toBe('in')
    act(() => tab.result.current.setStartUnit('mm', 'Units set to millimetres.'))

    expect(tab.result.current.startUnit).toBe('mm')
    expect(tab.result.current.announcement).toBe('Units set to millimetres.')
    expect(tab.result.current.savedDesigns).toEqual([])
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(setItem).not.toHaveBeenCalled()
    expect(openTab().result.current.startUnit).toBe('in')
  })

  it('setting the start unit to the current unit announces nothing', () => {
    const tab = openTab()

    act(() => tab.result.current.setStartUnit('in', 'Units set to inches.'))
    expect(tab.result.current.announcement).toBe('')
  })

  it('an example created with a unit is saved in that unit with unchanged sizes', () => {
    const expected = EXAMPLE_BOARDS[0].create()
    const tab = openTab()

    act(() => tab.result.current.createFromExample('prep-board', 'mm'))

    expect(tab.result.current.design.unit).toBe('mm')
    expect(tab.result.current.design.finishedLengthUm).toBe(expected.finishedLengthUm)
    expect(tab.result.current.design.finishedThicknessUm).toBe(expected.finishedThicknessUm)
    expect(tab.result.current.design.strips.map((strip) => [strip.speciesId, strip.widthUm])).toEqual(
      expected.strips.map((strip) => [strip.speciesId, strip.widthUm]),
    )
    expect(library().designs[0]!.unit).toBe('mm')
    expect(library().designs[0]!.finishedLengthUm).toBe(expected.finishedLengthUm)
  })

  it('an example created without a unit keeps its native unit', () => {
    const tab = openTab()

    act(() => tab.result.current.createFromExample('butcher-block'))
    expect(tab.result.current.design.unit).toBe('mm')
    expect(library().designs[0]!.unit).toBe('mm')

    act(() => tab.result.current.createFromExample('serving-board'))
    expect(tab.result.current.design.unit).toBe('in')
    expect(library().designs[1]!.unit).toBe('in')
  })

  it('initialises startUnit from the active saved design', () => {
    const inch = prep()
    const metric = EXAMPLE_BOARDS[2].create()
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: 1, activeDesignId: metric.id, designs: [inch, metric] }))

    expect(openTab().result.current.startUnit).toBe('mm')
  })

  it('initialises startUnit to in on empty or unreadable storage', () => {
    expect(openTab().result.current.startUnit).toBe('in')

    localStorage.setItem(STORAGE_KEY, '{not json')
    expect(openTab().result.current.startUnit).toBe('in')
  })

  it('startTemporary sets the flag and writes nothing to storage', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    localStorage.setItem(STORAGE_KEY, '{not json')
    setItem.mockClear()

    const tab = openTab()
    expect(tab.result.current.temporary).toBe(false)

    act(() => tab.result.current.startTemporary())
    expect(tab.result.current.temporary).toBe(true)
    expect(localStorage.getItem(STORAGE_KEY)).toBe('{not json')
    expect(setItem).not.toHaveBeenCalled()
  })
})
