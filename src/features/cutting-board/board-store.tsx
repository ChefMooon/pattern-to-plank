// The open design, its undo history and the saved designs on this device.
import { createContext, useContext, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createBlankDesign, EXAMPLE_BOARDS } from '@/domain/cutting-board/examples'
import { cancelPreview, commitPreview, createHistory, pushSnapshot, redo, replacePresent, undo, type History } from '@/domain/cutting-board/history'
import { generateBoardRecipe } from '@/domain/cutting-board/recipe'
import type { CuttingBoardDesignV1, UnitSystem } from '@/domain/cutting-board/types'
import { createId } from '@/domain/shared/id'
import {
  loadLibrary,
  mergeImportedDesign,
  parseDesignImport,
  saveLibrary,
  serializeDesignExport,
  STORAGE_KEY,
  type DesignLibrary,
  type ImportResult,
  type LockedLibrary,
} from '@/domain/shared/storage'

type Design = CuttingBoardDesignV1

type BoardState = {
  library: DesignLibrary
  history: History<Design>
  /** Set while the data on the device cannot be read; nothing is saved until it is reset. */
  recovery: LockedLibrary | null
  saveError: string | null
  announcement: string
}

function deviceStorage(): Storage {
  try {
    return window.localStorage
  } catch {
    // Blocked storage throws on access. Every call then throws, which locks saving.
    const blocked = () => {
      throw new Error('Storage is not available.')
    }
    return { length: 0, clear: blocked, getItem: blocked, key: blocked, removeItem: blocked, setItem: blocked }
  }
}

const defaultDesign = () => EXAMPLE_BOARDS[0].create()

/** Reading never writes: an empty device opens the default example without saving it. */
function openSession(storage: Storage): BoardState {
  const loaded = loadLibrary(storage)
  const library: DesignLibrary = loaded.status === 'ok' ? loaded.library : { schemaVersion: 1, activeDesignId: null, designs: [] }
  const active = library.designs.find((design) => design.id === library.activeDesignId) ?? library.designs[0] ?? defaultDesign()
  return {
    library,
    history: createHistory(active),
    recovery: loaded.status === 'corrupt' || loaded.status === 'newer-version' ? loaded : null,
    saveError: null,
    announcement: '',
  }
}

function upsert(library: DesignLibrary, design: Design): DesignLibrary {
  const saved = library.designs.some((existing) => existing.id === design.id)
  const designs = saved ? library.designs.map((existing) => (existing.id === design.id ? design : existing)) : [...library.designs, design]
  return { ...library, activeDesignId: design.id, designs }
}

const committedDesign = ({ present, origin }: History<Design>) => origin ?? present

/** Applies a history change, and puts the design in the library when its committed state changed. */
function withHistory(state: BoardState, history: History<Design>): BoardState {
  if (history === state.history) return state
  const committed = committedDesign(history)
  if (committed === committedDesign(state.history)) return { ...state, history }

  const stamped = { ...committed, updatedAt: new Date().toISOString() }
  return {
    ...state,
    history: history.origin ? { ...history, origin: stamped } : { ...history, present: stamped },
    library: upsert(state.library, stamped),
  }
}

function open(state: BoardState, design: Design, library = state.library): BoardState {
  const saved = library.designs.some((existing) => existing.id === design.id)
  return { ...state, history: createHistory(design), library: { ...library, activeDesignId: saved ? design.id : null } }
}

/** Adds a copy or an import, and opens it when the design on screen is not a saved one. */
function add(state: BoardState, design: Design, library: DesignLibrary): BoardState {
  const activeIsSaved = library.designs.some((existing) => existing.id === state.history.present.id)
  return activeIsSaved ? { ...state, library } : open(state, design, library)
}

function createBoardStore(storage: Storage) {
  let state = openSession(storage)
  const listeners = new Set<() => void>()

  // Saving happens here, in the action that made the change, so mounting never writes.
  function apply(change: (current: BoardState) => BoardState) {
    let next = change(state)
    if (next === state) return
    if (next.library !== state.library && !next.recovery) {
      const result = saveLibrary(storage, next.library)
      next = result.ok ? { ...next, saveError: null } : { ...next, saveError: result.error, announcement: result.error }
    }
    state = next
    listeners.forEach((listener) => listener())
  }

  const find = (id: string) => (state.history.present.id === id ? committedDesign(state.history) : state.library.designs.find((design) => design.id === id))

  const create = (design: Design) =>
    apply((current) => ({ ...open(current, design, upsert(current.library, design)), announcement: `Created ${design.name}.` }))

  /** A stale edit for a design that is no longer open is ignored. */
  const edit = (next: Design, change: typeof pushSnapshot<Design>) =>
    apply((current) => (next.id === current.history.present.id ? withHistory(current, change(current.history, next)) : current))

  const step = (change: typeof undo<Design>, message: string) =>
    apply((current) => {
      const next = withHistory(current, change(current.history))
      return next === current ? current : { ...next, announcement: message }
    })

  const actions = {
    updateDesign: (next: Design) => edit(next, pushSnapshot),
    /** Live drag preview. Nothing is saved until commitPreview. */
    previewChange: (next: Design) => edit(next, replacePresent),
    commitPreview: () => apply((current) => withHistory(current, commitPreview(current.history))),
    cancelPreview: () => apply((current) => withHistory(current, cancelPreview(current.history))),
    undo: () => step(undo, 'Undid the last change.'),
    redo: () => step(redo, 'Redid the change.'),
    announce: (announcement: string) => apply((current) => ({ ...current, announcement })),

    createFromExample: (exampleId: (typeof EXAMPLE_BOARDS)[number]['id']) => create(EXAMPLE_BOARDS.find((example) => example.id === exampleId)!.create()),
    createBlank: (unit: UnitSystem) => create(createBlankDesign(unit)),

    switchDesign(id: string) {
      const design = state.library.designs.find((existing) => existing.id === id)
      if (!design || id === state.history.present.id) return
      apply((current) => ({ ...open(current, design), announcement: `Opened ${design.name}.` }))
    },

    renameDesign(id: string, name: string) {
      const design = find(id)
      const trimmed = name.trim()
      if (!design || !trimmed) return
      const renamed = { ...design, name: trimmed }
      apply((current) => {
        const stamped = { ...renamed, updatedAt: new Date().toISOString() }
        const designs = current.library.designs.map((existing) => (existing.id === id ? stamped : existing))
        // Renaming the open design is an edit like any other, so it can be undone.
        const next = id === current.history.present.id
          ? withHistory(current, pushSnapshot(current.history, renamed))
          : { ...current, library: { ...current.library, designs } }
        return { ...next, announcement: `Renamed to ${trimmed}.` }
      })
    },

    duplicateDesign(id: string) {
      const design = find(id)
      if (!design) return
      const copy = { ...structuredClone(design), id: createId(), name: `${design.name} (copy)`, updatedAt: new Date().toISOString() }
      apply((current) => ({ ...add(current, copy, { ...current.library, designs: [...current.library.designs, copy] }), announcement: `Duplicated ${design.name}.` }))
    },

    deleteDesign(id: string) {
      const design = state.library.designs.find((existing) => existing.id === id)
      if (!design) return
      apply((current) => {
        const library = { ...current.library, designs: current.library.designs.filter((existing) => existing.id !== id) }
        const next = id === current.history.present.id ? open(current, library.designs[0] ?? defaultDesign(), library) : { ...current, library }
        return { ...next, announcement: `Deleted ${design.name}.` }
      })
    },

    /** The file text for a design, or null when there is no such design. */
    exportDesign(id: string): string | null {
      const design = find(id)
      if (!design) return null
      apply((current) => ({ ...current, announcement: `Exported ${design.name}.` }))
      return serializeDesignExport(design)
    },

    importDesign(jsonText: string): ImportResult {
      const parsed = parseDesignImport(jsonText)
      if (!parsed.ok) {
        apply((current) => ({ ...current, announcement: parsed.error }))
        return parsed
      }
      let imported = parsed.design
      apply((current) => {
        const merged = mergeImportedDesign(current.library, parsed.design)
        imported = merged.design
        return { ...add(current, merged.design, merged.library), announcement: `Imported ${merged.design.name}.` }
      })
      return { ok: true, design: imported }
    },

    /** Removes the unreadable data. The caller must have confirmed this with the user. */
    resetStorage() {
      if (!state.recovery) return
      try {
        storage.removeItem(STORAGE_KEY)
      } catch {
        apply((current) => ({ ...current, saveError: 'Saved data could not be reset on this device.' }))
        return
      }
      // A new library object makes apply save what was made during the temporary session.
      apply((current) => ({ ...current, recovery: null, library: { ...current.library }, announcement: 'Saved data was reset.' }))
    },
  }

  return {
    actions,
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
  }
}

type BoardStoreValue = ReturnType<typeof createBoardStore>['actions'] & {
  /** The open design, without any drag in progress. */
  design: Design
  /** What the board should show: the design including a drag in progress. */
  previewDesign: Design
  /** The recipe for `previewDesign`. */
  recipe: ReturnType<typeof generateBoardRecipe>
  /** Designs saved on this device. Empty until the user creates or edits one. */
  savedDesigns: Design[]
  canUndo: boolean
  canRedo: boolean
  recovery: LockedLibrary | null
  saveError: string | null
  announcement: string
}

const BoardStoreContext = createContext<BoardStoreValue | null>(null)

export function BoardStoreProvider({ children }: { children: ReactNode }) {
  const [store] = useState(() => createBoardStore(deviceStorage()))
  const { library, history, recovery, saveError, announcement } = useSyncExternalStore(store.subscribe, store.getState)
  const previewDesign = history.present
  const recipe = useMemo(() => generateBoardRecipe(previewDesign), [previewDesign])

  return (
    <BoardStoreContext.Provider
      value={{
        ...store.actions,
        design: committedDesign(history),
        previewDesign,
        recipe,
        savedDesigns: library.designs,
        canUndo: history.past.length > 0 || history.origin !== null,
        canRedo: history.future.length > 0,
        recovery,
        saveError,
        announcement,
      }}
    >
      {children}
    </BoardStoreContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useBoardStore() {
  const context = useContext(BoardStoreContext)
  if (!context) {
    throw new Error('useBoardStore must be used within a BoardStoreProvider')
  }

  return context
}
