// The first-open screen: explains the app, chooses starting units, and starts or imports a board.
import { UploadSimple } from '@phosphor-icons/react'
import { useId, useRef, useState, type ChangeEvent, type RefObject } from 'react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { ButtonLink } from '@/components/ui/button-link'
import type { UnitSystem } from '@/domain/cutting-board/types'
import { ALLOWANCE_INFO } from '@/domain/shared/allowances'
import { formatMeasurement } from '@/domain/shared/units'
import { useBoardStore } from './board-store'
import { UNREADABLE_FILE } from './designs-modal'
import { StarterPicker } from './starter-picker'
import { StockLayoutSvg } from './stock-layout-svg'
import { stripGroups } from './strip-groups'
import './recipe.css'

const UNITS: [UnitSystem, string][] = [['in', 'Units set to inches.'], ['mm', 'Units set to millimetres.']]
const ALLOWANCES = ['kerfUm', 'jointingUm', 'flatteningUm', 'endTrimUm'] as const

export function WelcomeView({ headingRef }: { headingRef: RefObject<HTMLHeadingElement | null> }) {
  const { design, recipe, saveError, startUnit, setStartUnit, importDesign, announce } = useBoardStore()
  const [importError, setImportError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const startHeadingId = useId()
  const previewHeadingId = useId()
  const unit = startUnit ?? design.unit
  const size = (um: number) => formatMeasurement(um, unit)
  const sizes = (...values: number[]) => values.map(size).join(' × ')
  const layout = recipe.buildable ? recipe.stockLayouts[0] : undefined
  const plan = layout?.plans[0]
  const material = layout ? recipe.materialList.find((entry) => entry.speciesId === layout.speciesId) : undefined
  const groups = layout ? stripGroups(recipe).get(layout.speciesId) : undefined

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const file = input.files?.[0]
    if (!file) return
    // Cleared so choosing the same file again still reports a change.
    input.value = ''
    setImportError(null)

    let text: string
    try {
      text = await file.text()
    } catch {
      setImportError(UNREADABLE_FILE)
      announce(UNREADABLE_FILE)
      return
    }
    const result = importDesign(text)
    if (!result.ok) setImportError(result.error)
  }

  const importButton = (
    <>
      <Button variant="outline" onClick={() => fileRef.current?.click()}>
        <UploadSimple aria-hidden="true" />Import design (.json)
      </Button>
      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        aria-label="Design file to import"
        hidden
        onChange={importFile}
      />
    </>
  )

  return (
    <div className="editor__welcome">
      {saveError && <Alert variant="error" role="alert">{saveError}</Alert>}
      <header className="editor__welcome-header">
        <p className="eyebrow">Face &amp; edge grain · Inches or mm · Saved in this browser, no account</p>
        <h1 ref={headingRef} tabIndex={-1}>Design a cutting board and print the shop plan</h1>
        <p className="lead">
          Arrange hardwood strips to scale, check stock thickness and milling allowances, and get a black-and-white printable recipe with rough rip widths, lumber layouts, and build steps.
        </p>
      </header>
      <section className="editor__welcome-section" aria-labelledby={startHeadingId}>
        <div className="editor__welcome-row">
          <h2 id={startHeadingId}>Start a new board</h2>
          <div className="editor__segment editor__segment--unit" role="group" aria-label="Units">
            {UNITS.map(([value, message]) => (
              <Button
                key={value}
                className="mono"
                variant={unit === value ? 'default' : 'outline'}
                aria-pressed={unit === value}
                onClick={() => setStartUnit(value, message)}
              >
                {value}
              </Button>
            ))}
          </div>
        </div>
        <p className="text-muted">Pick an example board or start blank.</p>
        <StarterPicker unit={unit} exampleUnit={startUnit ?? undefined} actions={importButton} />
        {importError && <Alert variant="error">{importError}</Alert>}
      </section>
      {layout && plan && material?.stock && groups && (
        <section className="editor__preview" aria-labelledby={previewHeadingId}>
          <h2 id={previewHeadingId}>What the shop recipe includes</h2>
          <p className="text-muted">Worked from the {design.name} example.</p>
          <dl className="recipe__facts">
            <div className="recipe__size">
              <dt>Finished size (L × W × T)</dt>
              <dd className="mono">{sizes(recipe.summary.finishedLengthUm, recipe.summary.finishedWidthUm, recipe.summary.finishedThicknessUm)}</dd>
            </div>
            <div className="recipe__size">
              <dt>Rough glue-up size (L × W × T)</dt>
              <dd className="mono">{sizes(recipe.summary.roughLengthUm, recipe.summary.roughWidthUm, recipe.summary.roughThicknessUm)}</dd>
            </div>
            {ALLOWANCES.map((key) => (
              <div key={key}>
                <dt>{ALLOWANCE_INFO[key].label}</dt>
                <dd className="mono">{size(design.allowances[key])}</dd>
              </div>
            ))}
            <div>
              <dt>Strips</dt>
              <dd className="mono">{recipe.summary.stripCount}</dd>
            </div>
            <div>
              <dt>Lumber boards</dt>
              <dd className="mono">{recipe.summary.boardsRequired}</dd>
            </div>
            <div>
              <dt>Build steps</dt>
              <dd className="mono">{recipe.steps.length}</dd>
            </div>
          </dl>
          <p>The full recipe lists every rough rip width and prints in black and white.</p>
          <p className="text-muted">
            Hatched areas are offcuts.<span className="recipe__swipe"> Swipe the drawing sideways to see the whole board.</span>
          </p>
          <StockLayoutSvg
            plan={plan}
            stock={material.stock}
            groups={groups}
            speciesName={material.speciesName}
            boardNumber={1}
            boardCount={layout.plans.length}
            unit={unit}
          />
          <div>
            <ButtonLink to="/recipe" variant="outline">Preview sample recipe</ButtonLink>
          </div>
        </section>
      )}
    </div>
  )
}
