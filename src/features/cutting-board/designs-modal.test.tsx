import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RouteError, RouteNotFound } from '@/components/route-states'
import { ThemeProvider } from '@/components/theme-provider'
import { createBlankDesign, EXAMPLE_BOARDS } from '@/domain/cutting-board/examples'
import type { CuttingBoardDesignV1 } from '@/domain/cutting-board/types'
import { parseDesignImport, serializeDesignExport, STORAGE_KEY, type DesignLibrary } from '@/domain/shared/storage'
import { routeTree } from '@/routeTree.gen'
import { BoardStoreProvider, useBoardStore } from './board-store'
import { DesignsModal } from './designs-modal'

function open(path = '/design') {
  const user = userEvent.setup({ applyAccept: false })
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    defaultErrorComponent: RouteError,
    defaultNotFoundComponent: RouteNotFound,
  })
  const view = render(
    <ThemeProvider>
      <RouterProvider router={router} />
    </ThemeProvider>,
  )
  return { user, router, ...view }
}

const stored = () => localStorage.getItem(STORAGE_KEY)
const library = (): DesignLibrary => JSON.parse(stored()!)
const names = () => library().designs.map((design) => design.name)

/** Saves designs ahead of the render, the first one open. */
function seed(...designs: CuttingBoardDesignV1[]) {
  const text = JSON.stringify({ schemaVersion: 1, activeDesignId: designs[0]?.id ?? null, designs })
  localStorage.setItem(STORAGE_KEY, text)
  return text
}
const prep = () => EXAMPLE_BOARDS[0].create()
const serving = () => EXAMPLE_BOARDS[1].create()

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const heading = () => screen.getByRole('heading', { level: 1 }).textContent
const dialog = () => screen.getByRole('dialog', { name: 'Designs' })
const row = (name: string) => within(dialog()).getByRole('listitem', { name })
const rowButton = (design: string, name: string) => within(row(design)).getByRole('button', { name })
const fileInput = () => screen.getByLabelText<HTMLInputElement>('Design file')
const file = (text: string) => new File([text], 'board.p2p.json', { type: 'application/json' })

/** Records what the page hands to the browser as a download. */
function mockDownloads() {
  const downloads: { name: string; blob: Blob }[] = []
  let latest: Blob
  URL.createObjectURL = vi.fn((blob: Blob) => {
    latest = blob
    return 'blob:test'
  })
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push({ name: this.download, blob: latest })
  })
  return downloads
}

const readBlob = (blob: Blob) => new Promise<string>((resolve) => {
  const reader = new FileReader()
  reader.onload = () => resolve(reader.result as string)
  reader.readAsText(blob)
})
// jsdom's File has no text(), which every supported browser has.
File.prototype.text ??= function (this: File) {
  return readBlob(this)
}

async function openDesigns() {
  const view = open('/design')
  await view.user.click(await screen.findByRole('button', { name: 'Designs' }))
  return view
}

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('saved designs', () => {
  it('lists, opens and adds designs', async () => {
    const blank = createBlankDesign('in')
    blank.updatedAt = '2026-03-04T12:00:00.000Z'
    seed(prep(), blank)
    const { user, unmount } = await openDesigns()

    expect(row('Untitled board')).toHaveTextContent('Face grain')
    expect(row('Untitled board').textContent).toContain('16" × 2" × 1"')
    expect(row('Untitled board')).toHaveTextContent('2026')
    expect(row('Walnut & Maple Prep Board')).toHaveTextContent('Current')

    await user.click(rowButton('Untitled board', 'Open'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(heading()).toBe('Untitled board')
    expect(button('Designs')).toHaveFocus()

    await user.click(button('Designs'))
    await user.click(screen.getByText('New from example / blank'))
    await user.click(within(dialog()).getByRole('button', { name: /Walnut & Maple Butcher Block/ }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(heading()).toBe('Walnut & Maple Butcher Block')
    expect(names()).toEqual(['Walnut & Maple Prep Board', 'Untitled board', 'Walnut & Maple Butcher Block'])

    unmount()
    open()
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Walnut & Maple Butcher Block')
  })

  it("the dialog's blank board follows the open design's unit", async () => {
    const metric = EXAMPLE_BOARDS[2].create()
    seed(metric)
    const { user } = await openDesigns()

    await user.click(button('New from example / blank'))
    await user.click(within(dialog()).getByRole('button', { name: 'Start blank board' }))

    expect(heading()).toBe('Untitled board')
    expect(library().designs.at(-1)?.unit).toBe('mm')
  })

  function StartUnitTrigger() {
    const { setStartUnit } = useBoardStore()
    return <button type="button" onClick={() => setStartUnit('mm', 'Switched to millimetres.')}>Pick mm</button>
  }

  it('ignores startUnit in the dialog once a design is saved', async () => {
    seed(prep())
    const user = userEvent.setup({ applyAccept: false })
    render(
      <BoardStoreProvider>
        <StartUnitTrigger />
        <DesignsModal onClose={() => {}} />
      </BoardStoreProvider>,
    )

    await user.click(button('Pick mm'))

    // With a saved inch design open, examples stay native and the blank board uses 'in'.
    await user.click(button('New from example / blank'))
    expect(within(dialog()).getByRole('button', { name: /Walnut & Maple Prep Board/ }).textContent).toContain('18"')
    await user.click(within(dialog()).getByRole('button', { name: 'Start blank board' }))
    expect(library().designs.at(-1)?.unit).toBe('in')
  })

  it('uses startUnit in the dialog when nothing is saved', async () => {
    seed(prep())
    const user = userEvent.setup({ applyAccept: false })
    render(
      <BoardStoreProvider>
        <StartUnitTrigger />
        <DesignsModal onClose={() => {}} />
      </BoardStoreProvider>,
    )

    await user.click(button('Pick mm'))
    await user.click(rowButton('Walnut & Maple Prep Board', 'Delete'))
    await user.click(button('Confirm'))
    await user.click(button('New from example / blank'))

    expect(within(dialog()).getByRole('button', { name: /Walnut & Maple Prep Board/ }).textContent).toContain('mm')
    expect(within(dialog()).getByRole('button', { name: /Classic Striped Serving Board/ }).textContent).toContain('mm')
    await user.click(within(dialog()).getByRole('button', { name: 'Start blank board' }))
    expect(library().designs.at(-1)?.unit).toBe('mm')
  })

  it('uses the open design unit in the dialog when it was deleted elsewhere', async () => {
    seed(EXAMPLE_BOARDS[2].create())
    const { user } = await openDesigns()

    localStorage.removeItem(STORAGE_KEY)
    window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }))

    await waitFor(() => expect(within(dialog()).queryByRole('list', { name: 'Saved designs' })).not.toBeInTheDocument())
    await user.click(button('New from example / blank'))

    expect(within(dialog()).getByRole('button', { name: /Walnut & Maple Butcher Block/ }).textContent).toContain('450 mm')
    expect(within(dialog()).getByRole('button', { name: /Walnut & Maple Butcher Block/ }).textContent).not.toContain('≈')
    await user.click(within(dialog()).getByRole('button', { name: 'Start blank board' }))
    expect(library().designs.at(-1)?.unit).toBe('mm')
  })

  it('renames by keyboard and rejects an empty name', async () => {
    seed(prep())
    const { user } = await openDesigns()

    rowButton('Walnut & Maple Prep Board', 'Rename').focus()
    await user.keyboard('{Enter}')
    const field = screen.getByRole('textbox', { name: 'Design name' })
    expect(field).toHaveFocus()

    await user.clear(field)
    await user.type(field, '   {Enter}')
    expect(field).toHaveAccessibleDescription('Enter a name for this design.')
    expect(names()).toEqual(['Walnut & Maple Prep Board'])

    await user.clear(field)
    await user.type(field, '  Kitchen board {Enter}')
    expect(names()).toEqual(['Kitchen board'])
    expect(heading()).toBe('Kitchen board')
    expect(rowButton('Kitchen board', 'Rename')).toHaveFocus()
    expect(within(dialog()).getByRole('status')).toHaveTextContent('Renamed to Kitchen board.')
  })

  it('leaves the board alone for undo keys pressed inside the dialog', async () => {
    seed(prep())
    const { user } = await openDesigns()
    await user.click(rowButton('Walnut & Maple Prep Board', 'Rename'))
    await user.type(screen.getByRole('textbox', { name: 'Design name' }), ' two{Enter}')

    await user.keyboard('{Control>}z{/Control}')
    expect(names()).toEqual(['Walnut & Maple Prep Board two'])
  })

  it('duplicates a design and leaves the open one open', async () => {
    seed(prep())
    const { user } = await openDesigns()
    await user.click(rowButton('Walnut & Maple Prep Board', 'Duplicate'))

    expect(names()).toEqual(['Walnut & Maple Prep Board', 'Walnut & Maple Prep Board (copy)'])
    expect(library().designs[0]!.id).not.toBe(library().designs[1]!.id)
    expect(heading()).toBe('Walnut & Maple Prep Board')
  })

  it('changes the status text when the same action repeats, so it is read out again', async () => {
    seed(prep())
    const { user } = await openDesigns()
    const status = within(dialog()).getByRole('status')
    await user.click(rowButton('Walnut & Maple Prep Board', 'Duplicate'))
    const first = status.textContent
    await user.click(rowButton('Walnut & Maple Prep Board', 'Duplicate'))
    expect(status).toHaveTextContent('Duplicated Walnut & Maple Prep Board.')
    expect(status.textContent).not.toBe(first)
  })

  it('deletes only after confirmation', async () => {
    const before = seed(prep(), serving())
    const { user } = await openDesigns()

    await user.click(rowButton('Walnut & Maple Prep Board', 'Delete'))
    expect(within(dialog()).getByText("Delete 'Walnut & Maple Prep Board'?")).toBeInTheDocument()
    expect(button('Cancel')).toHaveFocus()
    expect(stored()).toBe(before)

    await user.keyboard('{Enter}')
    expect(stored()).toBe(before)
    expect(rowButton('Walnut & Maple Prep Board', 'Delete')).toHaveFocus()

    await user.click(rowButton('Walnut & Maple Prep Board', 'Delete'))
    await user.click(button('Confirm'))
    expect(names()).toEqual(['Classic Striped Serving Board'])
    expect(heading()).toBe('Classic Striped Serving Board')
    expect(button('Import design (.p2p.json)')).toHaveFocus()
  })

  it('returns to the picker after the last design is deleted, keeping the dialog', async () => {
    seed(prep())
    const { user, router } = await openDesigns()
    const mountedDialog = dialog()
    await user.click(rowButton('Walnut & Maple Prep Board', 'Delete'))
    await user.click(button('Confirm'))

    expect(dialog()).toBe(mountedDialog)
    expect(dialog()).toHaveTextContent('No saved designs yet.')
    expect(names()).toEqual([])
    expect(within(dialog()).getByRole('status')).toHaveTextContent('Deleted')
    expect(button('Import design (.p2p.json)')).toHaveFocus()

    await user.click(button('Close dialog'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Design a cutting board and print the shop plan' })).toBeInTheDocument()
  })

  it('exports a design file that imports again', async () => {
    const design = prep()
    seed(design)
    const downloads = mockDownloads()
    const { user } = await openDesigns()
    await user.click(rowButton(design.name, 'Export JSON'))

    expect(downloads).toHaveLength(1)
    expect(downloads[0]!.name).toBe('walnut-maple-prep-board.p2p.json')
    const text = await readBlob(downloads[0]!.blob)
    expect(JSON.parse(text)).toMatchObject({ format: 'pattern-to-plank-design', schemaVersion: 1 })
    expect(parseDesignImport(text)).toEqual({ ok: true, design })
    await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test'))
  })

  it('imports a new design, then the same file again without replacing anything', async () => {
    const before = prep()
    seed(before)
    const text = serializeDesignExport(serving())
    const { user } = await openDesigns()

    await user.upload(fileInput(), file(text))
    await waitFor(() => expect(library().designs).toHaveLength(2))
    expect(within(dialog()).getByRole('status')).toHaveTextContent('Imported Classic Striped Serving Board.')
    expect(fileInput().value).toBe('')

    await user.upload(fileInput(), file(text))
    await waitFor(() => expect(library().designs).toHaveLength(3))
    expect(names()).toEqual(['Walnut & Maple Prep Board', 'Classic Striped Serving Board', 'Classic Striped Serving Board (imported)'])
    expect(new Set(library().designs.map((design) => design.id)).size).toBe(3)
    expect(library().designs[0]).toEqual(before)
  })

  it('keeps the existing design when an imported one has its id', async () => {
    const before = prep()
    seed(before)
    const { user } = await openDesigns()
    await user.upload(fileInput(), file(serializeDesignExport({ ...before, name: 'Changed copy' })))

    await waitFor(() => expect(library().designs).toHaveLength(2))
    expect(library().designs[0]).toEqual(before)
    expect(library().designs[1]!.id).not.toBe(before.id)
    expect(names()[1]).toBe('Changed copy')
  })

  it.each([
    ['damaged', '{not json', 'This file is not valid JSON.'],
    ['newer-version', JSON.stringify({ format: 'pattern-to-plank-design', schemaVersion: 99, design: {} }), 'newer version of Pattern to Plank'],
  ])('refuses a %s file and touches nothing', async (_kind, text, message) => {
    const before = seed(prep())
    const { user } = await openDesigns()
    await user.upload(fileInput(), file(text))

    expect(await within(dialog()).findByRole('alert')).toHaveTextContent(message)
    expect(stored()).toBe(before)
  })

  it('stays open when the file chooser is cancelled', async () => {
    seed(prep())
    await openDesigns()
    fireEvent(fileInput(), new Event('cancel', { bubbles: true, cancelable: true }))
    expect(dialog()).toBeInTheDocument()

    fireEvent(dialog(), new Event('cancel', { cancelable: true }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('saved data that cannot be read', () => {
  const newer = JSON.stringify({ schemaVersion: 2, designs: [] })

  it.each([
    ['corrupt', '{not json', 'Saved designs are damaged and could not be read.'],
    ['newer-version', newer, 'made by a newer version of Pattern to Plank'],
  ])('explains %s data, offers a backup and never overwrites it', async (_kind, raw, message) => {
    localStorage.setItem(STORAGE_KEY, raw)
    const downloads = mockDownloads()
    const { user } = open()

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Saved designs could not be loaded')
    expect(screen.getByText(new RegExp(message))).toHaveTextContent('preserved untouched')
    await user.click(button('Download backup'))
    expect(await readBlob(downloads[0]!.blob)).toBe(raw)

    await user.click(await screen.findByRole('button', { name: 'Start temporary session' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
    expect(screen.getByText('Temporary session: changes are not saved')).toBeInTheDocument()

    await user.click(button('Add strip'))
    await user.click(button('Designs'))
    await user.click(screen.getByText('New from example / blank'))
    await user.click(within(dialog()).getByRole('button', { name: 'Start blank board' }))
    await user.click(button('Designs'))
    expect(dialog()).toHaveAccessibleDescription('Temporary session: changes are not saved.')
    await user.click(rowButton('Untitled board', 'Duplicate'))
    await user.upload(fileInput(), file(serializeDesignExport(serving())))
    await within(dialog()).findByRole('listitem', { name: 'Classic Striped Serving Board' })

    expect(stored()).toBe(raw)
  })

  it('resets only after confirmation', async () => {
    localStorage.setItem(STORAGE_KEY, '{not json')
    const { user, router } = open()

    await user.click(await screen.findByRole('button', { name: 'Reset saved data' }))
    expect(stored()).toBe('{not json')
    await user.click(button('Cancel'))
    expect(stored()).toBe('{not json')
    expect(button('Reset saved data')).toHaveFocus()

    await user.click(button('Reset saved data'))
    await user.click(button('Confirm'))
    expect(library().designs).toEqual([])
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Design a cutting board and print the shop plan' })).toBeInTheDocument()
  })

  it('keeps focus on the page when the data is reset during a temporary session', async () => {
    localStorage.setItem(STORAGE_KEY, '{not json')
    const { user } = open()

    await user.click(await screen.findByRole('button', { name: 'Start temporary session' }))
    await user.click(button('Add strip'))
    await user.click(button('Reset saved data'))
    await user.click(button('Confirm'))

    expect(library().designs).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
  })
})

/** jsdom leaves Escape alone; a browser cancels the dialog unless the key press was prevented. */
function pressEscape() {
  if (fireEvent.keyDown(document.activeElement!, { key: 'Escape' })) {
    fireEvent(dialog(), new Event('cancel', { cancelable: true }))
  }
}

describe('a save that fails', () => {
  type User = ReturnType<typeof userEvent.setup>
  const status = () => within(dialog()).getByRole('status')

  async function openFull() {
    seed(prep(), serving())
    const view = open()
    await view.user.click(await screen.findByRole('button', { name: 'Designs' }))
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    return view
  }

  it('does not report an import as done', async () => {
    const { user } = await openFull()
    await user.upload(fileInput(), file(serializeDesignExport(EXAMPLE_BOARDS[2].create())))
    expect(await within(dialog()).findByRole('alert')).toHaveTextContent('Storage is full')
    expect(status()).toBeEmptyDOMElement()
  })

  it.each([
    ['rename', async (user: User) => {
      await user.click(rowButton('Classic Striped Serving Board', 'Rename'))
      await user.clear(within(dialog()).getByRole('textbox'))
      await user.type(within(dialog()).getByRole('textbox'), 'Cheese board{Enter}')
    }],
    ['duplicate', async (user: User) => {
      await user.click(rowButton('Classic Striped Serving Board', 'Duplicate'))
    }],
    ['delete', async (user: User) => {
      await user.click(rowButton('Classic Striped Serving Board', 'Delete'))
      await user.click(within(dialog()).getByRole('button', { name: 'Confirm' }))
    }],
  ])('does not report a %s as done', async (_action, run) => {
    const { user } = await openFull()
    await run(user)
    expect(within(dialog()).getByRole('alert')).toHaveTextContent('Storage is full')
    expect(status()).toBeEmptyDOMElement()
  })

  it('still reports an export, which saves nothing', async () => {
    const { user } = await openFull()
    mockDownloads()
    await user.click(rowButton('Classic Striped Serving Board', 'Duplicate'))
    await user.click(rowButton('Classic Striped Serving Board', 'Export JSON'))
    expect(status()).toHaveTextContent('Exported Classic Striped Serving Board.')
  })
})

describe('Escape during an inline step', () => {
  it.each(['Rename', 'Delete'])('cancels the %s step first and closes the dialog second', async (action) => {
    seed(prep())
    const { user } = open()
    await user.click(await screen.findByRole('button', { name: 'Designs' }))
    await user.click(rowButton('Walnut & Maple Prep Board', action))

    act(pressEscape)
    expect(dialog()).toBeInTheDocument()
    expect(rowButton('Walnut & Maple Prep Board', action)).toHaveFocus()

    act(pressEscape)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('storage that is not available', () => {
  it('says so and offers only a temporary session', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError')
    })
    const { user } = open()

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Storage is not available')
    expect(screen.getByText(/cannot be loaded or saved/)).toBeInTheDocument()
    expect(screen.queryByText(/preserved untouched/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Download backup' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reset saved data' })).not.toBeInTheDocument()

    await user.click(await screen.findByRole('button', { name: 'Start temporary session' }))
    expect(screen.getByText('Temporary session: changes are not saved')).toBeInTheDocument()
    expect(screen.queryByText(/preserved untouched/)).not.toBeInTheDocument()
  })
})

describe('DesignsModal onOpenDesign', () => {
  function renderModal(onOpenDesign = vi.fn(), onClose = vi.fn()) {
    const user = userEvent.setup({ applyAccept: false })
    render(
      <BoardStoreProvider>
        <DesignsModal onClose={onClose} onOpenDesign={onOpenDesign} />
      </BoardStoreProvider>,
    )
    return { user, onOpenDesign, onClose }
  }

  it('fires on Open, including for the current design', async () => {
    seed(prep(), serving())
    const { user, onOpenDesign, onClose } = renderModal()

    await user.click(rowButton('Walnut & Maple Prep Board', 'Open'))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onOpenDesign).toHaveBeenCalledTimes(1)
  })

  it('fires when starting from an example board', async () => {
    const { user, onOpenDesign, onClose } = renderModal()

    await user.click(button('New from example / blank'))
    await user.click(within(dialog()).getByRole('button', { name: /Classic Striped Serving Board/ }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onOpenDesign).toHaveBeenCalledTimes(1)
  })

  it('fires when starting from a blank board', async () => {
    const { user, onOpenDesign, onClose } = renderModal()

    await user.click(button('New from example / blank'))
    await user.click(within(dialog()).getByRole('button', { name: 'Start blank board' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onOpenDesign).toHaveBeenCalledTimes(1)
  })

  it('does not fire on import, duplicate, delete or close', async () => {
    seed(prep())
    const { user, onOpenDesign, onClose } = renderModal()

    await user.upload(fileInput(), file(serializeDesignExport(serving())))
    await within(dialog()).findByRole('listitem', { name: 'Classic Striped Serving Board' })
    await user.click(rowButton('Walnut & Maple Prep Board', 'Duplicate'))
    await user.click(rowButton('Classic Striped Serving Board', 'Delete'))
    await user.click(within(dialog()).getByRole('button', { name: 'Confirm' }))
    await user.click(button('Close dialog'))

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onOpenDesign).not.toHaveBeenCalled()
  })
})
