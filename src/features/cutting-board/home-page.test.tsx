import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RouteError, RouteNotFound } from '@/components/route-states'
import { ThemeProvider } from '@/components/theme-provider'
import { createBlankDesign, EXAMPLE_BOARDS } from '@/domain/cutting-board/examples'
import { finishedWidthUm } from '@/domain/cutting-board/geometry'
import type { CuttingBoardDesignV1 } from '@/domain/cutting-board/types'
import { SPECIES } from '@/domain/shared/species'
import { serializeDesignExport, STORAGE_KEY, type DesignLibrary } from '@/domain/shared/storage'
import { routeTree } from '@/routeTree.gen'
import { UNREADABLE_FILE } from './designs-modal'

function open(path = '/') {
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
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const dialog = () => screen.getByRole('dialog', { name: 'Designs' })
const fileInput = () => screen.getByLabelText<HTMLInputElement>('Design file to import')
const makeFile = (text: string) => new File([text], 'board.p2p.json', { type: 'application/json' })

function seed(designs: CuttingBoardDesignV1[], activeDesignId: string | null = designs[0]?.id ?? null) {
  const text = JSON.stringify({ schemaVersion: 1, activeDesignId, designs })
  localStorage.setItem(STORAGE_KEY, text)
  return text
}

const makeDesign = (index: number, name: string, updatedAt: string): CuttingBoardDesignV1 => ({
  ...EXAMPLE_BOARDS[index % EXAMPLE_BOARDS.length]!.create(),
  id: `design-${index}-${name.toLowerCase().replace(/\s+/g, '-')}`,
  name,
  updatedAt,
})

const readBlob = (blob: Blob) => new Promise<string>((resolve) => {
  const reader = new FileReader()
  reader.onload = () => resolve(reader.result as string)
  reader.readAsText(blob)
})
// jsdom's File has no text(), which every supported browser has.
File.prototype.text ??= function (this: File) {
  return readBlob(this)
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

describe('home page first visit', () => {
  it('shows the product heading, sample link, and no Continue, Recent, or All designs on an empty device', async () => {
    open('/')
    expect(await screen.findByRole('heading', { level: 1, name: 'Design a cutting board and print the shop plan' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Start a new board' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 2, name: 'Your designs' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Continue' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 3, name: 'Recent designs' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'All designs' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Preview sample recipe' })).toHaveAttribute('href', '/recipe')
    expect(document.querySelector('.editor__toolbar')).not.toBeInTheDocument()
    expect(button('Import design (.p2p.json)')).toBeInTheDocument()
    const unitsLabel = screen.getByText('Units')
    expect(unitsLabel).toBeVisible()
    const unitsGroup = screen.getByRole('group', { name: 'Units' })
    expect(unitsGroup).toHaveAttribute('aria-labelledby', unitsLabel.id)
    expect(button('in')).toHaveAttribute('aria-pressed', 'true')
    expect(button('mm')).toHaveAttribute('aria-pressed', 'false')
    expect(button(/Walnut & Maple Butcher Block/).textContent).toContain('≈')
    expect(stored()).toBeNull()
  })

  it('offers the examples and a blank board without saving anything', async () => {
    open('/')
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Design a cutting board and print the shop plan')
    for (const example of EXAMPLE_BOARDS) expect(button(new RegExp(example.name))).toBeInTheDocument()
    expect(button(/Walnut & Maple Prep Board/)).toHaveTextContent('Black Walnut')
    expect(button(/Walnut & Maple Prep Board/)).toHaveTextContent('Edge grain')
    expect(button(/Walnut & Maple Prep Board/)).toHaveTextContent('9 strips')
    expect(button(/Walnut & Maple Prep Board/).textContent).toContain('18" × 12\u00A01/2" × 1\u00A01/2"')
    expect(button('Start blank board')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Board strips' })).not.toBeInTheDocument()
    expect(stored()).toBeNull()
  })

  it('shows each starter preview with strips in board order and proportion', async () => {
    open('/')
    await screen.findByRole('heading', { level: 1 })
    for (const example of EXAMPLE_BOARDS) {
      const design = example.create()
      const card = button(new RegExp(example.name))
      const mat = card.querySelector('.starter__mat')
      expect(mat).toHaveAttribute('aria-hidden', 'true')
      const preview = mat!.querySelector<HTMLElement>('.starter__preview')
      expect(preview).not.toBeNull()
      expect(preview!.style.aspectRatio).toBe(`${design.finishedLengthUm} / ${finishedWidthUm(design)}`)

      const strips = [...preview!.querySelectorAll<HTMLElement>(':scope > span')]
      expect(strips).toHaveLength(design.strips.length)
      design.strips.forEach((strip, index) => {
        expect(strips[index]!.style.flexGrow).toBe(String(strip.widthUm))
        const expectedColor = SPECIES.find((item) => item.id === strip.speciesId)?.color
        const probe = document.createElement('span')
        probe.style.background = expectedColor ?? ''
        expect(strips[index]!.style.background).toBe(probe.style.background)
      })
    }
  })

  it('choosing mm shows the cards in mm and starts a 400 mm blank board on /design', async () => {
    const { user, router } = open('/')
    await screen.findByRole('heading', { level: 1 })
    await user.click(button('mm'))

    expect(button('mm')).toHaveAttribute('aria-pressed', 'true')
    expect(button('in')).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('status')).toHaveTextContent('Units set to millimetres.')
    expect(button(/Walnut & Maple Prep Board/).textContent).toContain('mm')
    expect(button(/Classic Striped Serving Board/).textContent).toContain('mm')
    expect(button(/Walnut & Maple Butcher Block/).textContent).toContain('mm')

    await user.click(button('Start blank board'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/design'))
    const created = library().designs[0]!
    expect(created.unit).toBe('mm')
    expect(created.finishedLengthUm).toBe(400_000)
    expect(await screen.findByRole('heading', { level: 1, name: 'Untitled board' })).toBeInTheDocument()
  })

  it('an untouched toggle opens every starter in inches', async () => {
    for (const name of ['Walnut & Maple Butcher Block', 'Walnut & Maple Prep Board', 'Classic Striped Serving Board']) {
      localStorage.clear()
      const { user, router, unmount } = open('/')
      await screen.findByRole('heading', { level: 1 })
      await user.click(button(new RegExp(name)))
      await waitFor(() => expect(router.state.location.pathname).toBe('/design'))
      expect(library().designs[0]!.unit).toBe('in')
      unmount()
    }
  })

  it('returning to in restores the first-load cards', async () => {
    const { user } = open('/')
    await screen.findByRole('heading', { level: 1 })
    const cardTexts = () => [
      button(/Walnut & Maple Prep Board/).textContent,
      button(/Classic Striped Serving Board/).textContent,
      button(/Walnut & Maple Butcher Block/).textContent,
    ]
    const initial = cardTexts()

    await user.click(button('mm'))
    expect(cardTexts()).not.toEqual(initial)

    await user.click(button('in'))
    expect(cardTexts()).toEqual(initial)
  })

  it('creates only the chosen example, navigates to /design and keeps it across reload', async () => {
    const { user, router, unmount } = open('/')
    await screen.findByRole('heading', { level: 1 })
    await user.click(button(/Classic Striped Serving Board/))

    await waitFor(() => expect(router.state.location.pathname).toBe('/design'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Classic Striped Serving Board' })).toBeInTheDocument()
    expect(library().designs.map((design) => design.name)).toEqual(['Classic Striped Serving Board'])

    unmount()
    open('/design')
    expect(await screen.findByRole('heading', { level: 1, name: 'Classic Striped Serving Board' })).toBeInTheDocument()
  })

  it('a valid design file imports and navigates to /design with that design', async () => {
    const serving = EXAMPLE_BOARDS[1].create()
    const { user, router } = open('/')
    await screen.findByRole('heading', { level: 1 })
    await user.upload(fileInput(), makeFile(serializeDesignExport(serving)))

    await waitFor(() => expect(router.state.location.pathname).toBe('/design'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Classic Striped Serving Board' })).toBeInTheDocument()
    expect(library().designs.map((design) => design.name)).toEqual(['Classic Striped Serving Board'])
  })

  it('an invalid file shows the reason, saves nothing and stays on /', async () => {
    const { user, router } = open('/')
    await screen.findByRole('heading', { level: 1 })
    await user.upload(fileInput(), makeFile('{not json'))

    const message = await screen.findByText(/This file is not valid JSON\./, { selector: '.alert' })
    expect(message).not.toHaveAttribute('role')
    expect(message).not.toHaveAttribute('aria-live')
    expect(screen.getByRole('status')).toHaveTextContent('This file is not valid JSON.')
    expect(router.state.location.pathname).toBe('/')
    expect(screen.getByRole('heading', { level: 1, name: 'Design a cutting board and print the shop plan' })).toBeInTheDocument()
    expect(stored()).toBeNull()
  })

  it('announces UNREADABLE_FILE when reading the chosen file fails', async () => {
    const { user } = open('/')
    await screen.findByRole('heading', { level: 1 })
    const badFile = makeFile('{}')
    vi.spyOn(badFile, 'text').mockRejectedValue(new Error('unreadable'))
    await user.upload(fileInput(), badFile)

    const message = await screen.findByText(UNREADABLE_FILE, { selector: '.alert' })
    expect(message).not.toHaveAttribute('role')
    expect(screen.getByRole('status')).toHaveTextContent(UNREADABLE_FILE)
    expect(stored()).toBeNull()
  })
})

describe('home page returning user', () => {
  it('names the active design in Continue even when it is not the newest, and hides the sample link', async () => {
    const active = makeDesign(0, 'Active Older', '2026-01-01T10:00:00.000Z')
    const newer = makeDesign(1, 'Newest Board', '2026-05-01T10:00:00.000Z')
    seed([active, newer], active.id)

    open('/')
    expect(await screen.findByRole('heading', { level: 2, name: 'Your designs' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Preview sample recipe' })).not.toBeInTheDocument()

    const continueLink = screen.getByRole('link', { name: 'Continue' })
    expect(continueLink).toHaveAttribute('href', '/design')
    expect(continueLink).toHaveAccessibleDescription('Active Older')
    expect(screen.getByRole('heading', { level: 3, name: 'Active Older' })).toBeInTheDocument()
  })

  it('falls back to the first design for Continue when activeDesignId is stale or null', async () => {
    const first = makeDesign(0, 'First Design', '2026-02-01T10:00:00.000Z')
    const second = makeDesign(1, 'Second Design', '2026-04-01T10:00:00.000Z')
    seed([first, second], 'missing-id')

    const { unmount } = open('/')
    expect(await screen.findByRole('link', { name: 'Continue' })).toHaveAccessibleDescription('First Design')
    unmount()

    seed([first, second], null)
    open('/')
    expect(await screen.findByRole('link', { name: 'Continue' })).toHaveAccessibleDescription('First Design')
  })

  it('shows at most 3 recent designs, newest first, without Continue, with invalid dates last', async () => {
    const active = makeDesign(0, 'Current Board', '2026-06-01T10:00:00.000Z')
    const invalid = makeDesign(1, 'Bad Date Board', 'not-a-date')
    const oldOne = makeDesign(2, 'Old Board', '2026-01-05T10:00:00.000Z')
    const midOne = makeDesign(0, 'Mid Board', '2026-03-05T10:00:00.000Z')
    const newOne = makeDesign(1, 'New Board', '2026-05-05T10:00:00.000Z')
    seed([active, invalid, oldOne, midOne, newOne], active.id)

    open('/')
    const list = await screen.findByRole('list', { name: 'Recent designs' })
    const items = within(list).getAllByRole('button')
    expect(items).toHaveLength(3)
    expect(items[0]).toHaveTextContent('New Board')
    expect(items[1]).toHaveTextContent('Mid Board')
    expect(items[2]).toHaveTextContent('Old Board')
    expect(list).not.toHaveTextContent('Current Board')
    expect(list).not.toHaveTextContent('Bad Date Board')
  })

  it('sorts an invalid updatedAt after valid dates when fewer than 3 valid recent designs exist', async () => {
    const active = makeDesign(0, 'Current Board', '2026-06-01T10:00:00.000Z')
    const invalid = makeDesign(1, 'Bad Date Board', 'not-a-date')
    const valid = makeDesign(2, 'Valid Board', '2026-01-05T10:00:00.000Z')
    seed([active, invalid, valid], active.id)

    open('/')
    const list = await screen.findByRole('list', { name: 'Recent designs' })
    const items = within(list).getAllByRole('button')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('Valid Board')
    expect(items[1]).toHaveTextContent('Bad Date Board')
  })

  it('renders a 3:2 empty thumbnail frame for a design with no strips', async () => {
    const empty = createBlankDesign('in')
    empty.name = 'Empty Board'
    empty.strips = []
    seed([empty], empty.id)

    open('/')
    const continueBox = (await screen.findByRole('heading', { level: 3, name: 'Empty Board' })).closest('.home__continue')!
    const preview = continueBox.querySelector<HTMLElement>('.starter__preview')
    expect(preview).not.toBeNull()
    expect(preview!.style.aspectRatio).toBe('3 / 2')
    expect(preview!.children).toHaveLength(0)
  })

  it('navigates to /design from a recent row, dialog Open, and dialog starter', async () => {
    const first = makeDesign(0, 'First Board', '2026-01-01T10:00:00.000Z')
    const second = makeDesign(1, 'Second Board', '2026-02-01T10:00:00.000Z')
    seed([first, second], first.id)

    // Recent row
    const run1 = open('/')
    await run1.user.click(await screen.findByRole('button', { name: /Second Board/ }))
    await waitFor(() => expect(run1.router.state.location.pathname).toBe('/design'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Second Board' })).toBeInTheDocument()
    run1.unmount()

    // Dialog Open
    seed([first, second], first.id)
    const run2 = open('/')
    await run2.user.click(await screen.findByRole('button', { name: 'All designs' }))
    await run2.user.click(within(within(dialog()).getByRole('listitem', { name: 'Second Board' })).getByRole('button', { name: 'Open' }))
    await waitFor(() => expect(run2.router.state.location.pathname).toBe('/design'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Second Board' })).toBeInTheDocument()
    run2.unmount()

    // Dialog starter
    seed([first], first.id)
    const run3 = open('/')
    await run3.user.click(await screen.findByRole('button', { name: 'All designs' }))
    await run3.user.click(within(dialog()).getByRole('button', { name: 'New from example / blank' }))
    await run3.user.click(within(dialog()).getByRole('button', { name: /Walnut & Maple Butcher Block/ }))
    await waitFor(() => expect(run3.router.state.location.pathname).toBe('/design'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Walnut & Maple Butcher Block' })).toBeInTheDocument()
  })

  it('imports and opens the imported design when designs already exist', async () => {
    const existing = makeDesign(0, 'Existing Board', '2026-01-01T10:00:00.000Z')
    seed([existing], existing.id)
    const imported = EXAMPLE_BOARDS[1].create()

    const { user, router } = open('/')
    await screen.findByRole('heading', { level: 1 })
    await user.upload(fileInput(), makeFile(serializeDesignExport(imported)))

    await waitFor(() => expect(router.state.location.pathname).toBe('/design'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Classic Striped Serving Board' })).toBeInTheDocument()
    expect(library().designs).toHaveLength(2)
  })

  it('removes Continue when a storage event deletes the current design', async () => {
    const current = makeDesign(0, 'Deleted Current', '2026-01-01T10:00:00.000Z')
    const survivor = makeDesign(1, 'Surviving Board', '2026-02-01T10:00:00.000Z')
    seed([current, survivor], current.id)

    open('/')
    expect(await screen.findByRole('link', { name: 'Continue' })).toHaveAccessibleDescription('Deleted Current')

    act(() => {
      seed([survivor], survivor.id)
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }))
    })

    await waitFor(() => expect(screen.queryByRole('link', { name: 'Continue' })).not.toBeInTheDocument())
    expect(screen.getByRole('list', { name: 'Recent designs' })).toHaveTextContent('Surviving Board')
  })

  it('keeps the dialog open after deleting the last design and focuses h1 on close', async () => {
    seed([EXAMPLE_BOARDS[0].create()])
    const { user } = open('/')
    await user.click(await screen.findByRole('button', { name: 'All designs' }))
    await user.click(within(dialog()).getByRole('button', { name: 'Delete' }))
    await user.click(button('Confirm'))

    expect(dialog()).toBeInTheDocument()
    expect(dialog()).toHaveTextContent('No saved designs yet.')

    await user.click(button('Close dialog'))
    expect(screen.getByRole('heading', { level: 1, name: 'Design a cutting board and print the shop plan' })).toHaveFocus()
    expect(screen.queryByRole('button', { name: 'All designs' })).not.toBeInTheDocument()
  })
})

describe('home page unreadable data', () => {
  const newer = JSON.stringify({ schemaVersion: 2, designs: [] })

  it.each([
    ['corrupt', '{not json', 'Saved designs are damaged and could not be read.'],
    ['newer-version', newer, 'made by a newer version of Pattern to Plank'],
  ])('shows recovery notice, sample link, no starters, and leaves %s text byte-identical', async (_kind, raw, message) => {
    localStorage.setItem(STORAGE_KEY, raw)
    open('/')

    expect(await screen.findByText(new RegExp(message))).toHaveTextContent('preserved untouched')
    expect(screen.queryByRole('heading', { level: 2, name: 'Start a new board' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Start blank board' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Preview sample recipe' })).toHaveAttribute('href', '/recipe')
    expect(stored()).toBe(raw)
  })

  it('shows blocked storage notice and hides starters', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError')
    })
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem')
    try {
      open('/')

      expect(await screen.findByText('Designs cannot be saved here')).toBeInTheDocument()
      expect(screen.queryByRole('heading', { level: 2, name: 'Start a new board' })).not.toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Preview sample recipe' })).toHaveAttribute('href', '/recipe')
      expect(setItemSpy).not.toHaveBeenCalledWith(STORAGE_KEY, expect.anything())
    } finally {
      setItemSpy.mockRestore()
    }
  })

  it('starting a temporary session from home shows the board on /design', async () => {
    localStorage.setItem(STORAGE_KEY, '{not json')
    const { user, router } = open('/')

    await user.click(await screen.findByRole('button', { name: 'Start temporary session' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/design'))
    expect(await screen.findByText('Temporary session: changes are not saved')).toBeInTheDocument()
    expect(stored()).toBe('{not json')
  })

  it('shows recovery warning on home during a temporary session and supports resetting', async () => {
    localStorage.setItem(STORAGE_KEY, '{not json')
    const { user, router } = open('/')

    await user.click(await screen.findByRole('button', { name: 'Start temporary session' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/design'))

    // Return to home with no designs created yet.
    await user.click(screen.getByRole('link', { name: 'Home' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(await screen.findByText('Temporary session: changes are not saved')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Start temporary session' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download backup' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reset saved data' })).toBeInTheDocument()

    await user.click(button('Reset saved data'))
    await user.click(button('Confirm'))

    const h1 = await screen.findByRole('heading', { level: 1, name: 'Design a cutting board and print the shop plan' })
    expect(h1).toHaveFocus()
    expect(screen.getByRole('heading', { level: 2, name: 'Start a new board' })).toBeInTheDocument()
    expect(screen.queryByText('Temporary session: changes are not saved')).not.toBeInTheDocument()
    expect(library().designs).toEqual([])
  })

  it('shows recovery warning on home during a temporary session with designs created', async () => {
    localStorage.setItem(STORAGE_KEY, '{not json')
    const { user, router } = open('/')

    await user.click(await screen.findByRole('button', { name: 'Start temporary session' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/design'))
    await user.click(screen.getByRole('link', { name: 'Home' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))

    await user.click(await screen.findByRole('button', { name: 'Start blank board' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/design'))
    await user.click(screen.getByRole('link', { name: 'Home' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))

    expect(await screen.findByText('Temporary session: changes are not saved')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Start temporary session' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download backup' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reset saved data' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Your designs' })).toBeInTheDocument()
    expect(stored()).toBe('{not json')
  })

  it('resetting from home shows first visit with h1 focused', async () => {
    localStorage.setItem(STORAGE_KEY, '{not json')
    const { user } = open('/')

    await user.click(await screen.findByRole('button', { name: 'Reset saved data' }))
    await user.click(button('Confirm'))

    const h1 = await screen.findByRole('heading', { level: 1, name: 'Design a cutting board and print the shop plan' })
    expect(h1).toHaveFocus()
    expect(screen.getByRole('heading', { level: 2, name: 'Start a new board' })).toBeInTheDocument()
    expect(library().designs).toEqual([])
  })
})

describe('/design route behavior', () => {
  it('redirects empty storage to / without writing', async () => {
    const { router } = open('/design')
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Design a cutting board and print the shop plan' })).toBeInTheDocument()
    expect(stored()).toBeNull()
  })

  it('stays on /design when saved designs exist', async () => {
    seed([EXAMPLE_BOARDS[0].create()])
    const { router } = open('/design')
    expect(await screen.findByRole('heading', { level: 1, name: 'Walnut & Maple Prep Board' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/design')
  })

  it('stays on /design with the blocked view when storage is unreadable', async () => {
    localStorage.setItem(STORAGE_KEY, '{not json')
    const { router } = open('/design')
    expect(await screen.findByRole('heading', { level: 1, name: 'Saved designs could not be loaded' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/design')
  })

  it('keeps a design deleted elsewhere on screen on /design', async () => {
    seed([EXAMPLE_BOARDS[0].create()])
    const { router } = open('/design')
    expect(await screen.findByRole('heading', { level: 1, name: 'Walnut & Maple Prep Board' })).toBeInTheDocument()

    act(() => {
      localStorage.removeItem(STORAGE_KEY)
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }))
    })

    await waitFor(() => expect(router.state.location.pathname).toBe('/design'))
    expect(screen.getByRole('heading', { level: 1, name: 'Walnut & Maple Prep Board' })).toBeInTheDocument()
  })
})
