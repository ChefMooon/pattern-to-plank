// The open design, its undo history and the saved designs on this device.
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createBlankDesign, EXAMPLE_BOARDS } from '@/domain/cutting-board/examples'
import { cancelPreview, commitPreview, createHistory, pushSnapshot, redo, replacePresent, undo, type History } from '@/domain/cutting-board/history'
import { generateBoardRecipe } from '@/domain/cutting-board/recipe'
import type { CuttingBoardDesignV1, UnitSystem } from '@/domain/cutting-board/types'
import type { ValidationIssue } from '@/domain/cutting-board/validation'
import { createId } from '@/domain/shared/id'
import {
  loadLibrary,
  mergeImportedDesign,
  mergeLibrary,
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
  /** The open design was deleted in another tab. It stays open, and the next change saves it again. */
  deletedElsewhere: boolean
}

const emptyLibrary = (): DesignLibrary => ({ schemaVersion: 1, activeDesignId: null, designs: [] })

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
  const library = loaded.status === 'ok' ? loaded.library : emptyLibrary()
  const active = library.designs.find((design) => design.id === library.activeDesignId) ?? library.designs[0] ?? defaultDesign()
  return {
    library,
    history: createHistory(active),
    recovery: loaded.status === 'corrupt' || loaded.status === 'newer-version' ? loaded : null,
    saveError: null,
    announcement: '',
    deletedElsewhere: false,
  }
}

function upsert(library: DesignLibrary, design: Design): DesignLibrary {
  const saved = library.designs.some((existing) => existing.id === design.id)
  const designs = saved ? library.designs.map((existing) => (existing.id === design.id ? design : existing)) : [...library.designs, design]
  return { ...library, activeDesignId: design.id, designs }
}

const committedDesign = ({ present, origin }: History<Design>) => origin ?? present

const recipes = new WeakMap<Design, ReturnType<typeof generateBoardRecipe>>()

/** Designs are never changed in place, so each one needs its recipe worked out only once. */
function recipeFor(design: Design) {
  const recipe = recipes.get(design) ?? generateBoardRecipe(design)
  recipes.set(design, recipe)
  return recipe
}

/**
 * Text for a live region. A region is only read out when its text changes, so a message that repeats
 * the last one differs from it by an invisible character.
 */
// eslint-disable-next-line react-refresh/only-export-components
export const repeatable = (previous: string, message: string) => (message && message === previous ? `${message}\u200B` : message)

/** Identifies a validation problem by code, species, and (for per-strip errors) strip id, never message text. */
function problemKey(issue: ValidationIssue, grain: Design['grain']): string {
  const perStrip =
    (issue.code === 'invalid-dimension' && issue.stripIds?.length === 1) ||
    (issue.code === 'stock-thickness' && grain === 'edge') ||
    (issue.code === 'strip-too-wide' && grain === 'face')
  const strip = perStrip ? (issue.stripIds?.[0] ?? '') : ''
  return `${issue.code}:${issue.speciesId ?? ''}:${strip}`
}

/** `after` with a message for the live region, which also reports buildability changes and new problems. */
function say(before: BoardState, after: BoardState, message: string): BoardState {
  const was = committedDesign(before.history)
  const now = committedDesign(after.history)
  let text = message
  if (was !== now && was.id === now.id) {
    const previous = recipeFor(was)
    const current = recipeFor(now)
    if (!current.buildable && previous.buildable) {
      const [first, ...rest] = current.errors
      const more = rest.length === 0 ? '' : ` ${rest.length} more ${rest.length === 1 ? 'problem' : 'problems'}.`
      text = `${message} Board cannot be built yet. ${first!.message}${more}`.trim()
    } else if (current.buildable && !previous.buildable) {
      text = `${message} Board is buildable again.`.trim()
    } else if (!current.buildable && !previous.buildable) {
      const previousKeys = new Set(previous.errors.map((issue) => problemKey(issue, was.grain)))
      const added = current.errors.find((issue) => !previousKeys.has(problemKey(issue, now.grain)))
      if (added) text = `${message} New problem: ${added.message}`.trim()
    }
  }
  return { ...after, announcement: repeatable(before.announcement, text) }
}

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
  return { ...state, history: createHistory(design), library: { ...library, activeDesignId: saved ? design.id : null }, deletedElsewhere: false }
}

/** Adds a copy or an import, and opens it when the design on screen is not a saved one. */
function add(state: BoardState, design: Design, library: DesignLibrary): BoardState {
  const activeIsSaved = library.designs.some((existing) => existing.id === state.history.present.id)
  return activeIsSaved || state.deletedElsewhere ? { ...state, library } : open(state, design, library)
}

/** A design without its time stamp, as text that does not depend on the order of its keys. */
const contentOf = (design: Design) =>
  JSON.stringify({ ...design, updatedAt: '' }, (_key, value: unknown) =>
    value !== null && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value,
  )

/**
 * Shows what another tab saved about the open design. A newer version replaces it and its undo history.
 * A design that was never saved gives way to the saved ones.
 */
function adopt(state: BoardState): BoardState {
  const current = committedDesign(state.history)
  const saved = state.library.designs.find((design) => design.id === current.id)
  if (saved) {
    if (contentOf(saved) === contentOf(current)) return state.deletedElsewhere ? { ...state, deletedElsewhere: false } : state
    return open(state, saved)
  }
  const first = state.library.designs[0]
  return first && !state.deletedElsewhere ? open(state, first) : state
}

function createBoardStore(storage: Storage) {
  const readRaw = () => {
    try {
      return storage.getItem(STORAGE_KEY)
    } catch {
      return undefined
    }
  }
  /** The stored text the library was last read from or written as. */
  let seen = readRaw()
  let state = openSession(storage)
  const listeners = new Set<() => void>()
  /** Changes made here that are not on the device yet, kept over whatever is read from it. */
  const unsaved = new Map<string, Design | null>()
  /** Set during a drag, so the board does not change under the pointer. */
  let held = false

  /** The library as it is on the device now, with this tab's unsaved changes. */
  function latest(library: DesignLibrary, activeDesignId: string | null): DesignLibrary | null {
    const loaded = loadLibrary(storage)
    // Data that cannot be read is left alone; saving reports it.
    if (loaded.status !== 'ok' && loaded.status !== 'empty') return null
    return mergeLibrary(loaded.status === 'ok' ? loaded.library : { ...library, designs: [] }, unsaved, activeDesignId)
  }

  function sync(current: BoardState): BoardState {
    if (current.recovery) return current
    let next = current
    const raw = readRaw()
    if (raw !== seen) {
      const library = latest(current.library, current.library.activeDesignId)
      if (library) {
        seen = raw
        const { id } = committedDesign(current.history)
        const has = (designs: Design[]) => designs.some((design) => design.id === id)
        const deletedElsewhere = !has(library.designs) && (current.deletedElsewhere || has(current.library.designs))
        next = { ...current, library, deletedElsewhere }
      }
    }
    return held || next.history.origin ? next : adopt(next)
  }

  function recordChanges(before: DesignLibrary, after: DesignLibrary) {
    const previous = new Map(before.designs.map((design) => [design.id, design]))
    for (const design of after.designs) {
      if (previous.get(design.id) !== design) unsaved.set(design.id, design)
      previous.delete(design.id)
    }
    for (const id of previous.keys()) unsaved.set(id, null)
  }

  // Saving happens here, in the action that made the change, so mounting never writes. Each change
  // is made to what is on the device now, so designs saved by other tabs are kept.
  function apply(change: (current: BoardState) => BoardState) {
    const current = sync(state)
    let next = change(current)
    if (next === state) return
    if (next.library !== current.library && !next.recovery) {
      recordChanges(current.library, next.library)
      const result = saveLibrary(storage, next.library)
      if (result.ok) {
        unsaved.clear()
        seen = readRaw()
        const { id } = committedDesign(next.history)
        next = { ...next, saveError: null, deletedElsewhere: next.deletedElsewhere && !next.library.designs.some((design) => design.id === id) }
      } else {
        next = { ...next, saveError: result.error }
      }
    }
    state = next
    listeners.forEach((listener) => listener())
  }

  /** Takes in what other tabs saved. */
  const refresh = () => apply((current) => current)

  const find = (id: string) => (state.history.present.id === id ? committedDesign(state.history) : state.library.designs.find((design) => design.id === id))

  const create = (design: Design) =>
    apply((current) => say(current, open(current, design, upsert(current.library, design)), `Created ${design.name}.`))

  /** A stale edit for a design that is no longer open is ignored. */
  const edit = (next: Design, change: typeof pushSnapshot<Design>, message = '') =>
    apply((current) => {
      if (next.id !== current.history.present.id) return current
      const edited = withHistory(current, change(current.history, next))
      return message ? say(current, edited, message) : edited
    })

  const step = (change: typeof undo<Design>, message: string) =>
    apply((current) => {
      const next = withHistory(current, change(current.history))
      return next === current ? current : say(current, next, message)
    })

  const actions = {
    /** `message` is read out by screen readers. */
    updateDesign: (next: Design, message?: string) => edit(next, pushSnapshot, message),
    /** Live drag preview. Nothing is saved until commitPreview. */
    previewChange: (next: Design) => edit(next, replacePresent),
    commitPreview: (message = '') =>
      apply((current) => {
        const next = withHistory(current, commitPreview(current.history))
        return message ? say(current, next, message) : next
      }),
    cancelPreview: () => apply((current) => withHistory(current, cancelPreview(current.history))),
    undo: () => step(undo, 'Undid the last change.'),
    redo: () => step(redo, 'Redid the change.'),
    announce: (message: string) => apply((current) => say(current, current, message)),
    refresh,
    holdSync() {
      held = true
    },
    releaseSync() {
      held = false
      refresh()
    },

    createFromExample: (exampleId: (typeof EXAMPLE_BOARDS)[number]['id'], unit?: UnitSystem) => {
      const example = EXAMPLE_BOARDS.find((item) => item.id === exampleId)!.create()
      create(unit ? { ...example, unit } : example)
    },
    createBlank: (unit: UnitSystem) => create(createBlankDesign(unit)),

    switchDesign(id: string) {
      refresh()
      const design = state.library.designs.find((existing) => existing.id === id)
      if (!design || id === state.history.present.id) return
      apply((current) => say(current, open(current, design), `Opened ${design.name}.`))
    },

    renameDesign(id: string, name: string) {
      refresh()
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
        return say(current, next, `Renamed to ${trimmed}.`)
      })
    },

    duplicateDesign(id: string) {
      refresh()
      const design = find(id)
      if (!design) return
      const copy = { ...structuredClone(design), id: createId(), name: `${design.name} (copy)`, updatedAt: new Date().toISOString() }
      apply((current) => say(current, add(current, copy, { ...current.library, designs: [...current.library.designs, copy] }), `Duplicated ${design.name}.`))
    },

    deleteDesign(id: string) {
      refresh()
      const design = state.library.designs.find((existing) => existing.id === id)
      if (!design) return
      apply((current) => {
        const library = { ...current.library, designs: current.library.designs.filter((existing) => existing.id !== id) }
        const next = id === current.history.present.id ? open(current, library.designs[0] ?? defaultDesign(), library) : { ...current, library }
        return say(current, next, `Deleted ${design.name}.`)
      })
    },

    /** The file text for a design, or null when there is no such design. */
    exportDesign(id: string): string | null {
      refresh()
      const design = find(id)
      if (!design) return null
      apply((current) => say(current, current, `Exported ${design.name}.`))
      return serializeDesignExport(design)
    },

    importDesign(jsonText: string): ImportResult {
      const parsed = parseDesignImport(jsonText)
      if (!parsed.ok) {
        apply((current) => say(current, current, parsed.error))
        return parsed
      }
      let imported = parsed.design
      apply((current) => {
        const merged = mergeImportedDesign(current.library, parsed.design)
        imported = merged.design
        return say(current, add(current, merged.design, merged.library), `Imported ${merged.design.name}.`)
      })
      return { ok: true, design: imported }
    },

    /** Removes the unreadable data. The caller must have confirmed this with the user. */
    resetStorage() {
      if (!state.recovery) return
      let status: ReturnType<typeof loadLibrary>['status']
      try {
        // Another tab may have reset already and saved designs since.
        status = loadLibrary(storage).status
        if (status === 'corrupt' || status === 'newer-version') storage.removeItem(STORAGE_KEY)
      } catch {
        apply((current) => ({ ...current, saveError: 'Saved data could not be reset on this device.' }))
        return
      }
      const announcement = 'Saved data was reset.'
      // With nothing to add to data that is readable again, that data is shown as it is.
      if (status === 'ok' && state.library.designs.length === 0) {
        seen = readRaw()
        state = { ...openSession(storage), announcement }
        listeners.forEach((listener) => listener())
        return
      }
      for (const design of state.library.designs) unsaved.set(design.id, design)
      // A new library object makes apply save what was made during the temporary session.
      apply((current) => adopt({ ...current, recovery: null, library: latest(current.library, current.library.activeDesignId) ?? { ...current.library }, announcement }))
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
  deletedElsewhere: boolean
  /** Session-only unit picked before any design is saved. */
  startUnit: UnitSystem
  setStartUnit: (unit: UnitSystem, message: string) => void
  /** Set once the user chooses to continue without overwriting unreadable saved data. */
  temporary: boolean
  startTemporary: () => void
}

const BoardStoreContext = createContext<BoardStoreValue | null>(null)

export function BoardStoreProvider({ children }: { children: ReactNode }) {
  const [store] = useState(() => createBoardStore(deviceStorage()))
  const [startUnit, setStartUnitState] = useState<UnitSystem>(() => {
    const { library, history } = store.getState()
    return library.designs.find((design) => design.id === history.present.id)?.unit ?? 'in'
  })
  const [temporary, setTemporary] = useState(false)
  const { library, history, recovery, saveError, announcement, deletedElsewhere } = useSyncExternalStore(store.subscribe, store.getState)

  const setStartUnit = (unit: UnitSystem, message: string) => {
    if (unit === startUnit) return
    setStartUnitState(unit)
    store.actions.announce(message)
  }

  const startTemporary = () => setTemporary(true)

  // The browser sends this when another tab writes. A null key means all storage was cleared.
  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key === STORAGE_KEY || event.key === null) store.actions.refresh()
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [store])
  const previewDesign = history.present
  const recipe = recipeFor(previewDesign)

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
        deletedElsewhere,
        startUnit,
        setStartUnit,
        temporary,
        startTemporary,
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
