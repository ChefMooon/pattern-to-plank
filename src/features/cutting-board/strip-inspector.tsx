// Exact typed editing: the selected strip, board dimensions, allowances and lumber stock.
import { ArrowDown, ArrowUp, Copy, Trash } from '@phosphor-icons/react'
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Disclosure } from '@/components/ui/disclosure'
import { Field, FieldGroup } from '@/components/ui/field'
import { Input, Select } from '@/components/ui/input'
import { maxFaceThickness, maxStripWidth } from '@/domain/cutting-board/editing'
import { finishedWidthUm } from '@/domain/cutting-board/geometry'
import type { BoardStrip, CuttingBoardDesignV1, SpeciesId, SpeciesStock } from '@/domain/cutting-board/types'
import { stockFor, usedSpeciesIds, type ValidationCode } from '@/domain/cutting-board/validation'
import { ALLOWANCE_INFO } from '@/domain/shared/allowances'
import { DEFAULT_STOCK, SPECIES, speciesName } from '@/domain/shared/species'
import { formatMeasurement, parseMeasurement, type UnitSystem } from '@/domain/shared/units'
import { useBoardStore } from './board-store'
import { money } from './money'
import { SpeciesPicker } from './species-picker'

type Parsed = { ok: true; value: number | null } | { ok: false; error: string }

/**
 * A field that saves on blur or Enter, and goes back to the stored value on Escape. Text that was not changed is never parsed back, so a rounded
 * display value cannot replace the stored one.
 */
function CommitField({ label, shown, source, parse, onCommit, error, helpText, inputMode, className }: {
  label: string
  className?: string
  shown: string
  /** Identifies the stored value the typed text belongs to; a draft for an older one is dropped. */
  source: string
  parse: (text: string) => Parsed
  onCommit: (value: number | null) => void
  error?: ReactNode
  helpText?: ReactNode
  inputMode?: 'decimal'
}) {
  const [draft, setDraft] = useState<{ text: string; source: string; error?: string } | null>(null)
  const current = draft?.source === source ? draft : null

  function commit() {
    if (!current || current.text === shown) return setDraft(null)
    const parsed = parse(current.text)
    if (!parsed.ok) return setDraft({ ...current, error: parsed.error })
    setDraft(null)
    onCommit(parsed.value)
  }

  return (
    <Field label={label} error={current?.error ?? error} helpText={helpText} className={className}>
      <Input
        className="mono"
        inputMode={inputMode}
        enterKeyHint="done"
        autoComplete="off"
        value={current?.text ?? shown}
        onChange={(event) => setDraft({ text: event.target.value, source })}
        onBlur={commit}
        onKeyDown={(event: KeyboardEvent) => {
          if (event.key === 'Enter') commit()
          if (event.key === 'Escape' && current) {
            event.preventDefault()
            setDraft(null)
          }
        }}
      />
    </Field>
  )
}

const ZERO = /^0+(\.0*)?\s*("|in|mm)?$/i

function MeasurementField({ label, um, unit, onCommit, allowZero = false, error, hint, className }: {
  label: string
  className?: string
  /** Undefined when nothing is stored yet. */
  um: number | undefined
  unit: UnitSystem
  onCommit: (um: number) => void
  allowZero?: boolean
  error?: ReactNode
  hint?: string
}) {
  const formatted = um === undefined ? '' : formatMeasurement(um, unit)
  const rounded = formatted.startsWith('≈') ? `Shown rounded (${formatted}). The exact size is kept.` : undefined
  const helpText = rounded && hint ? `${rounded} ${hint}` : rounded ?? hint
  return (
    <CommitField
      label={label}
      className={className}
      shown={formatted.replace('≈', '').replace('\u00A0', ' ')}
      source={`${unit}:${um}`}
      helpText={helpText}
      error={error}
      parse={(text) => {
        if (allowZero && ZERO.test(text.trim())) return { ok: true, value: 0 }
        const parsed = parseMeasurement(text, unit)
        return parsed.ok ? { ok: true, value: parsed.um } : parsed
      }}
      onCommit={(value) => {
        if (value !== null && value !== um) onCommit(value)
      }}
    />
  )
}

function parsePrice(text: string): Parsed {
  const trimmed = text.trim().replace(/^\$/, '')
  if (!trimmed) return { ok: true, value: null }
  const cents = /^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(trimmed) ? Math.round(Number(trimmed) * 100) : NaN
  return Number.isSafeInteger(cents) ? { ok: true, value: cents } : { ok: false, error: 'Enter a price like 24.50, or leave it blank.' }
}

function stripWidthHint(design: CuttingBoardDesignV1, speciesId: SpeciesId): string | undefined {
  const limit = maxStripWidth(design, speciesId)
  if (!limit) return undefined
  const name = speciesName(limit.speciesId)
  if (limit.maxUm <= 0) {
    return design.grain === 'edge'
      ? `${name} stock is too thin for any strip. Increase its thickness.`
      : `${name} stock is too narrow for any strip. Increase its width.`
  }
  return `Max ${formatMeasurement(limit.maxUm, design.unit)} wide from ${formatMeasurement(limit.stockUm, design.unit)} ${name} stock.`
}

function faceThicknessHint(design: CuttingBoardDesignV1): string | undefined {
  const limit = maxFaceThickness(design)
  if (!limit) return undefined
  const name = speciesName(limit.speciesId)
  if (limit.maxUm <= 0) {
    return `${name} stock is too thin for any strip. Increase its thickness.`
  }
  return `Max ${formatMeasurement(limit.maxUm, design.unit)} from ${formatMeasurement(limit.stockUm, design.unit)} ${name} stock.`
}

export type StripInspectorProps = {
  strip: BoardStrip | null
  stockRequest: { speciesId: SpeciesId; token: number } | null
  onSpecies: (stripId: string, speciesId: SpeciesId) => void
  onWidth: (stripId: string, widthUm: number) => void
  onStep: (stripId: string, deltaSteps: number) => void
  onMove: (stripId: string, toIndex: number) => void
  onDuplicate: (stripId: string) => void
  onDelete: (stripId: string) => void
}

export function StripInspector({ strip, stockRequest, onSpecies, onWidth, onStep, onMove, onDuplicate, onDelete }: StripInspectorProps) {
  const { previewDesign: design, recipe, updateDesign } = useBoardStore()
  const { unit, strips, allowances } = design
  const stockDetailsRef = useRef<HTMLDetailsElement>(null)
  const lastStockToken = useRef(stockRequest?.token ?? 0)
  const index = strip ? strips.findIndex((item) => item.id === strip.id) : -1
  const stripErrors = strip ? recipe.errors.filter((issue) => issue.stripIds?.includes(strip.id)) : []
  const stepLabel = unit === 'in' ? '1/8"' : '2 mm'

  useEffect(() => {
    if (!stockRequest || stockRequest.token === lastStockToken.current) return
    lastStockToken.current = stockRequest.token
    const details = stockDetailsRef.current
    if (!details) return
    details.open = true
    const group = details.querySelector<HTMLElement>(`[data-species="${stockRequest.speciesId}"]`)
    if (!group) return
    const target = group.querySelector<HTMLInputElement>('input[aria-invalid="true"]') ?? group.querySelector<HTMLInputElement>('input')
    if (!target) return
    target.focus({ preventScroll: true })
    target.scrollIntoView?.({ block: 'center' })
  }, [stockRequest])

  const stockError = (speciesId: SpeciesId, ...codes: ValidationCode[]) =>
    recipe.errors.find((issue) => issue.speciesId === speciesId && codes.includes(issue.code))?.message

  function setBoard(change: Partial<typeof design>, message: string) {
    updateDesign({ ...design, ...change }, message)
  }

  function setStock(speciesId: SpeciesId, change: Partial<SpeciesStock>) {
    const stock = { ...(stockFor(design, speciesId) ?? DEFAULT_STOCK), ...change }
    setBoard({ stockBySpecies: { ...design.stockBySpecies, [speciesId]: stock } }, `${speciesName(speciesId)} stock updated.`)
  }

  return (
    <aside className="inspector" aria-label="Inspector">
      {/* On a phone this section stays at the bottom of the screen, under the board. */}
      <section className="inspector__section inspector__strip">
        <h2>Selected strip{strip && <span className="mono"> #{index + 1}</span>}</h2>
        {!strip ? <p className="text-muted">No strip selected.</p> : (
          <>
            <div className="inspector__species">
              <span className="inspector__swatch" aria-hidden="true" style={{ background: SPECIES.find((item) => item.id === strip.speciesId)?.color }} />
              <Field label="Species">
                <Select value={strip.speciesId} onChange={(event) => onSpecies(strip.id, event.target.value as SpeciesId)}>
                  {SPECIES.map((species) => <option key={species.id} value={species.id}>{species.name}</option>)}
                </Select>
              </Field>
            </div>
            <SpeciesPicker value={strip.speciesId} onChange={(speciesId) => onSpecies(strip.id, speciesId)} />
            <MeasurementField key={strip.id} className="inspector__width" label="Width" um={strip.widthUm} unit={unit} hint={stripWidthHint(design, strip.speciesId)} onCommit={(um) => onWidth(strip.id, um)} />
            <div className="inspector__actions">
              <Button variant="outline" className="inspector__step mono" onClick={() => onStep(strip.id, -1)}>- {stepLabel}</Button>
              <Button variant="outline" className="inspector__step mono" onClick={() => onStep(strip.id, 1)}>+ {stepLabel}</Button>
            </div>
            {stripErrors.length > 0 && (
              <ul className="inspector__errors">
                {stripErrors.map((issue) => <li key={issue.code + issue.message}>{issue.message}</li>)}
              </ul>
            )}
            <div className="inspector__actions inspector__tools">
              <Button variant="outline" disabled={index === 0} onClick={() => onMove(strip.id, index - 1)}><ArrowUp aria-hidden="true" /><span>Move up</span></Button>
              <Button variant="outline" disabled={index === strips.length - 1} onClick={() => onMove(strip.id, index + 1)}><ArrowDown aria-hidden="true" /><span>Move down</span></Button>
              <Button variant="outline" onClick={() => onDuplicate(strip.id)}><Copy aria-hidden="true" /><span>Duplicate</span></Button>
              <Button variant="destructive" onClick={() => onDelete(strip.id)}><Trash aria-hidden="true" /><span>Delete</span></Button>
            </div>
          </>
        )}
      </section>

      <section className="inspector__section">
        <h2 id="board-settings" tabIndex={-1}>Board dimensions</h2>
        <div className="inspector__fields">
          <MeasurementField label="Finished length" um={design.finishedLengthUm} unit={unit} onCommit={(um) => setBoard({ finishedLengthUm: um }, 'Board length updated.')} />
          <MeasurementField label="Finished thickness" um={design.finishedThicknessUm} unit={unit} hint={faceThicknessHint(design)} onCommit={(um) => setBoard({ finishedThicknessUm: um }, 'Board thickness updated.')} />
        </div>
        <p className="inspector__readout">
          <span>Finished width</span>
          <span className="mono">{formatMeasurement(finishedWidthUm(design), unit)}</span>
        </p>
      </section>

      <Disclosure summary="Allowances">
        <div className="inspector__fields">
          {(['kerfUm', 'jointingUm', 'flatteningUm', 'endTrimUm'] as const).map((key) => (
            <MeasurementField
              key={key}
              label={ALLOWANCE_INFO[key].label}
              um={allowances[key]}
              unit={unit}
              allowZero
              onCommit={(um) => setBoard({ allowances: { ...allowances, [key]: um } }, `${ALLOWANCE_INFO[key].label} updated.`)}
            />
          ))}
        </div>
        <p className="inspector__note">{ALLOWANCE_INFO.offsetUm.label} applies to end-grain boards (future milestone).</p>
      </Disclosure>

      <Disclosure ref={stockDetailsRef} summary="Lumber stock">
        {strips.length === 0 && <p className="text-muted">Add a strip to configure lumber stock.</p>}
        <div className="inspector__stock">
          {usedSpeciesIds(design).map((speciesId) => {
            const stock = stockFor(design, speciesId)
            const price = stock?.priceCents ? (stock.priceCents / 100).toFixed(2) : ''
            const material = recipe.materialList.find((item) => item.speciesId === speciesId)
            return (
              <FieldGroup key={speciesId} legend={speciesName(speciesId)} data-species={speciesId}>
                {material && material.boardsRequired !== null && material.boardFeet !== null && (
                  <p className="inspector__stock-need mono">
                    Needs {material.boardsRequired} {material.boardsRequired === 1 ? 'board' : 'boards'} · {material.boardFeet.toFixed(2)} board feet{material.costCents !== null ? ` · ${money(material.costCents)}` : ''}
                  </p>
                )}
                <div className="inspector__fields">
                  <MeasurementField label="Stock length" um={stock?.lengthUm} unit={unit} error={stockError(speciesId, 'strip-too-long', 'missing-stock')} onCommit={(um) => setStock(speciesId, { lengthUm: um })} />
                  <MeasurementField label="Stock width" um={stock?.widthUm} unit={unit} error={stockError(speciesId, 'strip-too-wide')} onCommit={(um) => setStock(speciesId, { widthUm: um })} />
                  <MeasurementField label="Stock thickness" um={stock?.thicknessUm} unit={unit} error={stockError(speciesId, 'stock-thickness')} onCommit={(um) => setStock(speciesId, { thicknessUm: um })} />
                  <CommitField
                    label="Price per board (optional)"
                    inputMode="decimal"
                    shown={price}
                    source={price}
                    parse={parsePrice}
                    onCommit={(cents) => setStock(speciesId, { priceCents: cents })}
                  />
                </div>
              </FieldGroup>
            )
          })}
        </div>
      </Disclosure>
    </aside>
  )
}
