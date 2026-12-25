// Versioned device storage and design files. Data this version cannot read is never written over.
import type { BoardStrip, CuttingBoardDesignV1 } from '../cutting-board/types'
import type { Allowances } from './allowances'
import { createId } from './id'
import { SPECIES, type SpeciesId, type SpeciesStock } from './species'

export const STORAGE_KEY = 'pattern-to-plank-designs-v1'
export const CURRENT_SCHEMA_VERSION = 1
const EXPORT_FORMAT = 'pattern-to-plank-design'

export type DesignLibrary = {
  schemaVersion: typeof CURRENT_SCHEMA_VERSION
  activeDesignId: string | null
  designs: CuttingBoardDesignV1[]
}

export type LockedLibrary =
  /** `unavailable` means the storage itself cannot be read, so nothing is known about what it holds. */
  | { status: 'corrupt'; raw: string; reason: string; unavailable?: true }
  | { status: 'newer-version'; raw: string; foundVersion: number }

export type LoadResult = { status: 'empty' } | { status: 'ok'; library: DesignLibrary } | LockedLibrary

export type SaveResult = { ok: true } | { ok: false; error: string }

export type ImportResult = { ok: true; design: CuttingBoardDesignV1 } | { ok: false; error: string }

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''
const isAmount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0
const isSize = (value: unknown): value is number => isAmount(value) && value > 0
const isSpeciesId = (value: unknown): value is SpeciesId => SPECIES.some((species) => species.id === value)

/** Every item read, or null when the value is not a list or any item is invalid. */
function readList<T>(value: unknown, read: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(value)) return null
  const items = value.map(read)
  return items.includes(null) ? null : (items as T[])
}

function readStrip(value: unknown): BoardStrip | null {
  if (!isObject(value)) return null
  const { id, speciesId, widthUm } = value
  return isText(id) && isSpeciesId(speciesId) && isSize(widthUm) ? { id, speciesId, widthUm } : null
}

function readAllowances(value: unknown): Allowances | null {
  if (!isObject(value)) return null
  const { kerfUm, jointingUm, flatteningUm, endTrimUm, offsetUm } = value
  if (!isAmount(kerfUm) || !isAmount(jointingUm) || !isAmount(flatteningUm) || !isAmount(endTrimUm) || !isAmount(offsetUm)) return null
  return { kerfUm, jointingUm, flatteningUm, endTrimUm, offsetUm }
}

function readStock(value: unknown): SpeciesStock | null {
  if (!isObject(value)) return null
  const { lengthUm, widthUm, thicknessUm, priceCents = null } = value
  if (!isSize(lengthUm) || !isSize(widthUm) || !isSize(thicknessUm) || !(priceCents === null || isAmount(priceCents))) return null
  return { lengthUm, widthUm, thicknessUm, priceCents }
}

function readStockBySpecies(value: unknown): Record<SpeciesId, SpeciesStock> | null {
  if (!isObject(value)) return null
  const entries = SPECIES.filter(({ id }) => value[id] !== undefined).map(({ id }) => [id, readStock(value[id])] as const)
  if (entries.some(([, stock]) => stock === null)) return null
  // A species may have no entry; validation reports it if the board uses that species.
  return Object.fromEntries(entries) as Record<SpeciesId, SpeciesStock>
}

/** A clean copy of a valid design, without any unknown properties. */
function readDesign(value: unknown): CuttingBoardDesignV1 | null {
  if (!isObject(value)) return null
  const { id, name, grain, unit, finishedLengthUm, finishedThicknessUm, updatedAt } = value
  const strips = readList(value['strips'], readStrip)
  const allowances = readAllowances(value['allowances'])
  const stockBySpecies = readStockBySpecies(value['stockBySpecies'])

  if (!isText(id) || !isText(name) || !isText(updatedAt)) return null
  if ((grain !== 'face' && grain !== 'edge') || (unit !== 'in' && unit !== 'mm')) return null
  if (!isSize(finishedLengthUm) || !isSize(finishedThicknessUm)) return null
  if (!strips || !allowances || !stockBySpecies) return null
  if (new Set(strips.map((strip) => strip.id)).size !== strips.length) return null

  return { id, name, grain, unit, finishedLengthUm, finishedThicknessUm, strips, allowances, stockBySpecies, updatedAt }
}

function readLibrary(value: unknown): DesignLibrary | null {
  if (!isObject(value) || value['schemaVersion'] !== CURRENT_SCHEMA_VERSION) return null
  const designs = readList(value['designs'], readDesign)
  if (!designs || new Set(designs.map((design) => design.id)).size !== designs.length) return null
  const activeDesignId = designs.find((design) => design.id === value['activeDesignId'])?.id ?? null
  return { schemaVersion: CURRENT_SCHEMA_VERSION, activeDesignId, designs }
}

const newerVersion = (value: unknown): number | null =>
  isObject(value) && typeof value['schemaVersion'] === 'number' && value['schemaVersion'] > CURRENT_SCHEMA_VERSION ? value['schemaVersion'] : null

export function loadLibrary(storage: Pick<Storage, 'getItem'>): LoadResult {
  let raw: string | null
  try {
    raw = storage.getItem(STORAGE_KEY)
  } catch {
    return { status: 'corrupt', raw: '', reason: 'Saved designs could not be read from this device.', unavailable: true }
  }
  if (raw === null) return { status: 'empty' }

  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return { status: 'corrupt', raw, reason: 'Saved designs are damaged and could not be read.' }
  }

  const foundVersion = newerVersion(value)
  if (foundVersion !== null) return { status: 'newer-version', raw, foundVersion }

  const library = readLibrary(value)
  return library ? { status: 'ok', library } : { status: 'corrupt', raw, reason: 'Saved designs are missing information or have invalid values.' }
}

export function saveLibrary(storage: Pick<Storage, 'getItem' | 'setItem'>, library: DesignLibrary): SaveResult {
  // Read first: another tab may have written data this version must not replace.
  const { status } = loadLibrary(storage)
  if (status === 'corrupt' || status === 'newer-version') {
    return { ok: false, error: 'Changes are not saved, to keep the data already on this device untouched.' }
  }
  // Writing something that cannot be loaded again would lock every saved design.
  if (!readLibrary(library)) return { ok: false, error: 'Changes are not saved because the design has an invalid value.' }

  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(library))
    return { ok: true }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof DOMException && error.name === 'QuotaExceededError'
        ? 'Storage is full, so your latest changes are not saved on this device. Export your design to keep a copy.'
        : 'Changes could not be saved on this device. Export your design to keep a copy.',
    }
  }
}

export function serializeDesignExport(design: CuttingBoardDesignV1): string {
  return JSON.stringify({ format: EXPORT_FORMAT, schemaVersion: CURRENT_SCHEMA_VERSION, exportedAt: new Date().toISOString(), design }, null, 2)
}

export function parseDesignImport(jsonText: string): ImportResult {
  const fail = (error: string): ImportResult => ({ ok: false, error })

  let value: unknown
  try {
    value = JSON.parse(jsonText)
  } catch {
    return fail('This file is not valid JSON. Choose a design file exported from Pattern to Plank.')
  }
  if (!isObject(value) || value['format'] !== EXPORT_FORMAT) {
    return fail('This file is not a Pattern to Plank design. Choose a design file exported from Pattern to Plank.')
  }
  if (newerVersion(value) !== null) {
    return fail('This file was made by a newer version of Pattern to Plank. Update the app, then import it again.')
  }

  const design = value['schemaVersion'] === CURRENT_SCHEMA_VERSION ? readDesign(value['design']) : null
  return design ? { ok: true, design } : fail('This design file is missing information or has invalid values. Export it again and retry.')
}

/** Designs added or changed by id, or null for a deleted one. */
export type DesignChanges = ReadonlyMap<string, CuttingBoardDesignV1 | null>

/** Applies changes to a library. Designs the changes do not name stay as they are. */
export function mergeLibrary(base: DesignLibrary, changes: DesignChanges, activeDesignId: string | null): DesignLibrary {
  const merged = new Map(base.designs.map((design) => [design.id, design]))
  for (const [id, design] of changes) {
    if (design) merged.set(id, design)
    else merged.delete(id)
  }
  return { ...base, activeDesignId: activeDesignId !== null && merged.has(activeDesignId) ? activeDesignId : null, designs: [...merged.values()] }
}

/** Appends the design, under a new id if its own is taken. Existing designs are never replaced. */
export function mergeImportedDesign(library: DesignLibrary, design: CuttingBoardDesignV1): { library: DesignLibrary; design: CuttingBoardDesignV1 } {
  const taken = library.designs.some((existing) => existing.id === design.id)
  const sameName = library.designs.some((existing) => existing.name === design.name)
  const added = taken ? { ...design, id: createId(), name: sameName ? `${design.name} (imported)` : design.name } : design
  return { library: { ...library, designs: [...library.designs, added] }, design: added }
}
