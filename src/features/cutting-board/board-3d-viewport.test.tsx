import { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } from '@tanstack/react-router'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ThemeContext, type Theme } from '@/components/theme-context'
import { EXAMPLE_BOARDS } from '@/domain/cutting-board/examples'
import { STORAGE_KEY } from '@/domain/shared/storage'
import {
  BoardEditorPage,
  Board3DErrorBoundary,
  Board3DLoadingPanel,
  board3DViewportLoader,
} from './board-editor-page'
import { BoardStoreProvider } from './board-store'
import Board3DViewport, { CONTEXT_LOSS_TIMEOUT_MS } from './board-3d-viewport'
import { BoardSceneController, type WebGLContextState } from './three/board-scene-controller'

const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() })

function makeWrapper(resolvedTheme: 'light' | 'dark' = 'light') {
  const themeValue = {
    theme: resolvedTheme as Theme,
    resolvedTheme,
    setTheme: vi.fn(),
  }
  return ({ children }: { children: ReactNode }) => (
    <ThemeContext.Provider value={themeValue}>
      <RouterContextProvider router={router}>{children}</RouterContextProvider>
    </ThemeContext.Provider>
  )
}

function seedBoard(stripsCount?: number) {
  const design = EXAMPLE_BOARDS[0].create()
  if (stripsCount === 0) {
    design.strips = []
  }
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ schemaVersion: 1, activeDesignId: design.id, designs: [design] }),
  )
  return design
}

function openEditor(resolvedTheme: 'light' | 'dark' = 'light') {
  const user = userEvent.setup()
  const view = render(
    <BoardStoreProvider>
      <BoardEditorPage />
    </BoardStoreProvider>,
    { wrapper: makeWrapper(resolvedTheme) },
  )
  return { user, ...view }
}

type MockController = {
  setLayout: ReturnType<typeof vi.fn>
  setTheme: ReturnType<typeof vi.fn>
  applyPreset: ReturnType<typeof vi.fn>
  resetView: ReturnType<typeof vi.fn>
  orbitBy: ReturnType<typeof vi.fn>
  zoomBy: ReturnType<typeof vi.fn>
  dispose: ReturnType<typeof vi.fn>
  triggerContextState: (state: WebGLContextState) => void
  triggerManualOrbit: () => void
  triggerSelectStrip: (id: string) => void
}

function mockControllerCreate(): MockController {
  let onContextStateChange: ((state: WebGLContextState) => void) | undefined
  let onManualOrbit: (() => void) | undefined
  let onSelectStrip: ((id: string) => void) | undefined

  const controller: MockController = {
    setLayout: vi.fn(),
    setTheme: vi.fn(),
    applyPreset: vi.fn(),
    resetView: vi.fn(),
    orbitBy: vi.fn(),
    zoomBy: vi.fn(),
    dispose: vi.fn(),
    triggerContextState: (state) => onContextStateChange?.(state),
    triggerManualOrbit: () => onManualOrbit?.(),
    triggerSelectStrip: (id) => onSelectStrip?.(id),
  }

  vi.spyOn(BoardSceneController, 'create').mockImplementation((_canvas, options) => {
    onContextStateChange = options?.onContextStateChange
    onManualOrbit = options?.onManualOrbit
    onSelectStrip = options?.onSelectStrip
    return {
      ok: true,
      controller: controller as unknown as BoardSceneController,
    }
  })

  return controller
}

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
    cb(0)
    return 1
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('BoardEditorPage 2D | 3D view toggle', () => {
  it('renders 2D BoardCanvas by default with 2D pressed and 3D unpressed', () => {
    seedBoard()
    openEditor()

    const viewGroup = screen.getByRole('group', { name: 'View' })
    expect(within(viewGroup).getByRole('button', { name: '2D' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(viewGroup).getByRole('button', { name: '3D' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('list', { name: 'Board strips' })).toBeInTheDocument()
  })

  it('switches to 3D and back with polite announcements and no duplicate announcement on re-click', async () => {
    seedBoard()
    mockControllerCreate()
    const { user } = openEditor()

    const liveStatus = () => document.querySelector('[role="status"][aria-live="polite"]')?.textContent ?? ''

    await user.click(screen.getByRole('button', { name: '2D' }))
    expect(liveStatus()).toBe('')

    await user.click(screen.getByRole('button', { name: '3D' }))
    await screen.findByRole('region', { name: '3D board preview' })
    expect(screen.getByRole('button', { name: '3D' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '2D' })).toHaveAttribute('aria-pressed', 'false')
    expect(liveStatus()).toBe('Switched to 3D board preview.')

    // Re-clicking active 3D does not duplicate announcement.
    await user.click(screen.getByRole('button', { name: '3D' }))
    expect(liveStatus()).toBe('Switched to 3D board preview.')

    await user.click(screen.getByRole('button', { name: '2D' }))
    expect(screen.getByRole('list', { name: 'Board strips' })).toBeInTheDocument()
    expect(liveStatus()).toBe('Switched to 2D board editor.')
  })

  it('places 2D and 3D in toolbar Row A on coarse phones while keeping exact 6 buttons in Row B', () => {
    const originalMatchMedia = window.matchMedia
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === '(pointer: coarse) and (max-width: 40rem)',
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))

    try {
      seedBoard()
      openEditor()

      const rowA = document.querySelector<HTMLElement>('.editor__toolbar-row--view')!
      const rowB = document.querySelector<HTMLElement>('.editor__toolbar-row--actions')!

      expect(within(rowA).getByRole('button', { name: '2D' })).toBeInTheDocument()
      expect(within(rowA).getByRole('button', { name: '3D' })).toBeInTheDocument()

      const rowBButtons = within(rowB).getAllByRole('button')
      expect(rowBButtons).toHaveLength(6)
      expect(rowBButtons.map((btn) => btn.getAttribute('aria-label') || btn.textContent?.trim())).toEqual([
        'Undo',
        'Redo',
        'Symmetry',
        'Add strip',
        'Rename board',
        'Designs',
      ])
    } finally {
      window.matchMedia = originalMatchMedia
    }
  })
})

describe('Board3DViewport fallbacks and interactions', () => {
  it('shows WebGL-unavailable warning with axonometric SVG and restores focus to 2D button', async () => {
    seedBoard()
    vi.spyOn(BoardSceneController, 'create').mockReturnValue({ ok: false, reason: 'webgl-unavailable' })
    const { user } = openEditor()

    await user.click(screen.getByRole('button', { name: '3D' }))
    expect(await screen.findByText('3D preview is not available in this browser. Your board design is safe — continue editing in 2D.')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Axonometric drawing of the cutting board strips' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Return to 2D board' }))
    expect(screen.getByRole('list', { name: 'Board strips' })).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '2D' })).toHaveFocus()
    })
  })

  it('shows offline chunk error boundary alert with axonometric SVG and Reload page, and shows accurate message for non-network render errors', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const onReturnTo2D = vi.fn()
    const design = seedBoard()
    const user = userEvent.setup()

    function ThrowingChunkChild(): ReactNode {
      throw new Error('ChunkLoadError: failed offline')
    }

    const { unmount } = render(
      <Board3DErrorBoundary design={design} onReturnTo2D={onReturnTo2D}>
        <ThrowingChunkChild />
      </Board3DErrorBoundary>,
      { wrapper: makeWrapper() },
    )

    expect(screen.getByText('3D preview could not be loaded while offline. Your board design is safe.')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Axonometric drawing of the cutting board strips' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reload page' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Return to 2D board' }))
    expect(onReturnTo2D).toHaveBeenCalledTimes(1)
    unmount()

    function ThrowingRenderChild(): ReactNode {
      throw new Error('Unexpected null reference in viewport')
    }

    render(
      <Board3DErrorBoundary design={design} onReturnTo2D={onReturnTo2D}>
        <ThrowingRenderChild />
      </Board3DErrorBoundary>,
      { wrapper: makeWrapper() },
    )

    expect(screen.getByText('3D preview encountered an error. Your board design is safe — continue editing in 2D.')).toBeInTheDocument()
    expect(screen.queryByText(/while offline/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reload page' })).not.toBeInTheDocument()
    consoleSpy.mockRestore()
  })

  it.each([
    'Importing a module script failed.',
    'Unable to preload CSS for /assets/foo.css',
  ])('treats "%s" as a chunk-load error with a Reload page button', (message) => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const onReturnTo2D = vi.fn()
    const design = seedBoard()

    function ThrowingChild(): ReactNode {
      throw new Error(message)
    }

    render(
      <Board3DErrorBoundary design={design} onReturnTo2D={onReturnTo2D}>
        <ThrowingChild />
      </Board3DErrorBoundary>,
      { wrapper: makeWrapper() },
    )

    expect(screen.getByText('3D preview could not be loaded while offline. Your board design is safe.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reload page' })).toBeInTheDocument()
    consoleSpy.mockRestore()
  })

  it('retries with a fresh lazy() import after a failed chunk load when returning to 2D and switching back to 3D', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    seedBoard()
    mockControllerCreate()
    const loadSpy = vi
      .spyOn(board3DViewportLoader, 'load')
      .mockRejectedValueOnce(new Error('Failed to fetch dynamically imported module'))
      .mockResolvedValueOnce({ default: Board3DViewport, BoardAxonometricSvg: () => null, CONTEXT_LOSS_TIMEOUT_MS })

    const { user } = openEditor()
    await user.click(screen.getByRole('button', { name: '3D' }))
    expect(await screen.findByText('3D preview could not be loaded while offline. Your board design is safe.')).toBeInTheDocument()
    expect(loadSpy).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Return to 2D board' }))
    await user.click(screen.getByRole('button', { name: '3D' }))
    await screen.findByRole('region', { name: '3D board preview' })
    expect(loadSpy).toHaveBeenCalledTimes(2)
    consoleSpy.mockRestore()
  })

  it('reserves the full toolbar and hint footprint in Board3DLoadingPanel to prevent layout shift', () => {
    render(<Board3DLoadingPanel />, { wrapper: makeWrapper() })

    expect(document.querySelector('.board-3d.board-3d--loading')).toBeInTheDocument()
    expect(document.querySelector('.board-3d__stage.board-3d__loading')).toBeInTheDocument()
    expect(document.querySelector('.board-3d__toolbar')).toBeInTheDocument()
    expect(document.querySelector('.board-3d__hint')).toBeInTheDocument()
    const presetGroup = screen.getByRole('group', { name: '3D camera views' })
    const buttons = within(presetGroup).getAllByRole('button')
    expect(buttons.map((b) => b.textContent?.trim())).toEqual(['3/4 Bench', 'Top', 'End', 'Side', 'Reset'])
    for (const btn of buttons) {
      expect(btn).toBeDisabled()
    }
  })

  it('announces strip selection politely when a strip is selected in 3D', async () => {
    const design = seedBoard()
    const controller = mockControllerCreate()
    openEditor()
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: '3D' }))
    await screen.findByRole('region', { name: '3D board preview' })

    const targetStrip = design.strips[0]!
    act(() => {
      controller.triggerSelectStrip(targetStrip.id)
    })

    const liveStatus = document.querySelector('[role="status"][aria-live="polite"]')?.textContent ?? ''
    expect(liveStatus).toMatch(/^Selected strip #1 \(.+\)\.$/)
  })

  it('dispatches orbit, zoom, preset, reset, and undo keyboard shortcuts to controller', () => {
    const design = seedBoard()
    const controller = mockControllerCreate()
    const onUndo = vi.fn()
    const onRedo = vi.fn()
    const onAnnounce = vi.fn()

    render(
      <Board3DViewport
        design={design}
        designId={design.id}
        selectedId={design.strips[0]?.id ?? null}
        invalidStripIds={new Set()}
        onSelect={vi.fn()}
        onAddStrip={vi.fn()}
        onUndo={onUndo}
        onRedo={onRedo}
        onAnnounce={onAnnounce}
        onReturnTo2D={vi.fn()}
      />,
      { wrapper: makeWrapper() },
    )

    const stage = screen.getByRole('region', { name: '3D board preview' })
    fireEvent.keyDown(stage, { key: 'ArrowRight' })
    expect(controller.orbitBy).toHaveBeenCalledWith((15 * Math.PI) / 180, 0)

    fireEvent.keyDown(stage, { key: '+' })
    expect(controller.zoomBy).toHaveBeenCalledWith(1 / 1.15)

    fireEvent.keyDown(stage, { key: '2' })
    expect(controller.applyPreset).toHaveBeenCalledWith('top')
    expect(onAnnounce).toHaveBeenCalledWith('Camera view set to Top.')

    fireEvent.keyDown(stage, { key: '0' })
    expect(controller.resetView).toHaveBeenCalledTimes(1)
    expect(onAnnounce).toHaveBeenCalledWith('Camera view reset to 3/4 Bench.')

    fireEvent.keyDown(stage, { key: 'z', ctrlKey: true })
    expect(onUndo).toHaveBeenCalledTimes(1)
  })

  it('shows empty-board state with Add strip CTA and disables camera preset buttons', async () => {
    seedBoard(0)
    mockControllerCreate()
    const { user } = openEditor()

    await user.click(screen.getByRole('button', { name: '3D' }))
    const stage = await screen.findByRole('region', { name: '3D board preview' })
    expect(within(stage).getByText('No strips on this board yet.')).toBeInTheDocument()

    const presetGroup = screen.getByRole('group', { name: '3D camera views' })
    for (const btn of within(presetGroup).getAllByRole('button')) {
      expect(btn).toBeDisabled()
    }

    await user.click(within(stage).getByRole('button', { name: 'Add strip' }))
    expect(within(stage).queryByText('No strips on this board yet.')).not.toBeInTheDocument()
    for (const btn of within(presetGroup).getAllByRole('button')) {
      expect(btn).not.toBeDisabled()
    }
    await waitFor(() => {
      expect(stage).toHaveFocus()
    })
  })

  it('does not call setLayout on unrelated page re-renders and forwards updated width on live StripInspector edits', async () => {
    seedBoard()
    const controller = mockControllerCreate()
    const { user } = openEditor()

    await user.click(screen.getByRole('button', { name: '3D' }))
    await screen.findByRole('region', { name: '3D board preview' })
    const initialCalls = controller.setLayout.mock.calls.length

    // Opening and closing Designs modal is an unrelated page state change.
    await user.click(screen.getByRole('button', { name: 'Designs' }))
    await user.keyboard('{Escape}')
    expect(controller.setLayout.mock.calls.length).toBe(initialCalls)

    const widthInput = screen.getByRole('textbox', { name: 'Width' })
    await user.clear(widthInput)
    await user.type(widthInput, '2{Enter}')

    expect(controller.setLayout.mock.calls.length).toBeGreaterThan(initialCalls)
    const lastLayout = controller.setLayout.mock.calls.at(-1)![1] as { elements: Array<{ sizeMm: { z: number } }> }
    // 2 inches = 50.8 mm
    expect(lastLayout.elements[0]!.sizeMm.z).toBeCloseTo(50.8, 1)
  })

  it('shows restoring overlay on recoverable webglcontextlost and auto-clears on webglcontextrestored', () => {
    const design = seedBoard()
    const controller = mockControllerCreate()

    render(
      <Board3DViewport
        design={design}
        designId={design.id}
        selectedId={design.strips[0]?.id ?? null}
        invalidStripIds={new Set()}
        onSelect={vi.fn()}
        onAddStrip={vi.fn()}
        onUndo={vi.fn()}
        onRedo={vi.fn()}
        onAnnounce={vi.fn()}
        onReturnTo2D={vi.fn()}
      />,
      { wrapper: makeWrapper() },
    )

    act(() => {
      controller.triggerContextState('lost')
    })
    expect(screen.getByText('Restoring 3D preview…')).toBeInTheDocument()

    act(() => {
      controller.triggerContextState('restored')
    })
    expect(screen.queryByText('Restoring 3D preview…')).not.toBeInTheDocument()
  })

  it('falls back to the WebGL-unavailable alert with axonometric SVG if context loss is never restored', () => {
    vi.useFakeTimers()
    try {
      const design = seedBoard()
      const controller = mockControllerCreate()

      render(
        <Board3DViewport
          design={design}
          designId={design.id}
          selectedId={design.strips[0]?.id ?? null}
          invalidStripIds={new Set()}
          onSelect={vi.fn()}
          onAddStrip={vi.fn()}
          onUndo={vi.fn()}
          onRedo={vi.fn()}
          onAnnounce={vi.fn()}
          onReturnTo2D={vi.fn()}
        />,
        { wrapper: makeWrapper() },
      )

      act(() => {
        controller.triggerContextState('lost')
      })
      expect(screen.getByText('Restoring 3D preview…')).toBeInTheDocument()

      act(() => {
        vi.advanceTimersByTime(CONTEXT_LOSS_TIMEOUT_MS)
      })
      expect(screen.getByText('3D preview is not available in this browser. Your board design is safe — continue editing in 2D.')).toBeInTheDocument()
      expect(screen.getByRole('img', { name: 'Axonometric drawing of the cutting board strips' })).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('disposes the controller, stops calling setLayout, and moves focus to Return to 2D board after context-loss timeout', () => {
    vi.useFakeTimers()
    try {
      const design = seedBoard()
      const controller = mockControllerCreate()

      const { rerender } = render(
        <Board3DViewport
          design={design}
          designId={design.id}
          selectedId={design.strips[0]?.id ?? null}
          invalidStripIds={new Set()}
          onSelect={vi.fn()}
          onAddStrip={vi.fn()}
          onUndo={vi.fn()}
          onRedo={vi.fn()}
          onAnnounce={vi.fn()}
          onReturnTo2D={vi.fn()}
        />,
        { wrapper: makeWrapper() },
      )

      const stage = screen.getByRole('region', { name: '3D board preview' })
      stage.focus()
      expect(stage).toHaveFocus()

      act(() => {
        controller.triggerContextState('lost')
      })

      act(() => {
        vi.advanceTimersByTime(CONTEXT_LOSS_TIMEOUT_MS)
      })

      expect(controller.dispose).toHaveBeenCalledTimes(1)
      expect(screen.getByRole('button', { name: 'Return to 2D board' })).toHaveFocus()

      controller.setLayout.mockClear()
      const updatedDesign = {
        ...design,
        strips: design.strips.map((s, i) => (i === 0 ? { ...s, widthUm: s.widthUm + 10_000 } : s)),
      }
      rerender(
        <Board3DViewport
          design={updatedDesign}
          designId={updatedDesign.id}
          selectedId={updatedDesign.strips[0]?.id ?? null}
          invalidStripIds={new Set()}
          onSelect={vi.fn()}
          onAddStrip={vi.fn()}
          onUndo={vi.fn()}
          onRedo={vi.fn()}
          onAnnounce={vi.fn()}
          onReturnTo2D={vi.fn()}
        />,
      )
      expect(controller.setLayout).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('restores focus to Return to 2D board when context-loss times out with focus on a preset button', () => {
    vi.useFakeTimers()
    try {
      const design = seedBoard()
      const controller = mockControllerCreate()

      render(
        <Board3DViewport
          design={design}
          designId={design.id}
          selectedId={design.strips[0]?.id ?? null}
          invalidStripIds={new Set()}
          onSelect={vi.fn()}
          onAddStrip={vi.fn()}
          onUndo={vi.fn()}
          onRedo={vi.fn()}
          onAnnounce={vi.fn()}
          onReturnTo2D={vi.fn()}
        />,
        { wrapper: makeWrapper() },
      )

      const topButton = screen.getByRole('button', { name: 'Top' })
      topButton.focus()
      expect(topButton).toHaveFocus()

      act(() => {
        controller.triggerContextState('lost')
      })

      act(() => {
        vi.advanceTimersByTime(CONTEXT_LOSS_TIMEOUT_MS)
      })

      expect(controller.dispose).toHaveBeenCalledTimes(1)
      expect(screen.getByRole('button', { name: 'Return to 2D board' })).toHaveFocus()
    } finally {
      vi.useRealTimers()
    }
  })
})
