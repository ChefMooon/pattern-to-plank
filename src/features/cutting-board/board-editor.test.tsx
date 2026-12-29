import { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider, RouterProvider } from '@tanstack/react-router'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ThemeProvider } from '@/components/theme-provider'
import { EXAMPLE_BOARDS } from '@/domain/cutting-board/examples'
import type { CuttingBoardDesignV1 } from '@/domain/cutting-board/types'
import { STORAGE_KEY } from '@/domain/shared/storage'
import { routeTree } from '@/routeTree.gen'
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

// jsdom has no popover top layer; browser tests cover native visibility and layout.
beforeAll(() => {
  HTMLElement.prototype.showPopover = vi.fn()
  HTMLElement.prototype.hidePopover = vi.fn()
})
afterAll(() => {
  Reflect.deleteProperty(HTMLElement.prototype, 'showPopover')
  Reflect.deleteProperty(HTMLElement.prototype, 'hidePopover')
})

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

  it('adds, duplicates, reverses and deletes strips, and keeps the edits across a remount', async () => {
    const { user, unmount } = open()

    await user.click(button('Add strip'))
    expect(stripButtons()).toHaveLength(10)
    expect(species().slice(0, 2)).toEqual(['walnut', 'walnut'])

    await user.click(stripButtons()[1]!)
    await user.click(button('Duplicate'))
    expect(species().slice(0, 4)).toEqual(['walnut', 'walnut', 'walnut', 'maple'])

    const before = species()
    await user.click(button('Symmetry'))
    await user.click(screen.getByRole('menuitem', { name: 'Reverse order' }))
    expect(species()).toEqual(before.toReversed())
    // Selection follows the same strip: the copy, third from the start, is now third from the end.
    expect(stripButtons()[8]).toHaveAttribute('aria-pressed', 'true')
    expect(button('Symmetry')).toHaveFocus()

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

  it('inserts a copy of the selected strip after the second strip', async () => {
    const { user } = open()
    await user.click(stripButtons()[1]!)
    await user.click(button('Add strip'))
    expect(stripButtons()).toHaveLength(10)
    expect(species().slice(0, 4)).toEqual(['walnut', 'maple', 'maple', 'cherry'])
    expect(stripButtons()[2]).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('status').textContent).toBe('Added a Hard Maple strip at position 3.')
  })

  it('applies each symmetry action in one undo, keeping original ids, selection, and trigger focus', async () => {
    const { user } = open()
    const startIds = saved().strips.map((strip) => strip.id)
    const startSpecies = species()
    await user.click(stripButtons()[1]!)
    const selectedId = startIds[1]!

    // Mirror around center strip: 9 -> 17 strips
    await user.click(button('Symmetry'))
    await user.click(screen.getByRole('menuitem', { name: 'Mirror around center strip' }))
    expect(stripButtons()).toHaveLength(17)
    expect(saved().strips.slice(0, 9).map((strip) => strip.id)).toEqual(startIds)
    expect(new Set(saved().strips.map((strip) => strip.id)).size).toBe(17)
    expect(saved().strips[1]?.id).toBe(selectedId)
    expect(stripButtons()[1]).toHaveAttribute('aria-pressed', 'true')
    expect(button('Symmetry')).toHaveFocus()
    expect(screen.getByRole('status').textContent).toBe('Mirrored around the center strip. The board now has 17 strips.')

    await user.click(button('Undo'))
    expect(stripButtons()).toHaveLength(9)
    expect(button('Undo')).toBeDisabled()

    // Mirror & double: 9 -> 18 strips
    await user.click(button('Symmetry'))
    await user.click(screen.getByRole('menuitem', { name: 'Mirror & double' }))
    expect(stripButtons()).toHaveLength(18)
    expect(saved().strips.slice(0, 9).map((strip) => strip.id)).toEqual(startIds)
    expect(new Set(saved().strips.map((strip) => strip.id)).size).toBe(18)
    expect(species()).toEqual([...startSpecies, ...startSpecies.toReversed()])
    expect(stripButtons()[1]).toHaveAttribute('aria-pressed', 'true')
    expect(button('Symmetry')).toHaveFocus()
    expect(screen.getByRole('status').textContent).toBe('Mirrored and doubled the board. The board now has 18 strips.')

    await user.click(button('Undo'))
    expect(stripButtons()).toHaveLength(9)
    expect(button('Undo')).toBeDisabled()

    // Reverse order on a non-palindrome
    await user.click(button('Add strip'))
    const nonPalindrome = species()
    await user.click(button('Symmetry'))
    await user.click(screen.getByRole('menuitem', { name: 'Reverse order' }))
    expect(species()).toEqual(nonPalindrome.toReversed())
    expect(button('Symmetry')).toHaveFocus()
    expect(screen.getByRole('status').textContent).toBe('Reversed the strip order.')
    await user.click(button('Undo'))
    expect(species()).toEqual(nonPalindrome)
  })

  it('enforces symmetry disabled rules and explains why items are disabled', async () => {
    const design = EXAMPLE_BOARDS[0].create()

    // 0 strips: trigger disabled
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: 1, activeDesignId: design.id, designs: [{ ...design, strips: [] }] }))
    const emptyView = open()
    expect(button('Symmetry')).toBeDisabled()
    emptyView.unmount()

    // 1 strip: center and reverse disabled, double enabled
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: 1, activeDesignId: design.id, designs: [{ ...design, strips: [design.strips[0]!] }] }))
    const oneView = open()
    await oneView.user.click(button('Symmetry'))
    expect(screen.getByRole('menuitem', { name: 'Mirror around center strip (needs 2+ strips)' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('menuitem', { name: 'Mirror & double' })).not.toHaveAttribute('aria-disabled')
    expect(screen.getByRole('menuitem', { name: 'Reverse order (needs 2+ strips)' })).toHaveAttribute('aria-disabled', 'true')
    oneView.unmount()

    // Palindrome with 2+ strips: reverse disabled
    localStorage.setItem(STORAGE_KEY, seeded)
    const palView = open()
    await palView.user.click(button('Symmetry'))
    expect(screen.getByRole('menuitem', { name: 'Reverse order (already symmetric)' })).toHaveAttribute('aria-disabled', 'true')
    palView.unmount()

    // Too many strips (> 100)
    const fiftyOne = Array.from({ length: 51 }, (_, i) => ({ id: `s-${i}`, speciesId: 'maple' as const, widthUm: 25_400 }))
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: 1, activeDesignId: design.id, designs: [{ ...design, strips: fiftyOne }] }))
    const manyView = open()
    await manyView.user.click(button('Symmetry'))
    expect(screen.getByRole('menuitem', { name: 'Mirror around center strip (too many strips)' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('menuitem', { name: 'Mirror & double (too many strips)' })).toHaveAttribute('aria-disabled', 'true')
    manyView.unmount()

    // Board too wide (> 120" in inches)
    const tooWide = [
      { id: 'w-1', speciesId: 'walnut' as const, widthUm: 1_549_400 },
      { id: 'w-2', speciesId: 'maple' as const, widthUm: 1_549_400 },
    ]
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: 1, activeDesignId: design.id, designs: [{ ...design, unit: 'in', strips: tooWide }] }))
    const wideView = open()
    await wideView.user.click(button('Symmetry'))
    expect(screen.getByRole('menuitem', { name: 'Mirror around center strip (board too wide)' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('menuitem', { name: 'Mirror & double (board too wide)' })).toHaveAttribute('aria-disabled', 'true')
    wideView.unmount()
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

  it('selects and moves the first or last strip with Home and End, keeping focus and using one undo each', async () => {
    const { user } = open()
    stripButtons()[2]!.focus()

    await user.keyboard('{End}')
    expect(stripButtons()[8]).toHaveAttribute('aria-pressed', 'true')
    expect(document.activeElement).toBe(stripButtons()[8])
    expect(button('Undo')).toBeDisabled()

    await user.keyboard('{Home}')
    expect(stripButtons()[0]).toHaveAttribute('aria-pressed', 'true')
    expect(document.activeElement).toBe(stripButtons()[0])
    expect(button('Undo')).toBeDisabled()

    await user.keyboard('{ArrowDown}')
    const start = species()
    await user.keyboard('{Alt>}{End}{/Alt}')
    expect(species()).toEqual([...start.slice(0, 1), ...start.slice(2), start[1]])
    expect(document.activeElement).toBe(stripButtons()[8])
    await user.keyboard('{Control>}z{/Control}')
    expect(species()).toEqual(start)
    expect(button('Undo')).toBeDisabled()

    await user.keyboard('{Alt>}{Home}{/Alt}')
    expect(species()).toEqual([start[1], ...start.slice(0, 1), ...start.slice(2)])
    expect(document.activeElement).toBe(stripButtons()[0])
    await user.keyboard('{Control>}z{/Control}')
    expect(species()).toEqual(start)
    expect(button('Undo')).toBeDisabled()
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
    await user.click(button('Edge grain'))
    expect(said()).toBe('Grain set to edge grain.')
    await user.click(button('Edge grain'))
    expect(said()).toMatch(/^Grain set to edge grain\.\u200B$/)
    await user.click(button('Edge grain'))
    expect(said()).toBe('Grain set to edge grain.')

    await user.click(button('Face grain'))
    await user.click(button('Edge grain'))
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
    expect(said()).toBe(
      'Strip 1 width is now 2". Board cannot be built yet. Strip 1 (Black Walnut, 2" wide) needs 2\u00A01/16" thick stock, but Black Walnut stock is 1\u00A03/4" thick. Narrow the strip or increase Black Walnut stock thickness.',
    )
    // The warning itself has no live role, so nothing is read out twice.
    const alert = screen.getByText('Board cannot be built yet').closest('.alert')!
    expect(alert).not.toHaveAttribute('role')
    expect(alert).not.toHaveAttribute('aria-live')

    await user.click(button('+ 1/8"'))
    expect(said()).toBe('Strip 1 width is now 2\u00A01/8".')

    await user.click(stripButtons()[1]!)
    await type(user, widthField(), '2')
    expect(said()).toBe(
      'Strip 2 width is now 2". New problem: Strip 2 (Hard Maple, 2" wide) needs 2\u00A01/16" thick stock, but Hard Maple stock is 1\u00A03/4" thick. Narrow the strip or increase Hard Maple stock thickness.',
    )

    await user.click(button('Face grain'))
    expect(said()).toBe('Grain set to face grain. Board is buildable again.')
    await user.click(button('Undo'))
    expect(said()).toBe(
      'Undid the last change. Board cannot be built yet. Strip 1 (Black Walnut, 2\u00A01/8" wide) needs 2\u00A03/16" thick stock, but Black Walnut stock is 1\u00A03/4" thick. Narrow the strip or increase Black Walnut stock thickness. 1 more problem.',
    )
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

  it('redirects to / without a toolbar after a reset', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
    localStorage.setItem(STORAGE_KEY, 'not json')
    const user = userEvent.setup()
    const appRouter = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ['/design'] }),
    })
    render(
      <ThemeProvider>
        <RouterProvider router={appRouter} />
      </ThemeProvider>,
    )
    await user.click(await screen.findByRole('button', { name: 'Reset saved data' }))
    await user.click(button('Confirm'))
    await waitFor(() => expect(appRouter.state.location.pathname).toBe('/'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Design a cutting board and print the shop plan' })).toBeInTheDocument()
    expect(document.querySelector('.editor__toolbar')).not.toBeInTheDocument()
    vi.unstubAllGlobals()
  })

  it('renames via Enter, undoes, rejects blank Enter, and reverts on Escape', async () => {
    const { user } = open()

    // Enter commits in one undo and returns focus to Rename board
    await user.click(button('Rename board'))
    const input = screen.getByRole('textbox', { name: 'Board name' })
    expect(input).toHaveFocus()
    expect(input).toHaveValue('Walnut & Maple Prep Board')
    await user.clear(input)
    await user.type(input, 'Sunday Board{Enter}')
    expect(screen.getByRole('heading', { level: 1, name: 'Sunday Board' })).toBeInTheDocument()
    expect(saved().name).toBe('Sunday Board')
    expect(button('Rename board')).toHaveFocus()

    // Undo restores the original name
    await user.click(button('Undo'))
    expect(screen.getByRole('heading', { level: 1, name: 'Walnut & Maple Prep Board' })).toBeInTheDocument()
    expect(button('Undo')).toBeDisabled()

    // Blank on Enter shows error and stays editing
    await user.click(button('Rename board'))
    const blankInput = screen.getByRole('textbox', { name: 'Board name' })
    await user.clear(blankInput)
    await user.type(blankInput, '   {Enter}')
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a name for this design.')
    expect(blankInput).toHaveAttribute('aria-invalid', 'true')

    // Escape reverts, adds no undo, returns focus to Rename board
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('textbox', { name: 'Board name' })).not.toBeInTheDocument()
    expect(button('Rename board')).toHaveFocus()
    expect(button('Undo')).toBeDisabled()
  })

  it('reverts blank blur, skips unchanged names, and commits on blur without stealing focus', async () => {
    const { user } = open()

    // Blank on blur reverts and closes without returning focus
    await user.click(button('Rename board'))
    const blurBlank = screen.getByRole('textbox', { name: 'Board name' })
    await user.clear(blurBlank)
    await user.click(button('Add strip'))
    expect(screen.getByRole('heading', { level: 1, name: 'Walnut & Maple Prep Board' })).toBeInTheDocument()
    expect(button('Rename board')).not.toHaveFocus()

    // Unchanged text closes with no undo step
    await user.click(button('Undo'))
    await user.click(button('Rename board'))
    await user.keyboard('{Enter}')
    expect(button('Rename board')).toHaveFocus()
    expect(button('Undo')).toBeDisabled()

    // Blur commits and does not steal focus back to Rename board
    await user.click(button('Rename board'))
    const blurInput = screen.getByRole('textbox', { name: 'Board name' })
    await user.clear(blurInput)
    await user.type(blurInput, 'Blurred Name')
    await user.tab()
    expect(screen.getByRole('heading', { level: 1, name: 'Blurred Name' })).toBeInTheDocument()
    expect(saved().name).toBe('Blurred Name')
    expect(button('Rename board')).not.toHaveFocus()
  })

  it('drops an in-progress rename draft when another tab updates the design, even if renamed back', async () => {
    const { user } = open()

    await user.click(button('Rename board'))
    const staleInput = screen.getByRole('textbox', { name: 'Board name' })
    await user.clear(staleInput)
    await user.type(staleInput, 'Local Draft')
    const otherDesign = { ...saved(), name: 'Other Tab Name', updatedAt: '2030-01-01T00:00:00.000Z' }
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: 1, activeDesignId: otherDesign.id, designs: [otherDesign] }))
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY })))
    expect(screen.queryByRole('textbox', { name: 'Board name' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Other Tab Name' })).toBeInTheDocument()

    const revertedDesign = { ...saved(), name: 'Walnut & Maple Prep Board', updatedAt: '2030-01-01T00:00:01.000Z' }
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: 1, activeDesignId: revertedDesign.id, designs: [revertedDesign] }))
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY })))
    expect(screen.queryByRole('textbox', { name: 'Board name' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Walnut & Maple Prep Board' })).toBeInTheDocument()
  })

  it('keeps the renamed value on screen and reports an error when saving fails', async () => {
    const { user } = open()

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    await user.click(button('Rename board'))
    const failInput = screen.getByRole('textbox', { name: 'Board name' })
    await user.clear(failInput)
    await user.type(failInput, 'Unsaved Name{Enter}')
    expect(screen.getByRole('alert')).toHaveTextContent('Storage is full')
    expect(screen.getByRole('heading', { level: 1, name: 'Unsaved Name' })).toBeInTheDocument()
  })

  it('renames in memory during a temporary session without writing to storage', async () => {
    localStorage.setItem(STORAGE_KEY, '{not json')
    const { user } = open()
    await user.click(button('Start temporary session'))
    await user.click(button('Rename board'))
    const input = screen.getByRole('textbox', { name: 'Board name' })
    await user.clear(input)
    await user.type(input, 'Temp Name{Enter}')
    expect(screen.getByRole('heading', { level: 1, name: 'Temp Name' })).toBeInTheDocument()
    expect(localStorage.getItem(STORAGE_KEY)).toBe('{not json')
  })

  it('places Rename board in Row B when phone toolbar media matches', () => {
    const original = window.matchMedia
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === '(pointer: coarse) and (max-width: 40rem)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
    try {
      open()
      const actionsRow = document.querySelector('.editor__toolbar-row--actions')!
      expect(within(actionsRow as HTMLElement).getByRole('button', { name: 'Rename board' })).toBeInTheDocument()
      expect(within(document.querySelector('.editor__title') as HTMLElement).queryByRole('button', { name: 'Rename board' })).not.toBeInTheDocument()
    } finally {
      window.matchMedia = original
    }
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
    expect(widthField()).toHaveAccessibleDescription(/Enter a number or a fraction, like 1\.5 or 1 3\/8\./)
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
    expect(screen.getByRole('status').textContent).toBe(
      'Strip 1 width is now 1\u00A03/4". Board cannot be built yet. Strip 1 (Black Walnut, 1\u00A03/4" wide) needs 1\u00A013/16" thick stock, but Black Walnut stock is 1\u00A03/4" thick. Narrow the strip or increase Black Walnut stock thickness.',
    )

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

  it('uses thin-strip mode for a 1/8" strip, drags by true board scale, cancels on Escape, and flips on release', async () => {
    const { user } = open()
    await type(user, widthField(), '1/8')
    const drawing = document.querySelector('.drawing')!
    expect(drawing).toHaveClass('drawing--thin')
    expect(list().children[0]).toHaveAttribute('title', '#1 Black Walnut 1/8"')

    // 180px stands for 18" long, so 1px is 0.1" and 10px adds 1" (1/8" -> 1 1/8").
    dragTo(110)
    expect(stripText(1)).toContain('1\u00A01/8"')
    // Mode stays thin until release.
    expect(drawing).toHaveClass('drawing--thin')

    act(() => void fireEvent.keyDown(window, { key: 'Escape' }))
    expect(stripText(1)).toContain('1/8"')
    expect(drawing).toHaveClass('drawing--thin')

    dragTo(110)
    fireEvent.pointerUp(resizeHandle(), { ...pointer, clientY: 110 })
    expect(widths()[0]).toBe(28_575)
    expect(drawing).not.toHaveClass('drawing--thin')

    await user.click(button('Undo'))
    expect(widths()[0]).toBe(3_175)
    expect(drawing).toHaveClass('drawing--thin')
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

describe('summary, safety notices, cost and stock action', () => {
  function seedDesign(mutate: (design: CuttingBoardDesignV1) => CuttingBoardDesignV1) {
    const design = mutate(EXAMPLE_BOARDS[0].create())
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: 1, activeDesignId: design.id, designs: [design] }))
    return design
  }

  it('keeps the summary card on unbuildable and empty boards, hiding unavailable figures and miniature', () => {
    // Unbuildable: walnut stock too thin
    seedDesign((d) => ({
      ...d,
      stockBySpecies: {
        ...d.stockBySpecies,
        walnut: { ...d.stockBySpecies.walnut!, thicknessUm: 25_400 },
      },
    }))
    const unbuildable = open()
    const unbuildableSummary = unbuildable.container.querySelector('.editor__summary')!
    expect(unbuildableSummary).toBeInTheDocument()
    expect(within(unbuildableSummary as HTMLElement).getByText('Has build errors')).toBeInTheDocument()
    expect(unbuildableSummary.textContent).not.toContain('Not buildable')
    expect(unbuildableSummary.textContent).toContain('9 strips')
    expect(unbuildableSummary.textContent).not.toMatch(/\d+ boards?\b/)
    expect(unbuildableSummary.textContent).not.toContain('$')
    expect(unbuildableSummary.querySelector('.board-miniature')).toBeInTheDocument()
    unbuildable.unmount()

    // Empty board: no miniature, no board count, no cost
    seedDesign((d) => ({ ...d, strips: [] }))
    const empty = open()
    const emptySummary = empty.container.querySelector('.editor__summary')!
    expect(emptySummary).toBeInTheDocument()
    expect(within(emptySummary as HTMLElement).getByText('Has build errors')).toBeInTheDocument()
    expect(emptySummary.textContent).toContain('0 strips')
    expect(emptySummary.textContent).not.toMatch(/\d+ boards?\b/)
    expect(emptySummary.textContent).not.toContain('$')
    expect(emptySummary.querySelector('.board-miniature')).not.toBeInTheDocument()
  })

  it('shows no cost when unpriced, partial cost with + and title, and full cost when all species are priced', () => {
    // Unpriced (default prep board)
    const unpriced = open()
    const unpricedSummary = unpriced.container.querySelector('.editor__summary')!
    expect(unpricedSummary.textContent).not.toContain('$')
    expect(unpricedSummary.querySelector('.editor__cost')).not.toBeInTheDocument()
    unpriced.unmount()

    // Partial: only walnut priced at $24.50
    seedDesign((d) => ({
      ...d,
      stockBySpecies: {
        ...d.stockBySpecies,
        walnut: { ...d.stockBySpecies.walnut!, priceCents: 2450 },
        maple: { ...d.stockBySpecies.maple!, priceCents: null },
        cherry: { ...d.stockBySpecies.cherry!, priceCents: null },
      },
    }))
    const partial = open()
    const partialCost = partial.container.querySelector<HTMLElement>('.editor__cost')!
    expect(partialCost).toBeInTheDocument()
    expect(partialCost).toHaveAttribute('title', 'Excludes unpriced species')
    expect(partialCost.textContent).toContain('Estimated cost for priced species only')
    expect(partialCost.textContent).toMatch(/\$\d+\.\d{2}\+$/)
    partial.unmount()

    // Full: all used species priced
    seedDesign((d) => ({
      ...d,
      stockBySpecies: {
        ...d.stockBySpecies,
        walnut: { ...d.stockBySpecies.walnut!, priceCents: 2000 },
        maple: { ...d.stockBySpecies.maple!, priceCents: 1500 },
        cherry: { ...d.stockBySpecies.cherry!, priceCents: 1800 },
      },
    }))
    const full = open()
    const fullCost = full.container.querySelector<HTMLElement>('.editor__cost')!
    expect(fullCost).toBeInTheDocument()
    expect(fullCost).not.toHaveAttribute('title')
    expect(fullCost.textContent).toContain('Estimated cost')
    expect(fullCost.textContent).not.toContain('for priced species only')
    expect(fullCost.textContent).not.toContain('+')
    expect(fullCost.textContent).toMatch(/\$\d+\.\d{2}$/)
  })

  it('shows exact safety disclosure labels, stays silent for unpriced stock, and shows alongside errors', () => {
    // Unpriced stock only -> no safety disclosure
    const clean = open()
    expect(clean.container.querySelector('.editor__safety')).not.toBeInTheDocument()
    clean.unmount()

    // Short pieces only (finishedLengthUm 10" < 12")
    seedDesign((d) => ({ ...d, finishedLengthUm: 254_000 }))
    const shortView = open()
    const shortDetails = shortView.container.querySelector<HTMLDetailsElement>('.editor__safety')!
    expect(shortDetails).toBeInTheDocument()
    expect(shortDetails.open).toBe(false)
    expect(shortDetails.querySelector('summary')!.textContent).toBe('Safety: short pieces')
    shortView.unmount()

    // Narrow rips only (face grain, first strip 1/4" wide)
    seedDesign((d) => ({
      ...d,
      grain: 'face',
      strips: d.strips.map((s, i) => (i === 0 ? { ...s, widthUm: 6_350 } : s)),
    }))
    const narrowView = open()
    const narrowDetails = narrowView.container.querySelector<HTMLDetailsElement>('.editor__safety')!
    expect(narrowDetails).toBeInTheDocument()
    expect(narrowDetails.open).toBe(false)
    expect(narrowDetails.querySelector('summary')!.textContent).toBe('Safety: narrow rips')
    narrowView.unmount()

    // Both short pieces and narrow rips, plus an error (thin stock)
    seedDesign((d) => ({
      ...d,
      grain: 'face',
      finishedLengthUm: 254_000,
      strips: d.strips.map((s, i) => (i === 0 ? { ...s, widthUm: 6_350 } : s)),
      stockBySpecies: {
        ...d.stockBySpecies,
        walnut: { ...d.stockBySpecies.walnut!, thicknessUm: 12_700 },
      },
    }))
    const bothView = open()
    expect(bothView.container.querySelector('.editor__bench .alert')).toBeInTheDocument()
    const bothDetails = bothView.container.querySelector<HTMLDetailsElement>('.editor__safety')!
    expect(bothDetails).toBeInTheDocument()
    expect(bothDetails.open).toBe(false)
    expect(bothDetails.querySelector('summary')!.textContent).toBe('Safety: short pieces and narrow rips')
  })

  it('opens Lumber stock and focuses the offending species field when clicking Open Lumber stock', async () => {
    seedDesign((d) => ({
      ...d,
      stockBySpecies: {
        ...d.stockBySpecies,
        cherry: { ...d.stockBySpecies.cherry!, thicknessUm: 25_400 },
      },
    }))
    const { user, container } = open()
    const stockSummary = screen.getByText('Lumber stock', { exact: true })
    const stockDetails = stockSummary.closest('details')!
    expect(stockDetails.open).toBe(false)

    await user.click(button('Open Lumber stock'))
    expect(stockDetails.open).toBe(true)

    const cherryGroup = container.querySelector<HTMLElement>('[data-species="cherry"]')!
    const thicknessInput = within(cherryGroup).getByRole('textbox', { name: 'Stock thickness' })
    expect(thicknessInput).toHaveAttribute('aria-invalid', 'true')
    expect(document.activeElement).toBe(thicknessInput)
  })

  it('shows per-species board count, board feet, and optional cost in Lumber stock', async () => {
    seedDesign((d) => ({
      ...d,
      stockBySpecies: {
        ...d.stockBySpecies,
        walnut: { ...d.stockBySpecies.walnut!, priceCents: 2450 },
        maple: { ...d.stockBySpecies.maple!, priceCents: null },
      },
    }))
    const { user, container } = open()
    await user.click(screen.getByText('Lumber stock', { exact: true }))

    const walnutGroup = container.querySelector<HTMLElement>('[data-species="walnut"]')!
    expect(walnutGroup.textContent).toMatch(/Needs \d+ boards? · \d+\.\d{2} board feet · \$\d+\.\d{2}/)

    const mapleGroup = container.querySelector<HTMLElement>('[data-species="maple"]')!
    expect(mapleGroup.textContent).toMatch(/Needs \d+ boards? · \d+\.\d{2} board feet/)
    expect(mapleGroup.textContent).not.toContain('$')
  })

  it('picks species from quick swatches in one undo step and supports arrow keys', async () => {
    const { user } = open()
    const group = screen.getByRole('radiogroup', { name: 'Quick species' })
    const radios = within(group).getAllByRole('radio')
    expect(radios).toHaveLength(8)

    const walnut = within(group).getByRole('radio', { name: 'Black Walnut' })
    const wenge = within(group).getByRole('radio', { name: 'Wenge' })
    const select = screen.getByRole('combobox', { name: 'Species' })
    expect(walnut).toBeChecked()

    await user.click(wenge)
    expect(wenge).toBeChecked()
    expect(species()[0]).toBe('wenge')
    expect(select).toHaveValue('wenge')

    await user.click(button('Undo'))
    expect(walnut).toBeChecked()
    expect(species()[0]).toBe('walnut')
    expect(select).toHaveValue('walnut')
    expect(button('Undo')).toBeDisabled()

    walnut.focus()
    await user.keyboard('{ArrowRight}')
    const maple = within(group).getByRole('radio', { name: 'Hard Maple' })
    expect(maple).toBeChecked()
    expect(species()[0]).toBe('maple')
    expect(select).toHaveValue('maple')
  })

  it('shows size-limit hints across grains, units, stock, allowances, limits, and missing stock', async () => {
    const { user } = open()
    const thicknessField = () => screen.getByRole('textbox', { name: 'Finished thickness' })

    // Edge grain in inches (1 3/4" stock - 1/16" jointing = 1 11/16").
    expect(widthField()).toHaveAccessibleDescription('Max 1\u00A011/16" wide from 1\u00A03/4" Black Walnut stock.')
    expect(thicknessField()).not.toHaveAccessibleDescription(/Max /)

    // Typing the hinted maximum keeps the board buildable.
    await type(user, widthField(), '1 11/16')
    expect(screen.queryByText('Board cannot be built yet')).not.toBeInTheDocument()

    // Changing species updates the width hint (Wenge has 1 1/2" stock).
    await user.click(within(screen.getByRole('radiogroup', { name: 'Quick species' })).getByRole('radio', { name: 'Wenge' }))
    expect(widthField()).toHaveAccessibleDescription('Max 1\u00A07/16" wide from 1\u00A01/2" Wenge stock.')

    // Switching units updates the hint to mm.
    await user.click(button('mm'))
    expect(widthField()).toHaveAccessibleDescription('Max 36.5 mm wide from 38.1 mm Wenge stock.')

    // Changing grain to face shows both width (6" = 152.4 mm) and thickness (1 1/2" = 38.1 mm) hints.
    await user.click(button('Face grain'))
    expect(widthField()).toHaveAccessibleDescription('Max 150.8 mm wide from 152.4 mm Wenge stock.')
    expect(thicknessField()).toHaveAccessibleDescription('Max 34.9 mm from 38.1 mm Wenge stock.')

    // Switching back to inches and updating allowance updates hints.
    await user.click(button('in'))
    expect(widthField()).toHaveAccessibleDescription('Max 5\u00A015/16" wide from 6" Wenge stock.')
    expect(thicknessField()).toHaveAccessibleDescription('Max 1\u00A03/8" from 1\u00A01/2" Wenge stock.')

    await user.click(screen.getByText('Allowances'))
    await type(user, screen.getByRole('textbox', { name: 'Jointing allowance' }), '1/4')
    await type(user, screen.getByRole('textbox', { name: 'Flattening allowance' }), '1/4')
    expect(widthField()).toHaveAccessibleDescription('Max 5\u00A03/4" wide from 6" Wenge stock.')
    expect(thicknessField()).toHaveAccessibleDescription('Max 1\u00A01/4" from 1\u00A01/2" Wenge stock.')

    // Updating stock too small triggers zero/negative messages in face grain and edge grain.
    await user.click(screen.getByText('Lumber stock'))
    const wengeGroup = screen.getByRole('group', { name: 'Wenge' })
    await type(user, within(wengeGroup).getByRole('textbox', { name: 'Stock width' }), '1/8')
    await type(user, within(wengeGroup).getByRole('textbox', { name: 'Stock thickness' }), '1/8')
    expect(widthField()).toHaveAccessibleDescription('Wenge stock is too narrow for any strip. Increase its width.')
    expect(thicknessField()).toHaveAccessibleDescription('Wenge stock is too thin for any strip. Increase its thickness.')

    await user.click(button('Edge grain'))
    expect(widthField()).toHaveAccessibleDescription('Wenge stock is too thin for any strip. Increase its thickness.')
    expect(thicknessField()).not.toHaveAccessibleDescription(/Wenge stock/)
  })

  it('shows no size-limit hint when stock is missing', () => {
    seedDesign((d) => {
      const rest: Partial<typeof d.stockBySpecies> = { ...d.stockBySpecies }
      delete rest.walnut
      return { ...d, grain: 'face', stockBySpecies: rest as typeof d.stockBySpecies }
    })
    open()
    expect(widthField()).not.toHaveAccessibleDescription(/Max |too narrow|too thin/)
    expect(screen.getByRole('textbox', { name: 'Finished thickness' })).not.toHaveAccessibleDescription(/Max |too thin/)
  })
})
