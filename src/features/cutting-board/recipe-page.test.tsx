import { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { navItems } from '@/components/nav-items'
import { EXAMPLE_BOARDS } from '@/domain/cutting-board/examples'
import { generateBoardRecipe } from '@/domain/cutting-board/recipe'
import type { CuttingBoardDesignV1 } from '@/domain/cutting-board/types'
import { STORAGE_KEY } from '@/domain/shared/storage'
import { umFromInches, umFromMillimeters } from '@/domain/shared/units'
import { BoardEditorPage } from './board-editor-page'
import * as boardStore from './board-store'
import { BoardStoreProvider } from './board-store'
import { HomePage } from './home-page'
import { RecipePage } from './recipe-page'

const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() })
const wrapper = ({ children }: { children: ReactNode }) => (
  <RouterContextProvider router={router}>
    <BoardStoreProvider>{children}</BoardStoreProvider>
  </RouterContextProvider>
)

function open(page: ReactNode = <RecipePage />) {
  const user = userEvent.setup()
  return { user, ...render(page, { wrapper }) }
}

/** Saves the prep board, with changes, as the open design. */
function seed(change: (design: CuttingBoardDesignV1) => void = () => {}) {
  const design = EXAMPLE_BOARDS[0].create()
  change(design)
  const raw = JSON.stringify({ schemaVersion: 1, activeDesignId: design.id, designs: [design] })
  localStorage.setItem(STORAGE_KEY, raw)
  return raw
}

const thinStock = (design: CuttingBoardDesignV1) => {
  design.stockBySpecies.walnut.thicknessUm = umFromInches(0.5)
}

const table = (name: string) => screen.getByRole('table', { name })
const rows = (name: string) => within(table(name)).getAllByRole('row')
const drawings = () => screen.queryAllByRole('img')
const steps = () => within(screen.getByRole('list', { name: 'Build steps' })).getAllByRole('listitem')
const printButton = () => screen.getByRole('button', { name: 'Print recipe' })
const text = () => document.body.textContent!

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('recipe page', () => {
  it('shows the whole recipe for a buildable board and prints it', async () => {
    seed()
    const print = vi.spyOn(window, 'print').mockImplementation(() => {})
    const { user } = open()

    expect(screen.getByRole('heading', { level: 1, name: 'Walnut & Maple Prep Board' })).toBeInTheDocument()
    // A header row and nine strips.
    expect(rows('Strip list')).toHaveLength(10)
    // A header row, three species and the total.
    expect(rows('Material needed')).toHaveLength(5)
    expect(steps()).toHaveLength(8)
    expect(steps()[0]).toHaveTextContent('01Mill stock to thickness')
    expect(steps()[7]).toHaveTextContent('08Finish')
    expect(drawings().length).toBeGreaterThanOrEqual(3)
    expect(drawings()[0]).toHaveAccessibleName(/^Black Walnut board 1 of \d+: \d+ strips? placed on 48" by 6" stock planed to 1\s9\/16"$/)

    const patterns = [...document.querySelectorAll('pattern')].map((pattern) => pattern.id)
    expect(new Set(patterns).size).toBe(drawings().length)
    expect(drawings()[0]!.querySelectorAll('.stock-layout__offcut').length).toBeGreaterThan(0)

    expect(printButton()).toBeEnabled()
    await user.click(printButton())
    expect(print).toHaveBeenCalledTimes(1)
  })

  it('notes that the offset allowance is for end-grain boards', () => {
    seed()
    open()

    expect(screen.getByText('Offset allowance applies to end-grain boards (future milestone).')).toBeInTheDocument()
  })

  // Browsers cap a font size at 10,000px, far below a label's size in um, so labels are scaled up.
  it('sizes drawing labels to the stock without passing the font size cap', () => {
    seed()
    open()

    const label = drawings()[0]!.querySelector('text')!
    const fontSize = Number(label.getAttribute('font-size'))
    const scale = Number(/scale\(([\d.]+)\)/.exec(label.getAttribute('transform') ?? '')?.[1])
    expect(fontSize).toBeLessThanOrEqual(10_000)
    expect(fontSize * scale).toBeCloseTo(1_219_200 / 48)
  })

  it('explains an unbuildable board and withholds the plan', () => {
    seed(thinStock)
    open()

    expect(screen.getByText('This board cannot be built yet')).toBeInTheDocument()
    expect(screen.getByText('Not buildable yet', { selector: '.badge' })).toBeInTheDocument()
    expect(text()).toMatch(/Black Walnut stock is 1\/2" thick/)
    expect(screen.getByRole('link', { name: 'Back to Designer' })).toHaveAttribute('href', '/design')
    expect(screen.getByRole('link', { name: 'Return to Designer' })).toHaveAttribute('href', '/design')
    expect(screen.getByRole('heading', { level: 1, name: 'Walnut & Maple Prep Board' })).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Build steps' })).not.toBeInTheDocument()
    expect(drawings()).toHaveLength(0)
    expect(printButton()).toBeDisabled()
  })

  it('warns about short pieces', () => {
    seed((design) => {
      design.finishedLengthUm = umFromInches(10)
    })
    open()

    expect(screen.getByText('Safety and shop notices').closest('.alert')).toHaveTextContent(/Pieces under 12" are unsafe/)
  })

  it('shows no price that the user did not enter', () => {
    seed()
    open()

    const body = rows('Material needed').slice(1)
    for (const row of body) expect(row).toHaveTextContent('Price not set')
    expect(text()).not.toContain('$')
  })

  it('marks a total that leaves out unpriced species', () => {
    seed((design) => {
      design.stockBySpecies.walnut.priceCents = 2450
    })
    open()

    const [, walnut, maple, , total] = rows('Material needed')
    const boards = Number(within(walnut!).getAllByRole('cell')[1]!.textContent)
    const cost = `$${(boards * 24.5).toFixed(2)}`
    expect(walnut).toHaveTextContent(cost)
    expect(maple).toHaveTextContent('Price not set')
    expect(total).toHaveTextContent(`${cost} (excludes unpriced species)`)
  })

  it.each([
    ['20.3 mm', umFromMillimeters(20.3), '≈13/16"'],
    ['1.1 in', umFromInches(1.1), '≈1\u00A01/8"'],
  ])('marks a rounded %s strip in the strip list and the steps', (_name, widthUm, shown) => {
    seed((design) => {
      design.grain = 'face'
      design.strips[0]!.widthUm = widthUm
    })
    open()

    expect(rows('Strip list')[1]!.textContent).toContain(shown)
    expect(steps()[3]!.textContent).toContain(`1. Black Walnut ${shown}`)
  })

  it('writes nothing on an empty device, even when the unit changes', async () => {
    const write = vi.spyOn(Storage.prototype, 'setItem')
    const { user } = open()

    await user.click(screen.getByRole('button', { name: 'mm' }))

    expect(screen.getByRole('button', { name: 'mm' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('heading', { level: 1, name: 'Walnut & Maple Butcher Block' })).toBeInTheDocument()
    expect(rows('Strip list')[1]).toHaveTextContent('25 mm')
    expect(screen.getByRole('status')).toHaveTextContent('Units set to millimetres.')
    expect(write).not.toHaveBeenCalled()
    expect(localStorage.length).toBe(0)
  })

  it('says the recipe is a sample when nothing is saved, and links to the Designer', () => {
    open()

    const notice = screen.getByText(/This is a sample recipe and nothing is saved yet\./).closest('.alert')!
    expect(notice).toHaveClass('alert--info', 'recipe__sample')
    expect(notice).not.toHaveAttribute('role')
    expect(within(notice as HTMLElement).getByRole('link', { name: 'Pick your starting board' })).toHaveAttribute('href', '/')
    expect(localStorage.length).toBe(0)
  })

  it('shows no sample notice for a saved design or unreadable data', () => {
    seed()
    const savedView = open()
    expect(screen.queryByText(/This is a sample recipe/)).not.toBeInTheDocument()
    savedView.unmount()

    localStorage.setItem(STORAGE_KEY, '{not json')
    open()
    expect(screen.queryByText(/This is a sample recipe/)).not.toBeInTheDocument()
  })

  it('uses the start unit chosen before visiting', async () => {
    const { user, rerender } = open(<HomePage />)

    await user.click(screen.getByRole('button', { name: 'mm' }))
    rerender(<RecipePage />)

    expect(screen.getByRole('button', { name: 'mm' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('heading', { level: 1, name: 'Walnut & Maple Butcher Block' })).toBeInTheDocument()
    expect(rows('Strip list')[1]).toHaveTextContent('25 mm')
    expect(localStorage.length).toBe(0)
  })

  it('keeps the open design and its unit when deleted elsewhere, writing nothing', async () => {
    const metric = EXAMPLE_BOARDS[2].create()
    metric.name = 'Saved metric board'
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: 1, activeDesignId: metric.id, designs: [metric] }))
    const { user } = open()

    localStorage.removeItem(STORAGE_KEY)
    window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }))

    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Saved metric board' })).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'mm' })).toHaveAttribute('aria-pressed', 'true')
    expect(rows('Strip list')[1]).toHaveTextContent('25 mm')
    expect(localStorage.length).toBe(0)

    const write = vi.spyOn(Storage.prototype, 'setItem')
    await user.click(screen.getByRole('button', { name: 'in' }))
    expect(screen.getByRole('button', { name: 'in' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('heading', { level: 1, name: 'Saved metric board' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Units set to inches.')
    expect(write).not.toHaveBeenCalled()
    expect(localStorage.length).toBe(0)
  })

  it('does not carry a detached unit override onto a different design id', async () => {
    const first = EXAMPLE_BOARDS[2].create()
    first.name = 'First metric board'
    const second = EXAMPLE_BOARDS[2].create()
    second.name = 'Second metric board'

    const makeValue = (design: CuttingBoardDesignV1) => ({
      design,
      recipe: generateBoardRecipe(design),
      savedDesigns: [],
      recovery: null,
      saveError: null,
      announcement: '',
      deletedElsewhere: true,
      startUnit: 'in' as const,
      setStartUnit: vi.fn(),
      updateDesign: vi.fn(),
      announce: vi.fn(),
    }) as unknown as ReturnType<typeof boardStore.useBoardStore>

    const spy = vi.spyOn(boardStore, 'useBoardStore').mockReturnValue(makeValue(first))
    const { user, rerender } = open()

    await user.click(screen.getByRole('button', { name: 'in' }))
    expect(screen.getByRole('button', { name: 'in' })).toHaveAttribute('aria-pressed', 'true')
    expect(rows('Strip list')[1]).not.toHaveTextContent('25 mm')

    spy.mockReturnValue(makeValue(second))
    rerender(<RecipePage />)

    expect(screen.getByRole('heading', { level: 1, name: 'Second metric board' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'mm' })).toHaveAttribute('aria-pressed', 'true')
    expect(rows('Strip list')[1]).toHaveTextContent('25 mm')
  })

  it('saves the unit of a saved design', async () => {
    seed()
    const { user } = open()

    await user.click(screen.getByRole('button', { name: 'mm' }))

    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).designs[0].unit).toBe('mm')
    expect(rows('Strip list')[1]).toHaveTextContent('38.1 mm')
  })

  it('says the board is not the saved design when saved data cannot be read', async () => {
    localStorage.setItem(STORAGE_KEY, '{not json')
    const { user } = open()

    const notice = screen.getByText('Your saved data was not changed').closest('.alert')!
    expect(notice).toHaveTextContent('The board shown here is not your saved design.')
    expect(within(notice as HTMLElement).getByRole('link', { name: 'Go to the Designer' })).toHaveAttribute('href', '/design')

    await user.click(screen.getByRole('button', { name: 'mm' }))
    expect(localStorage.getItem(STORAGE_KEY)).toBe('{not json')
  })
})

describe('mixed widths in one species', () => {
  /** The prep board with its first walnut strip narrower than the other two. */
  const narrowFirstStrip = (design: CuttingBoardDesignV1) => {
    design.strips[0]!.widthUm = umFromInches(1.25)
    design.stockBySpecies.walnut.priceCents = 2450
  }
  const walnutBoards = () => screen.getAllByRole('figure').slice(0, 2)
  const milled = () => rows('Thickness to mill').slice(1).map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent))

  it('labels each walnut board with its own thickness everywhere, in inches and millimetres', async () => {
    seed(narrowFirstStrip)
    const { user } = open()

    for (const [unit, thin, thick, stock] of [
      ['in', '1\u00A05/16"', '1\u00A09/16"', '48" by 6"'],
      ['mm', '33.3 mm', '39.7 mm', '1219.2 mm by 152.4 mm'],
    ]) {
      await user.click(screen.getByRole('button', { name: unit }))
      // Matchers that collapse whitespace see the no-break space of a fraction as a space.
      const [shownThin, shownThick] = [thin, thick].map((size) => size!.replace('\u00A0', ' '))

      // Walnut's two thicknesses, then maple and cherry.
      expect(milled()).toEqual([[thin, '1'], [thick, '1'], [thin, '1'], [thick, '1']])
      const [, walnut, , , total] = rows('Material needed')
      expect(within(walnut!).getAllByRole('cell').slice(1).map((cell) => cell.textContent)).toEqual(['2', '$49.00', '7.00'])
      expect(total).toHaveTextContent('4$49.00 (excludes unpriced species)14.00')

      const [first, second] = walnutBoards()
      expect(first).toHaveTextContent(`Plane to ${shownThin} thick before cutting`)
      expect(second).toHaveTextContent(`Plane to ${shownThick} thick before cutting`)
      expect(within(first!).getByRole('img')).toHaveAccessibleName(
        `Black Walnut board 1 of 2: 1 strip placed on ${stock} stock planed to ${thin}`,
      )
      expect(within(second!).getByRole('img')).toHaveAccessibleName(
        `Black Walnut board 2 of 2: 2 strips placed on ${stock} stock planed to ${thick}`,
      )
      expect(within(first!).getByRole('listitem')).toHaveTextContent(/^A: 1 strip, .*\(strip list #1\)$/)
      expect(within(second!).getByRole('listitem')).toHaveTextContent(/^B: 2 strips, .*\(strip list #5, #9\)$/)

      expect(rows('Strip list')[1]).toHaveTextContent(shownThin!)
      expect(rows('Strip list')[5]).toHaveTextContent(shownThick!)
      expect(steps()[0]).toHaveTextContent(`1 Black Walnut board to ${shownThin}; 1 Black Walnut board to ${shownThick}; 1 Hard Maple board to`)
    }
  })
})

describe('nearly matching widths', () => {
  it('shows one maple board, at the thicker size, for 31.8 mm beside 1 1/4" strips', async () => {
    seed((design) => {
      design.strips[1]!.widthUm = umFromMillimeters(31.8)
      design.stockBySpecies.maple.priceCents = 1250
    })
    const { user } = open()

    for (const [unit, milled] of [['in', '1\u00A05/16"'], ['mm', '33.4 mm']]) {
      await user.click(screen.getByRole('button', { name: unit }))
      const shown = milled!.replace('\u00A0', ' ')

      const [, , maple, , total] = rows('Material needed')
      expect(within(maple!).getAllByRole('cell').slice(1).map((cell) => cell.textContent)).toEqual(['1', '$12.50', '3.50'])
      expect(total).toHaveTextContent('3$12.50 (excludes unpriced species)10.50')
      // The 31.8 mm strip and a 1 1/4" one.
      for (const row of [2, 4]) expect(within(rows('Strip list')[row]!).getAllByRole('cell')[4]).toHaveTextContent(shown)
      expect(rows('Thickness to mill').filter((row) => row.textContent.includes('Maple')).map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent)))
        .toEqual([[milled, '1']])
      const drawing = screen.getByRole('heading', { name: 'Hard Maple board 1 of 1' }).closest('figure')!
      expect(drawing).toHaveTextContent(`Plane to ${shown} thick before cutting`)
      expect(within(drawing).getByRole('listitem')).toHaveTextContent(/^B: 4 strips, .*\(strip list #2, #4, #6, #8\)$/)
      expect(steps()[0]).toHaveTextContent(`1 Hard Maple board to ${shown}`)
      expect(steps()[0]).toHaveTextContent('share a board planed to the thicker size')
    }
  })
})

describe('ways to the recipe', () => {
  it('is in the main navigation', () => {
    expect(navItems.map((item) => `${item.label} ${item.to}`)).toContain('Recipe /recipe')
  })

  it.each([
    ['Buildable', undefined],
    ['Not buildable', thinStock],
  ])('is linked from the designer with a %s badge', (badge, change) => {
    seed(change)
    open(<BoardEditorPage />)

    expect(screen.getByRole('link', { name: 'View & print recipe' })).toHaveAttribute('href', '/recipe')
    expect(screen.getByText(badge, { selector: '.badge' })).toBeInTheDocument()
  })

  it('is not linked before a board is shown', () => {
    open(<BoardEditorPage />)

    expect(screen.queryByRole('link', { name: 'View & print recipe' })).not.toBeInTheDocument()
  })
})
