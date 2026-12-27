// The starting points for a new design: the example boards or a blank one.
import { ArrowRight, Plus } from '@phosphor-icons/react'
import { useMemo, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { EXAMPLE_BOARDS } from '@/domain/cutting-board/examples'
import { finishedWidthUm } from '@/domain/cutting-board/geometry'
import type { CuttingBoardDesignV1, GrainMode, UnitSystem } from '@/domain/cutting-board/types'
import { SPECIES } from '@/domain/shared/species'
import { formatMeasurement } from '@/domain/shared/units'
import { useBoardStore } from './board-store'

// eslint-disable-next-line react-refresh/only-export-components
export const GRAIN_LABEL: Record<GrainMode, string> = { edge: 'Edge grain', face: 'Face grain' }

/** Finished length, width and thickness in the design's own units. */
// eslint-disable-next-line react-refresh/only-export-components
export function boardSize(design: CuttingBoardDesignV1): string {
  return [design.finishedLengthUm, finishedWidthUm(design), design.finishedThicknessUm].map((um) => formatMeasurement(um, design.unit)).join(' × ')
}

export function StarterPicker({ unit, exampleUnit, onStart, actions }: {
  /** Units for a blank board. */
  unit: UnitSystem
  /** Optional unit override for example boards. */
  exampleUnit?: UnitSystem
  onStart?: () => void
  actions?: ReactNode
}) {
  const { createFromExample, createBlank } = useBoardStore()
  const examples = useMemo(() => EXAMPLE_BOARDS.map(({ id, create }) => ({ id, design: create() })), [])

  return (
    <div className="starter">
      <ul className="starter__list">
        {examples.map(({ id, design }) => {
          const shown = exampleUnit ? { ...design, unit: exampleUnit } : design
          return (
            <li key={id}>
              <button
                type="button"
                className="starter__option"
                onClick={() => {
                  createFromExample(id, exampleUnit)
                  onStart?.()
                }}
              >
                <span className="starter__mat" aria-hidden="true">
                  <span className="starter__preview" style={{ aspectRatio: `${design.finishedLengthUm} / ${finishedWidthUm(design)}` }}>
                    {design.strips.map((strip) => (
                      <span key={strip.id} style={{ flexGrow: strip.widthUm, background: SPECIES.find((item) => item.id === strip.speciesId)?.color }} />
                    ))}
                  </span>
                </span>
                <span className="starter__body">
                  <span className="starter__name">{shown.name}</span>
                  <span className="starter__species">
                    {SPECIES.filter((species) => shown.strips.some((strip) => strip.speciesId === species.id)).map((species) => (
                      <span key={species.id} className="starter__wood">
                        <span className="starter__swatch" aria-hidden="true" style={{ background: species.color }} />
                        {species.name}
                      </span>
                    ))}
                  </span>
                  <span className="starter__facts">
                    <span className="mono">{boardSize(shown)}</span>
                    <span>{GRAIN_LABEL[shown.grain]}</span>
                    <span className="mono">{shown.strips.length} strips</span>
                  </span>
                </span>
                <ArrowRight className="starter__arrow" aria-hidden="true" />
              </button>
            </li>
          )
        })}
      </ul>
      <div className="action-row">
        <Button
          variant="outline"
          onClick={() => {
            createBlank(unit)
            onStart?.()
          }}
        >
          <Plus aria-hidden="true" />
          Start blank board
        </Button>
        {actions}
      </div>
    </div>
  )
}
