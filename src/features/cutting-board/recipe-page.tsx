// The build recipe: board summary, strip list, material, stock layouts and shop steps, laid out for
// the screen and for black-and-white paper.
import { Printer, Warning } from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ButtonLink } from '@/components/ui/button-link'
import { generateBoardRecipe, type BoardRecipeResult } from '@/domain/cutting-board/recipe'
import type { UnitSystem } from '@/domain/cutting-board/types'
import { ALLOWANCE_INFO } from '@/domain/shared/allowances'
import type { LockedLibrary } from '@/domain/shared/storage'
import { formatMeasurement, fromEighthUm } from '@/domain/shared/units'
import { useBoardStore } from './board-store'
import { StockLayoutSvg, type StripGroup } from './stock-layout-svg'
import './recipe.css'

const UNITS: [UnitSystem, string][] = [['in', 'Units set to inches.'], ['mm', 'Units set to millimetres.']]
const ALLOWANCES = ['kerfUm', 'jointingUm', 'flatteningUm', 'endTrimUm'] as const
const PRICE_NOT_SET = 'Price not set'

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`
const twoDigits = (number: number) => String(number).padStart(2, '0')

/** Says why the board on the page is not the one saved on this device. */
function RecoveryWarning({ recovery }: { recovery: LockedLibrary }) {
  const unavailable = recovery.status === 'corrupt' && recovery.unavailable === true

  return (
    <Alert variant="warning">
      <p className="recipe__alert-title"><Warning aria-hidden="true" weight="bold" />{unavailable ? 'Designs cannot be saved here' : 'Your saved data was not changed'}</p>
      <p>
        The board shown here is not your saved design.{' '}
        {unavailable
          ? 'This browser is blocking storage or it is not working, so designs cannot be loaded or saved.'
          : `${recovery.status === 'newer-version'
            ? 'Saved designs on this device were made by a newer version of Pattern to Plank. Update the app to open them.'
            : recovery.reason} The data on this device is preserved untouched.`}
        {' '}<Link to="/">Go to the Designer</Link>
      </p>
    </Alert>
  )
}

/** Letters the strip groups of each species, A onwards, in the order the layout lists them. */
function stripGroups({ stockLayouts, stripList }: BoardRecipeResult): Map<string, StripGroup[]> {
  let next = 0
  return new Map(stockLayouts.map((layout) => [
    layout.speciesId,
    layout.parts.map((part) => ({
      partId: part.id,
      // At most one group per strip; past Z the letters run on into AA, AB and so on.
      letter: groupLetter(next++),
      widthUm: part.width,
      lengthUm: part.length!,
      numbers: stripList
        .filter((strip) =>
          strip.speciesId === layout.speciesId
          && strip.requiredStockThicknessUm === part.millThicknessUm
          && fromEighthUm(strip.exact.ripWidth) === part.width)
        .map((strip) => strip.number),
    })),
  ]))
}

function groupLetter(index: number): string {
  return (index >= 26 ? groupLetter(Math.floor(index / 26) - 1) : '') + String.fromCharCode(65 + (index % 26))
}

function Recipe({ recipe }: { recipe: BoardRecipeResult }) {
  const { summary, stripList, materialList, stockLayouts, steps, warnings } = recipe
  const size = (um: number) => formatMeasurement(um, summary.unit)
  const sizes = (...values: number[]) => values.map(size).join(' × ')
  const { design } = useBoardStore()

  const notices = warnings.filter((issue) => issue.code === 'short-piece' || issue.code === 'narrow-rip')
  const groups = stripGroups(recipe)
  const partial = summary.unpricedSpeciesIds.length > 0
  const totalBoardFeet = materialList.reduce((sum, material) => sum + material.boardFeet!, 0)

  return (
    <>
      <dl className="recipe__facts">
        <div><dt>Grain</dt><dd>{summary.grain === 'face' ? 'Face grain' : 'Edge grain'}</dd></div>
        <div className="recipe__size"><dt>Finished size (L × W × T)</dt><dd className="mono">{sizes(summary.finishedLengthUm, summary.finishedWidthUm, summary.finishedThicknessUm)}</dd></div>
        <div className="recipe__size"><dt>Rough glue-up size (L × W × T)</dt><dd className="mono">{sizes(summary.roughLengthUm, summary.roughWidthUm, summary.roughThicknessUm)}</dd></div>
        {ALLOWANCES.map((key) => (
          <div key={key}><dt>{ALLOWANCE_INFO[key].label}</dt><dd className="mono">{size(design.allowances[key])}</dd></div>
        ))}
      </dl>
      <p className="text-muted">{ALLOWANCE_INFO.offsetUm.label} applies to end-grain boards (future milestone).</p>

      {notices.length > 0 && (
        <Alert variant="warning">
          <p className="recipe__alert-title"><Warning aria-hidden="true" weight="bold" />Safety and shop notices</p>
          <ul>{notices.map((issue) => <li key={issue.code}>{issue.message}</li>)}</ul>
        </Alert>
      )}

      <section className="recipe__section">
        <h2 id="recipe-strips">Strip list</h2>
        <div className="recipe__scroll" role="region" aria-labelledby="recipe-strips" tabIndex={0}>
          <table className="recipe__table" aria-labelledby="recipe-strips">
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Species</th>
                <th scope="col">Finished width</th>
                <th scope="col">Rough rip width</th>
                <th scope="col">Rough length</th>
                <th scope="col">Required thickness</th>
              </tr>
            </thead>
            <tbody>
              {stripList.map((strip) => (
                <tr key={strip.stripId}>
                  <th scope="row" className="mono">{strip.number}</th>
                  <td>{strip.speciesName}</td>
                  <td className="mono">{size(strip.finishedWidthUm)}</td>
                  <td className="mono">{size(strip.ripWidthUm)}</td>
                  <td className="mono">{size(strip.roughLengthUm)}</td>
                  <td className="mono">{size(strip.requiredStockThicknessUm)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="recipe__section">
        <h2 id="recipe-material">Material needed</h2>
        <div className="recipe__scroll" role="region" aria-labelledby="recipe-material" tabIndex={0}>
          <table className="recipe__table" aria-labelledby="recipe-material">
            <thead>
              <tr>
                <th scope="col">Species</th>
                <th scope="col">Stock board (L × W × T)</th>
                <th scope="col">Boards required</th>
                <th scope="col">Estimated cost</th>
                <th scope="col">Board feet</th>
              </tr>
            </thead>
            <tbody>
              {materialList.map(({ speciesId, speciesName, stock, boardsRequired, costCents, boardFeet }) => (
                <tr key={speciesId}>
                  <th scope="row">{speciesName}</th>
                  <td className="mono">{sizes(stock!.lengthUm, stock!.widthUm, stock!.thicknessUm)}</td>
                  <td className="mono">{boardsRequired}</td>
                  <td className="mono">{costCents === null ? PRICE_NOT_SET : money(costCents)}</td>
                  <td className="mono">{boardFeet!.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total</th>
                <td />
                <td className="mono">{summary.boardsRequired}</td>
                <td className="mono">
                  {summary.estimatedCostCents === null
                    ? PRICE_NOT_SET
                    : `${money(summary.estimatedCostCents)}${partial ? ' (excludes unpriced species)' : ''}`}
                </td>
                <td className="mono">{totalBoardFeet.toFixed(2)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <h3 id="recipe-mill">Thickness to mill</h3>
        <div className="recipe__scroll" role="region" aria-labelledby="recipe-mill" tabIndex={0}>
          <table className="recipe__table" aria-labelledby="recipe-mill">
            <thead>
              <tr>
                <th scope="col">Species</th>
                <th scope="col">Plane to</th>
                <th scope="col">Boards</th>
              </tr>
            </thead>
            <tbody>
              {materialList.flatMap(({ speciesId, speciesName, millGroups }) => millGroups.map(({ thicknessUm, boards }) => (
                <tr key={`${speciesId}:${thicknessUm}`}>
                  <th scope="row">{speciesName}</th>
                  <td className="mono">{size(thicknessUm)}</td>
                  <td className="mono">{boards}</td>
                </tr>
              )))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="recipe__section">
        <h2>Stock layouts</h2>
        <p className="text-muted">Hatched areas are offcuts.<span className="recipe__swipe"> Swipe a drawing sideways to see the whole board.</span></p>
        {stockLayouts.flatMap((layout) => {
          const material = materialList.find((entry) => entry.speciesId === layout.speciesId)!
          return layout.plans.map((plan, index) => (
            <StockLayoutSvg
              key={`${layout.speciesId}:${index}`}
              plan={plan}
              stock={material.stock!}
              groups={groups.get(layout.speciesId)!}
              speciesName={material.speciesName}
              boardNumber={index + 1}
              boardCount={layout.plans.length}
              unit={summary.unit}
            />
          ))
        })}
      </section>

      <section className="recipe__section">
        <h2 id="recipe-steps">Build steps</h2>
        <ol className="recipe__steps" aria-labelledby="recipe-steps">
          {steps.map((step) => (
            <li key={step.number} className="recipe__step">
              <span className="recipe__step-number mono" aria-hidden="true">{twoDigits(step.number)}</span>
              <div>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </>
  )
}

export function RecipePage() {
  const { design, recipe: storeRecipe, savedDesigns, recovery, saveError, announcement, updateDesign, announce } = useBoardStore()

  // With nothing saved, changing the design would save the board and remove the Designer's first-open
  // picker, so the unit is then kept here.
  const saved = savedDesigns.length > 0
  const [localUnit, setLocalUnit] = useState<UnitSystem | null>(null)
  const unit = saved ? design.unit : (localUnit ?? design.unit)
  const recipe = useMemo(() => (unit === design.unit ? storeRecipe : generateBoardRecipe({ ...design, unit })), [design, unit, storeRecipe])

  function setUnit(value: UnitSystem, message: string) {
    if (saved) return updateDesign({ ...design, unit: value }, message)
    setLocalUnit(value)
    announce(message)
  }

  return (
    <div className="recipe">
      <div className="recipe-toolbar">
        <ButtonLink to="/" variant="outline">Back to Designer</ButtonLink>
        <div className="recipe-toolbar__units" role="group" aria-label="Units">
          {UNITS.map(([value, message]) => (
            <Button key={value} className="mono" variant={unit === value ? 'default' : 'outline'} aria-pressed={unit === value} onClick={() => setUnit(value, message)}>
              {value}
            </Button>
          ))}
        </div>
        <Button disabled={!recipe.buildable} onClick={() => window.print()}>
          <Printer aria-hidden="true" />Print recipe
        </Button>
      </div>

      <p className="visually-hidden" role="status" aria-live="polite">{announcement}</p>

      {recovery && <RecoveryWarning recovery={recovery} />}
      {saveError && <Alert variant="error" role="alert">{saveError}</Alert>}

      <h1>{design.name}</h1>

      {recipe.buildable ? (
        <Recipe recipe={recipe} />
      ) : (
        <>
          <div>
            <Badge variant="error">Not buildable yet</Badge>
          </div>
          <Alert variant="error">
            <p className="recipe__alert-title"><Warning aria-hidden="true" weight="bold" />This board cannot be built yet</p>
            <ul>{recipe.errors.map((issue) => <li key={`${issue.code}:${issue.message}`}>{issue.message}</li>)}</ul>
          </Alert>
          <div className="recipe__return">
            <ButtonLink to="/" variant="outline">Return to Designer</ButtonLink>
          </div>
        </>
      )}
    </div>
  )
}
