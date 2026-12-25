// The starting points for a new design: the example boards or a blank one.
import { useMemo } from 'react'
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

export function StarterPicker({ unit, onStart }: {
  /** Units for a blank board. */
  unit: UnitSystem
  onStart?: () => void
}) {
  const { createFromExample, createBlank } = useBoardStore()
  const examples = useMemo(() => EXAMPLE_BOARDS.map(({ id, create }) => ({ id, design: create() })), [])

  return (
    <div className="starter">
      <ul className="starter__list">
        {examples.map(({ id, design }) => (
          <li key={id}>
            <button
              type="button"
              className="starter__option"
              onClick={() => {
                createFromExample(id)
                onStart?.()
              }}
            >
              <span className="starter__name">{design.name}</span>
              <span className="starter__species">
                {SPECIES.filter((species) => design.strips.some((strip) => strip.speciesId === species.id)).map((species) => (
                  <span key={species.id} className="starter__wood">
                    <span className="starter__swatch" aria-hidden="true" style={{ background: species.color }} />
                    {species.name}
                  </span>
                ))}
              </span>
              <span className="starter__facts">
                <span className="mono">{boardSize(design)}</span>
                <span>{GRAIN_LABEL[design.grain]}</span>
                <span className="mono">{design.strips.length} strips</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <Button
        variant="outline"
        onClick={() => {
          createBlank(unit)
          onStart?.()
        }}
      >
        Start blank
      </Button>
    </div>
  )
}
