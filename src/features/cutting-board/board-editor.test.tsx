import { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } from '@tanstack/react-router'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EXAMPLE_BOARDS } from '@/domain/cutting-board/examples'
import type { CuttingBoardDesignV1 } from '@/domain/cutting-board/types'
import { STORAGE_KEY } from '@/domain/shared/storage'
import { BoardEditorPage } from './board-editor-page'
import { BoardStoreProvider } from './board-store'

// The page links to the recipe, so it needs a router around it.
const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() })
const wrapper = ({ children }: { children: ReactNode }) => <RouterContextProvider router={router}>{children}</RouterContextProvider>

function open() {
  const user = userEvent.setup()
  const view = render(
    <BoardStoreProvider>
      <BoardEditorPage />
    </BoardStoreProvider>,
    { wrapper },
  )
  return { user, ...view }
}

/** The design as saved on the device; fails if nothing was saved. */
function saved(): CuttingBoardDesignV1 {
  const library = JSON.parse(localStorage.getItem(STORAGE_KEY)!)
  return library.designs[0]
}
const widths = () => saved().strips.map((strip) => strip.widthUm)
const species = () => saved().strips.map((strip) => strip.speciesId)

const list = () => screen.getByRole('list', { name: 'Board strips' })
const stripButtons = () => within(list()).getAllByRole('button')
const stripText = (number: number) => stripButtons()[number - 1]!.textContent
const widthField = () => screen.getByRole('textbox', { name: 'Width' })
const button = (name: string) => screen.getByRole('button', { name })

async function type(user: ReturnType<typeof userEvent.setup>, field: HTMLElement, text: string) {
  await user.clear(field)
  await user.type(field, `${text}{Enter}`)
}

/** jsdom has no layout: the board is 125px for its 12 1/2" width, and strips are stacked 20px apart. */
function mockLayout() {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const index = this.tagName === 'LI' ? [...this.parentElement!.children].indexOf(this) : 0
    return { top: index * 20, height: this.tagName === 'OL' ? 125 : 20, width: 180 } as DOMRect
  })
}

// jsdom has no PointerEvent, so fired pointer events would lose their button and position.
class TestPointerEvent extends MouseEvent {
  pointerId: number
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init)
    this.pointerId = init.pointerId ?? 0
  }
}
window.PointerEvent ??= TestPointerEvent as unknown as typeof PointerEvent

const pointer = { pointerId: 1, button: 0 }
const resizeHandle = () => list().querySelector<HTMLElement>('.strip__resize')!
const grip = (number: number) => list().querySelectorAll<HTMLElement>('.strip__grip')[number - 1]!

// The starter board is 9 edge-grain strips, 18" long: 1 1/2" walnut first, then 1 1/4" maple.
const WALNUT_UM = 38_100

// An empty device opens on the starter picker, so the prep board is saved ahead of each test.
let seeded = ''
beforeEach(() => {
  localStorage.clear()
  const design = EXAMPLE_BOARDS[0].create()
  seeded = JSON.stringify({ schemaVersion: 1, activeDesignId: design.id, designs: [design] })
  localStorage.setItem(STORAGE_KEY, seeded)
})
afterEach(() => vi.restoreAllMocks())

describe('strip editing', () => {
  it('writes nothing until the first edit', () => {
    open()
    expect(screen.getByRole('heading', { level: 1, name: 'Walnut & Maple Prep Board' })).toBeInTheDocument()
    expect(stripButtons()).toHaveLength(9)
    expect(localStorage.getItem(STORAGE_KEY)).toBe(seeded)
  })

  it('adds, duplicates, mirrors and deletes strips, and keeps the edits across a remount', async () => {
    const { user, unmount } = open()

    await user.click(button('Add strip'))
    expect(stripButtons()).toHaveLength(10)
    expect(species().at(-1)).toBe('walnut')

    await user.click(stripButtons()[1]!)
    await user.click(button('Duplicate'))
    expect(species().slice(0, 4)).toEqual(['walnut', 'maple', 'maple', 'cherry'])

    const before = species()
    await user.click(button('Mirror'))
    expect(species()).toEqual(before.toReversed())
    // Selection follows the same strip: the copy, third from the start, is now third from the end.
    expect(stripButtons()[8]).toHaveAttribute('aria-pressed', 'true')

    await user.click(button('Delete'))
    expect(stripButtons()).toHaveLength(10)
    expect(document.activeElement).toBe(stripButtons()[8])
    expect(screen.getByText('Deleted strip 9. Undo restores it.')).toHaveAttribute('aria-live', 'polite')

    const kept = species()
    unmount()
    open()
    expect(stripButtons()).toHaveLength(10)
    expect(species()).toEqual(kept)
  })

  it('selects, reorders, resizes and deletes from the keyboard, keeping focus on the strip', async () => {
    const { user } = open()
    stripButtons()[0]!.focus()

    await user.keyboard('{ArrowDown}{ArrowDown}')
    expect(stripButtons()[2]).toHaveAttribute('aria-pressed', 'true')
    expect(document.activeElement).toBe(stripButtons()[2])
    expect(localStorage.getItem(STORAGE_KEY)).toBe(seeded)

    await user.keyboard('{Alt>}{ArrowUp}{/Alt}')
    expect(species().slice(0, 3)).toEqual(['walnut', 'cherry', 'maple'])
    expect(document.activeElement).toBe(stripButtons()[1])
    expect(screen.getByText('Moved strip 3 to position 2.')).toBeInTheDocument()

    await user.keyboard('{Alt>}{ArrowDown}{/Alt}')
    expect(species().slice(0, 3)).toEqual(['walnut', 'maple', 'cherry'])

    await user.keyboard('+')
    expect(widths()[2]).toBe(WALNUT_UM + 3_175)
    await user.keyboard('--')
    expect(widths()[2]).toBe(WALNUT_UM - 3_175)
    await user.keyboard(']')
    expect(widths()[2]).toBe(WALNUT_UM)

    await user.keyboard('{Delete}')
    expect(stripButtons()).toHaveLength(8)
    expect(document.activeElement).toBe(stripButtons()[2])
    await user.keyboard('{Backspace}')
    expect(stripButtons()).toHaveLength(7)

    await user.keyboard('{Control>}z{/Control}')
    expect(stripButtons()).toHaveLength(8)
    await user.keyboard('{Control>}{Shift>}z{/Shift}{/Control}')
    expect(stripButtons()).toHaveLength(7)
    await user.keyboard('{Control>}z{/Control}{Control>}y{/Control}')
    expect(stripButtons()).toHaveLength(7)
  })

  it('leaves typing keys and undo inside a text field alone', async () => {
    const { user } = open()
    await user.click(button('Duplicate'))
    await user.click(widthField())
    await user.keyboard('{Backspace}-{Control>}z{/Control}')
    expect(stripButtons()).toHaveLength(10)
    expect(button('Undo')).toBeEnabled()
  })

  it('changes species and moves strips from the inspector', async () => {
    const { user } = open()

    await user.selectOptions(screen.getByRole('combobox', { name: 'Species' }), 'wenge')
    expect(species()[0]).toBe('wenge')
    expect(button('Move up')).toBeDisabled()

    await user.click(button('Move down'))
    expect(species().slice(0, 2)).toEqual(['maple', 'wenge'])
    expect(document.activeElement).toBe(button('Move down'))

    // At the top the button is disabled, so focus goes to the strip.
    await user.click(button('Move up'))
    expect(species()[0]).toBe('wenge')
    expect(document.activeElement).toBe(stripButtons()[0])
  })

  it('offers an add button when the last strip is gone', async () => {
    const { user } = open()
    stripButtons()[0]!.focus()
    await user.keyboard('{Delete>9/}')

    expect(screen.getByText('No strips yet. Add a strip to start designing.')).toBeInTheDocument()
    expect(screen.getByText('Board cannot be built yet')).toBeInTheDocument()
    const add = screen.getAllByRole('button', { name: 'Add strip' })
    expect(document.activeElement).toBe(add[1])

    await user.click(add[1]!)
    expect(widths()).toEqual([31_750])
    expect(document.activeElement).toBe(stripButtons()[0])
  })
})

describe('announcements and hints', () => {
  const said = () => screen.getByRole('status').textContent

  it('changes the live region text when the same action repeats', async () => {
    const { user } = open()
    await user.click(button('Mirror'))
    expect(said()).toBe('Mirrored the strip order.')
    await user.click(button('Mirror'))
    expect(said()).toMatch(/^Mirrored the strip order\.\u200B$/)
    await user.click(button('Mirror'))
    expect(said()).toBe('Mirrored the strip order.')

    await user.click(button('Undo'))
    const first = said()
    await user.click(button('Undo'))
    expect(first).toMatch(/^Undid the last change\./)
    expect(said()).toMatch(/^Undid the last change\./)
    expect(said()).not.toBe(first)
  })

  it('says in the live region when an edit makes the board unbuildable or buildable again', async () => {
    const { user } = open()
    await type(user, widthField(), '2')
    expect(said()).toBe('Strip 1 width is now 2". Board cannot be built yet.')
    // The warning itself has no live role, so nothing is read out twice.
    const alert = screen.getByText('Board cannot be built yet').closest('.alert')!
    expect(alert).not.toHaveAttribute('role')
    expect(alert).not.toHaveAttribute('aria-live')

    await user.click(button('+ 1/8"'))
    expect(said()).toBe('Strip 1 width is now 2\u00A01/8".')
    await user.click(button('Face grain'))
    expect(said()).toBe('Grain set to face grain. Board is buildable again.')
    await user.click(button('Undo'))
    expect(said()).toBe('Undid the last change. Board cannot be built yet.')
  })

  it('describes the board keys on the strip list', () => {
    open()
    expect(list()).toHaveAccessibleDescription(/Up and Down arrows to select.*Alt with arrows to reorder.*plus or minus to resize.*Delete to remove/)
  })

  it('goes back to the stored size on Escape', async () => {
    const { user } = open()
    await type(user, widthField(), 'wide')
    expect(widthField()).toHaveAttribute('aria-invalid', 'true')
    await user.type(widthField(), '{Escape}')
    expect(widthField()).toHaveValue('1 1/2"')
    expect(widthField()).not.toHaveAttribute('aria-invalid')

    await user.clear(widthField())
    await user.type(widthField(), '3{Escape}')
    await user.tab()
    expect(widthField()).toHaveValue('1 1/2"')
    expect(localStorage.getItem(STORAGE_KEY)).toBe(seeded)
  })

  it('explains an empty Lumber stock panel', async () => {
    const { user } = open()
    stripButtons()[0]!.focus()
    await user.keyboard('{Delete>9/}')
    await user.click(screen.getByText('Lumber stock'))
    expect(screen.getByText('Add a strip to configure lumber stock.')).toBeInTheDocument()
  })
})

describe('toolbar', () => {
  const title = () => screen.getByRole('heading', { level: 1 }).parentElement!

  it('keeps the buildability badge beside the heading on the board view', () => {
    open()
    expect(title()).toHaveClass('editor__title')
    expect(within(title()).getByText('Buildable')).toHaveClass('badge')
  })

  it('shows the welcome view without a toolbar after a reset, and focuses its heading', async () => {
    localStorage.setItem(STORAGE_KEY, 'not json')
    const { user } = open()
    await user.click(button('Reset saved data'))
    await user.click(button('Confirm'))
    const heading = screen.getByRole('heading', { level: 1, name: 'Design a cutting board and print the shop plan' })
    expect(heading).toHaveFocus()
    expect(document.querySelector('.editor__toolbar')).not.toBeInTheDocument()
  })
})

describe('typed sizes and units', () => {
  it('keeps the exact stored size through rounding, blur and unit toggles', async () => {
    const { user } = open()

    await type(user, widthField(), '1 3/8')
    expect(widths()[0]).toBe(34_925)
    expect(stripText(1)).toContain('1\u00A03/8"')

    await type(user, widthField(), '1.1')
    expect(widths()[0]).toBe(27_940)
    expect(stripText(1)).toContain('≈1\u00A01/8"')
    expect(widthField()).toHaveValue('1 1/8"')

    // Focus, then leave or press Enter: the rounded text must not be saved back.
    await user.click(widthField())
    await user.keyboard('{Enter}')
    await user.tab()
    expect(widths()[0]).toBe(27_940)

    await user.click(button('mm'))
    expect(widths()[0]).toBe(27_940)
    expect(stripText(1)).toContain('27.9 mm')

    await type(user, widthField(), '20.3')
    expect(widths()[0]).toBe(20_300)
    expect(stripText(1)).toContain('20.3 mm')

    await user.click(button('in'))
    expect(widths()[0]).toBe(20_300)
    expect(stripText(1)).toContain('≈13/16"')

    // One undo step per real change: the untouched blur added none.
    await user.click(button('Undo'))
    expect(saved().unit).toBe('mm')
    await user.click(button('Undo'))
    expect(widths()[0]).toBe(27_940)
    await user.click(button('Undo'))
    expect(saved().unit).toBe('in')
    await user.click(button('Undo'))
    expect(widths()[0]).toBe(34_925)
  })

  it('keeps invalid text with an error and leaves the board alone', async () => {
    const { user } = open()
    await type(user, widthField(), 'wide')

    expect(widthField()).toHaveValue('wide')
    expect(widthField()).toHaveAttribute('aria-invalid', 'true')
    expect(widthField()).toHaveAccessibleDescription('Enter a number or a fraction, like 1.5 or 1 3/8.')
    expect(localStorage.getItem(STORAGE_KEY)).toBe(seeded)

    await user.click(button('+ 1/8"'))
    expect(widthField()).not.toHaveAttribute('aria-invalid')
    expect(widthField()).toHaveValue('1 5/8"')
  })

  it('edits board sizes, allowances including zero, stock and price', async () => {
    const { user } = open()

    await type(user, screen.getByRole('textbox', { name: 'Finished length' }), '20')
    expect(saved().finishedLengthUm).toBe(508_000)

    await user.click(screen.getByText('Allowances'))
    await type(user, screen.getByRole('textbox', { name: 'Saw kerf' }), '0')
    expect(saved().allowances.kerfUm).toBe(0)

    await user.click(screen.getByText('Lumber stock'))
    const price = screen.getAllByRole('textbox', { name: 'Price per board (optional)' })[0]!
    await type(user, price, '24.50')
    expect(saved().stockBySpecies.walnut.priceCents).toBe(2450)
    await user.clear(price)
    await user.tab()
    expect(saved().stockBySpecies.walnut.priceCents).toBeNull()
  })

  it('explains a stock thickness failure as grain and stock change', async () => {
    const { user } = open()
    expect(screen.queryByText('Board cannot be built yet')).not.toBeInTheDocument()

    await type(user, widthField(), '2')
    expect(screen.getByText('Board cannot be built yet')).toBeInTheDocument()
    expect(screen.getAllByText(/Strip 1 \(Black Walnut, 2" wide\) needs/)).not.toHaveLength(0)
    expect(stripText(1)).toContain('Cannot be built')

    // Face grain only needs the board thickness, and 1 5/8" fits 1 3/4" stock.
    await user.click(button('Face grain'))
    expect(saved().grain).toBe('face')
    expect(screen.queryByText('Board cannot be built yet')).not.toBeInTheDocument()

    await user.click(screen.getByText('Lumber stock'))
    await type(user, screen.getAllByRole('textbox', { name: 'Stock thickness' })[0]!, '1')
    expect(screen.getByText('Board cannot be built yet')).toBeInTheDocument()
    expect(screen.getAllByRole('textbox', { name: 'Stock thickness' })[0]).toHaveAttribute('aria-invalid', 'true')

    // Still editable while unbuildable.
    await user.click(button('Add strip'))
    expect(stripButtons()).toHaveLength(10)
  })
})

describe('pointer drags', () => {
  beforeEach(mockLayout)

  /** 125px stands for 12 1/2", so 1px is 0.1" and 3px snaps to 1/4". */
  const dragTo = (clientY: number) => {
    fireEvent.pointerDown(resizeHandle(), { ...pointer, clientY: 100 })
    fireEvent.pointerMove(resizeHandle(), { ...pointer, clientY })
  }

  it('resizes live and commits one undo step', async () => {
    const { user } = open()
    fireEvent.pointerDown(resizeHandle(), { ...pointer, clientY: 100 })
    for (const clientY of [101, 102, 103]) fireEvent.pointerMove(resizeHandle(), { ...pointer, clientY })
    expect(stripText(1)).toContain('1\u00A03/4"')
    expect(localStorage.getItem(STORAGE_KEY)).toBe(seeded)

    fireEvent.pointerUp(resizeHandle(), { ...pointer, clientY: 103 })
    expect(widths()[0]).toBe(44_450)
    // Too wide for 1 3/4" edge-grain stock once jointed.
    expect(screen.getByRole('status').textContent).toBe('Strip 1 width is now 1\u00A03/4". Board cannot be built yet.')

    await user.keyboard('{Control>}z{/Control}')
    expect(widths()[0]).toBe(WALNUT_UM)
    expect(button('Undo')).toBeDisabled()
  })

  it.each([
    ['in', 3_048_000],
    ['mm', 3_000_000],
  ])('stops a resize at the widest step in %s', async (unit, maxUm) => {
    const { user } = open()
    await user.click(button(unit))
    dragTo(5_000)
    fireEvent.pointerUp(resizeHandle(), { ...pointer, clientY: 5_000 })
    expect(widths()[0]).toBe(maxUm)
  })

  it('creates no undo step for a click or a return to the start', async () => {
    const { user } = open()
    await type(user, widthField(), '1.1')

    fireEvent.pointerDown(resizeHandle(), { ...pointer, clientY: 100 })
    fireEvent.pointerUp(resizeHandle(), { ...pointer, clientY: 100 })
    dragTo(120)
    fireEvent.pointerMove(resizeHandle(), { ...pointer, clientY: 100 })
    fireEvent.pointerUp(resizeHandle(), { ...pointer, clientY: 100 })

    expect(widths()[0]).toBe(27_940)
    await user.click(button('Undo'))
    expect(widths()[0]).toBe(WALNUT_UM)
    expect(button('Undo')).toBeDisabled()
  })

  it.each([
    ['Escape', () => fireEvent.keyDown(window, { key: 'Escape' })],
    ['pointercancel', () => fireEvent.pointerCancel(resizeHandle(), pointer)],
  ])('restores the width on %s', (_name, cancel) => {
    open()
    dragTo(110)
    expect(stripText(1)).toContain('2\u00A01/2"')

    act(() => void cancel())
    expect(stripText(1)).toContain('1\u00A01/2"')
    fireEvent.pointerUp(resizeHandle(), { ...pointer, clientY: 110 })
    expect(button('Undo')).toBeDisabled()
    expect(localStorage.getItem(STORAGE_KEY)).toBe(seeded)
  })

  it('drops a preview when the editor unmounts mid-drag', () => {
    const page = (show: boolean) => <BoardStoreProvider>{show ? <BoardEditorPage /> : null}</BoardStoreProvider>
    const view = render(page(true), { wrapper })
    dragTo(110)

    view.rerender(page(false))
    view.rerender(page(true))
    expect(stripText(1)).toContain('1\u00A01/2"')
    expect(button('Undo')).toBeDisabled()
  })

  it('reorders by the grip as one undo step, and Escape cancels it', async () => {
    const { user } = open()
    const start = ['walnut', 'maple', 'cherry']

    fireEvent.pointerDown(grip(1), { ...pointer, clientY: 10 })
    fireEvent.pointerMove(grip(1), { ...pointer, clientY: 55 })
    expect(list().children[3]).toHaveClass('strip--drop-before')
    fireEvent.keyDown(window, { key: 'Escape' })
    fireEvent.pointerUp(grip(1), { ...pointer, clientY: 55 })
    expect(button('Undo')).toBeDisabled()

    fireEvent.pointerDown(grip(1), { ...pointer, clientY: 10 })
    fireEvent.pointerUp(grip(1), { ...pointer, clientY: 10 })
    expect(button('Undo')).toBeDisabled()

    fireEvent.pointerDown(grip(1), { ...pointer, clientY: 10 })
    fireEvent.pointerMove(grip(1), { ...pointer, clientY: 55 })
    fireEvent.pointerUp(grip(1), { ...pointer, clientY: 55 })
    expect(species().slice(0, 3)).toEqual(['maple', 'cherry', 'walnut'])
    expect(document.activeElement).toBe(stripButtons()[2])

    await user.click(button('Undo'))
    expect(species().slice(0, 3)).toEqual(start)
    expect(button('Undo')).toBeDisabled()
  })
})

describe('saving', () => {
  it('shows the save error and keeps the edit on screen', async () => {
    const { user } = open()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    await user.click(button('Add strip'))

    expect(screen.getByRole('alert')).toHaveTextContent('Storage is full')
    expect(stripButtons()).toHaveLength(10)
  })

  it('leaves unreadable saved data untouched', async () => {
    localStorage.setItem(STORAGE_KEY, '{not json')
    const { user } = open()
    await user.click(button('Start temporary session'))
    await user.click(button('Add strip'))

    expect(localStorage.getItem(STORAGE_KEY)).toBe('{not json')
    expect(screen.getByText('Temporary session: changes are not saved')).toBeInTheDocument()
  })
})

describe('changes from another tab', () => {
  /** What another tab does: writes the library, which the browser reports to this one. */
  function writeElsewhere(designs: CuttingBoardDesignV1[]) {
    const text = JSON.stringify({ schemaVersion: 1, activeDesignId: designs[0]?.id ?? null, designs })
    localStorage.setItem(STORAGE_KEY, text)
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY })))
  }

  it('waits for a reorder drag to end', () => {
    mockLayout()
    open()
    const design = saved()

    fireEvent.pointerDown(grip(1), { ...pointer, clientY: 10 })
    writeElsewhere([{ ...design, strips: design.strips.slice(0, 2), updatedAt: '2030-01-01T00:00:00.000Z' }])
    expect(stripButtons()).toHaveLength(9)

    fireEvent.pointerUp(grip(1), { ...pointer, clientY: 10 })
    expect(stripButtons()).toHaveLength(2)
  })

  it('keeps a design deleted elsewhere on screen instead of the starter picker', () => {
    open()
    writeElsewhere([])
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Walnut & Maple Prep Board')
    expect(stripButtons()).toHaveLength(9)
  })
})
