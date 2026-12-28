import { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EXAMPLE_BOARDS } from '@/domain/cutting-board/examples'
import { generateBoardRecipe } from '@/domain/cutting-board/recipe'
import type { CuttingBoardDesignV1 } from '@/domain/cutting-board/types'
import { serializeDesignExport, STORAGE_KEY, type DesignLibrary } from '@/domain/shared/storage'
import { formatMeasurement } from '@/domain/shared/units'
import { BoardEditorPage } from './board-editor-page'
import { BoardStoreProvider } from './board-store'
import { UNREADABLE_FILE } from './designs-modal'

// The page links to the recipe, so it needs a router around it.
const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() })
const wrapper = ({ children }: { children: ReactNode }) => <RouterContextProvider router={router}>{children}</RouterContextProvider>

function open() {
  const user = userEvent.setup({ applyAccept: false })
  const view = render(
    <BoardStoreProvider>
      <BoardEditorPage />
    </BoardStoreProvider>,
    { wrapper },
  )
  return { user, ...view }
}

const stored = () => localStorage.getItem(STORAGE_KEY)
const library = (): DesignLibrary => JSON.parse(stored()!)
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const fileInput = () => screen.getByLabelText<HTMLInputElement>('Design file to import')
const makeFile = (text: string) => new File([text], 'board.p2p.json', { type: 'application/json' })

function seed(...designs: CuttingBoardDesignV1[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: 1, activeDesignId: designs[0]?.id ?? null, designs }))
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

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('welcome view', () => {
  it('shows the product heading and no Designs button on an empty device, writing nothing', () => {
    open()
    expect(screen.getByRole('heading', { level: 1, name: 'Design a cutting board and print the shop plan' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Start a new board' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Designs' })).not.toBeInTheDocument()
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

  it('choosing mm shows the cards in mm and starts a 400 mm blank board', async () => {
    const { user } = open()
    await user.click(button('mm'))

    expect(button('mm')).toHaveAttribute('aria-pressed', 'true')
    expect(button('in')).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('status')).toHaveTextContent('Units set to millimetres.')
    expect(button(/Walnut & Maple Prep Board/).textContent).toContain('mm')
    expect(button(/Classic Striped Serving Board/).textContent).toContain('mm')
    expect(button(/Walnut & Maple Butcher Block/).textContent).toContain('mm')

    await user.click(button('Start blank board'))
    const created = library().designs[0]!
    expect(created.unit).toBe('mm')
    expect(created.finishedLengthUm).toBe(400_000)
    expect(screen.getByRole('heading', { level: 1, name: 'Untitled board' })).toHaveFocus()
  })

  it('an untouched toggle opens every starter in inches', async () => {
    const { user, unmount } = open()
    await user.click(button(/Walnut & Maple Butcher Block/))
    expect(library().designs[0]!.unit).toBe('in')
    unmount()

    localStorage.clear()
    const second = open()
    await second.user.click(button(/Walnut & Maple Prep Board/))
    expect(library().designs[0]!.unit).toBe('in')
    second.unmount()

    localStorage.clear()
    const third = open()
    await third.user.click(button(/Classic Striped Serving Board/))
    expect(library().designs[0]!.unit).toBe('in')
  })

  it('returning to in restores the first-load cards', async () => {
    const { user } = open()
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

  it('a valid design file imports, opens and moves focus to its heading', async () => {
    const serving = EXAMPLE_BOARDS[1].create()
    const { user } = open()
    await user.upload(fileInput(), makeFile(serializeDesignExport(serving)))

    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Classic Striped Serving Board' })).toHaveFocus())
    expect(library().designs.map((design) => design.name)).toEqual(['Classic Striped Serving Board'])
  })

  it('an invalid file shows the reason, saves nothing and keeps the welcome view', async () => {
    const { user } = open()
    await user.upload(fileInput(), makeFile('{not json'))

    const message = await screen.findByText(/This file is not valid JSON\./, { selector: '.alert' })
    expect(message).not.toHaveAttribute('role')
    expect(message).not.toHaveAttribute('aria-live')
    expect(screen.getByRole('status')).toHaveTextContent('This file is not valid JSON.')
    expect(screen.getByRole('heading', { level: 1, name: 'Design a cutting board and print the shop plan' })).toBeInTheDocument()
    expect(stored()).toBeNull()
  })

  it('announces UNREADABLE_FILE when reading the chosen file fails', async () => {
    const { user } = open()
    const badFile = makeFile('{}')
    vi.spyOn(badFile, 'text').mockRejectedValue(new Error('unreadable'))
    await user.upload(fileInput(), badFile)

    const message = await screen.findByText(UNREADABLE_FILE, { selector: '.alert' })
    expect(message).not.toHaveAttribute('role')
    expect(screen.getByRole('status')).toHaveTextContent(UNREADABLE_FILE)
    expect(stored()).toBeNull()
  })

  it('closing the dialog after deleting the last design focuses the welcome heading', async () => {
    seed(EXAMPLE_BOARDS[0].create())
    const { user } = open()
    await user.click(button('Designs'))
    await user.click(within(screen.getByRole('dialog', { name: 'Designs' })).getByRole('button', { name: 'Delete' }))
    await user.click(button('Confirm'))
    await user.click(button('Close dialog'))

    expect(screen.getByRole('heading', { level: 1, name: 'Design a cutting board and print the shop plan' })).toHaveFocus()
    expect(screen.queryByRole('button', { name: 'Designs' })).not.toBeInTheDocument()
  })

  it('preview figures match the generated recipe for the sample board', () => {
    open()
    const design = EXAMPLE_BOARDS[0].create()
    const recipe = generateBoardRecipe(design)
    if (!recipe.buildable) throw new Error('Expected sample board to be buildable')
    const { summary } = recipe
    const size = (um: number) => formatMeasurement(um, design.unit)
    const sizes = (...values: number[]) => values.map(size).join(' × ')

    const preview = screen.getByRole('region', { name: 'What the shop recipe includes' })
    expect(within(preview).getByText(`Worked from the ${design.name} example.`)).toBeInTheDocument()
    const facts = preview.querySelector('.recipe__facts') as HTMLElement
    const valueFor = (label: string) => within(facts).getByText(label).nextElementSibling!

    expect(valueFor('Finished size (L × W × T)').textContent).toBe(sizes(summary.finishedLengthUm, summary.finishedWidthUm, summary.finishedThicknessUm))
    expect(valueFor('Rough glue-up size (L × W × T)').textContent).toBe(sizes(summary.roughLengthUm, summary.roughWidthUm, summary.roughThicknessUm))
    expect(valueFor('Milling & saw allowances').textContent).toBe(
      `${size(design.allowances.kerfUm)} kerf · ${size(design.allowances.jointingUm)} jointing · ${size(design.allowances.flatteningUm)} flattening · ${size(design.allowances.endTrimUm)} end trim`,
    )
    expect(valueFor('Strips').textContent).toBe(String(summary.stripCount))
    expect(valueFor('Lumber boards').textContent).toBe(String(summary.boardsRequired))
    expect(valueFor('Build steps').textContent).toBe(String(recipe.steps.length))
    expect(within(preview).getByText('The full recipe lists every rough rip width and prints in black and white.')).toBeInTheDocument()
    expect(within(preview).getByRole('link', { name: 'Preview sample recipe' })).toHaveAttribute('href', '/recipe')
    expect(stored()).toBeNull()
  })

  it('preview follows the chosen unit with the native sample board', async () => {
    const { user } = open()
    const metric = EXAMPLE_BOARDS[2].create()
    const recipe = generateBoardRecipe(metric)
    if (!recipe.buildable) throw new Error('Expected metric sample board to be buildable')
    const { summary } = recipe
    const preview = screen.getByRole('region', { name: 'What the shop recipe includes' })
    const facts = preview.querySelector('.recipe__facts') as HTMLElement
    const valueFor = (label: string) => within(facts).getByText(label).nextElementSibling!

    await user.click(button('mm'))
    expect(within(preview).getByText(`Worked from the ${metric.name} example.`)).toBeInTheDocument()
    const mm = (um: number) => formatMeasurement(um, 'mm')
    expect(valueFor('Finished size (L × W × T)')).toHaveTextContent([summary.finishedLengthUm, summary.finishedWidthUm, summary.finishedThicknessUm].map(mm).join(' × '))
    expect(valueFor('Rough glue-up size (L × W × T)')).toHaveTextContent([summary.roughLengthUm, summary.roughWidthUm, summary.roughThicknessUm].map(mm).join(' × '))
    expect(valueFor('Milling & saw allowances').textContent).toBe(
      `${mm(metric.allowances.kerfUm)} kerf · ${mm(metric.allowances.jointingUm)} jointing · ${mm(metric.allowances.flatteningUm)} flattening · ${mm(metric.allowances.endTrimUm)} end trim`,
    )
    const boards = summary.boardsRequired
    expect(within(preview).getByText(`Showing 1 of ${boards} lumber board${boards === 1 ? '' : 's'} in this plan. Hatched areas are offcuts.`)).toBeInTheDocument()
    expect(stored()).toBeNull()
  })

  it('preview draws one stock board', () => {
    open()
    const design = EXAMPLE_BOARDS[0].create()
    const recipe = generateBoardRecipe(design)
    if (!recipe.buildable) throw new Error('Expected sample board to be buildable')
    const layout = recipe.stockLayouts[0]!
    const material = recipe.materialList.find((entry) => entry.speciesId === layout.speciesId)!
    const preview = screen.getByRole('region', { name: 'What the shop recipe includes' })

    expect(within(preview).getAllByRole('figure')).toHaveLength(1)
    expect(within(preview).getByRole('heading', { level: 3, name: `${material.speciesName} board 1 of ${layout.plans.length}` })).toBeInTheDocument()
    expect(within(preview).getAllByRole('img')).toHaveLength(1)
    const figure = within(preview).getByRole('figure')
    const boards = recipe.summary.boardsRequired
    expect(within(preview).getByText(`Showing 1 of ${boards} lumber board${boards === 1 ? '' : 's'} in this plan. Hatched areas are offcuts.`)).toBeInTheDocument()
    const swipe = within(figure).getByText('Swipe the drawing sideways to see the whole board.')
    const caption = figure.querySelector('figcaption')!
    const drawing = within(figure).getByRole('region', { name: /drawing$/ })
    expect(caption.compareDocumentPosition(swipe) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(swipe.compareDocumentPosition(drawing) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})
