// Undo and redo for one design. A drag previews live and becomes a single step when it is committed.

export const HISTORY_LIMIT = 50

export type History<T> = {
  past: T[]
  /** What is on screen, including a live preview. */
  present: T
  future: T[]
  /** The state before the preview in progress, or null when there is none. */
  origin: T | null
}

export function createHistory<T>(present: T): History<T> {
  return { past: [], present, future: [], origin: null }
}

// Snapshots are plain data built by spreading the previous one, so key order is stable.
const isSame = <T>(a: T, b: T) => JSON.stringify(a) === JSON.stringify(b)

const withStep = <T>(past: T[], step: T) => [...past, step].slice(-HISTORY_LIMIT)

export function replacePresent<T>(history: History<T>, next: T): History<T> {
  return { ...history, present: next, origin: history.origin ?? history.present }
}

export function commitPreview<T>(history: History<T>): History<T> {
  const { past, present, origin } = history
  if (origin === null) return history
  if (isSame(origin, present)) return { ...history, present: origin, origin: null }
  return { past: withStep(past, origin), present, future: [], origin: null }
}

export function cancelPreview<T>(history: History<T>): History<T> {
  return history.origin === null ? history : { ...history, present: history.origin, origin: null }
}

export function pushSnapshot<T>(history: History<T>, next: T): History<T> {
  const committed = commitPreview(history)
  if (isSame(committed.present, next)) return committed
  return { past: withStep(committed.past, committed.present), present: next, future: [], origin: null }
}

export function undo<T>(history: History<T>): History<T> {
  const committed = commitPreview(history)
  const previous = committed.past.at(-1)
  if (previous === undefined) return committed
  return { past: committed.past.slice(0, -1), present: previous, future: [committed.present, ...committed.future], origin: null }
}

export function redo<T>(history: History<T>): History<T> {
  const committed = commitPreview(history)
  const [next, ...future] = committed.future
  if (next === undefined) return committed
  return { past: withStep(committed.past, committed.present), present: next, future, origin: null }
}
