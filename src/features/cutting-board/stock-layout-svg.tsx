// One stock board from the cut plan, drawn to scale with its length running left to right.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { StockPlan } from '@/domain/cutting-board/cutlist-adapter'
import type { SpeciesStock, UnitSystem } from '@/domain/cutting-board/types'
import { formatMeasurement } from '@/domain/shared/units'

/** Strips of one species that share a size. */
export type StripGroup = {
  partId: string
  letter: string
  widthUm: number
  lengthUm: number
  /** Their numbers in the strip list. */
  numbers: number[]
}

type StockLayoutSvgProps = {
  plan: StockPlan
  stock: SpeciesStock
  groups: StripGroup[]
  speciesName: string
  boardNumber: number
  boardCount: number
  unit: UnitSystem
  hint?: ReactNode
}

/** Browsers cap a font size at 10,000px, so labels are set at this size and scaled up to drawing units. */
const LABEL_SIZE = 100

const count = (amount: number) => `${amount} strip${amount === 1 ? '' : 's'}`

export function StockLayoutSvg({ plan, stock, groups, speciesName, boardNumber, boardCount, unit, hint }: StockLayoutSvgProps) {
  const patternId = `offcut-${useId().replace(/\W/g, '')}`
  const scrollRef = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState(false)
  const size = (um: number) => formatMeasurement(um, unit)
  const title = `${speciesName} board ${boardNumber} of ${boardCount}`
  const { lengthUm, widthUm, thicknessUm } = stock

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const update = () => setMore(el.scrollWidth - el.clientWidth - el.scrollLeft > 1)
    update()
    el.addEventListener('scroll', update, { passive: true })
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    observer?.observe(el)
    return () => {
      el.removeEventListener('scroll', update)
      observer?.disconnect()
    }
  }, [lengthUm, widthUm, unit])

  // Sized in drawing units so that labels are at least 12px on screen; see recipe.css.
  const fontSize = lengthUm / 48
  const hatch = lengthUm / 96

  const cuts = groups.flatMap((group) => {
    const amount = plan.placements.filter((placement) => placement.partId === group.partId).length
    return amount ? [{ ...group, amount }] : []
  })

  return (
    <figure className="stock-layout">
      <figcaption>
        <h3>{title}</h3>
        <p className="mono">{size(lengthUm)} × {size(widthUm)} × {size(thicknessUm)}</p>
        <p className="stock-layout__mill">Plane to <span className="mono">{size(plan.millThicknessUm)}</span> thick before cutting</p>
      </figcaption>
      {hint}
      <div className="stock-layout__viewport" data-more={more ? '' : undefined}>
        <div ref={scrollRef} className="recipe__scroll" role="region" aria-label={`${title} drawing`} tabIndex={0}>
        {/* The plan's x runs across the stock width and y along its length, so they swap here. */}
        <svg
          className="stock-layout__svg mono"
          viewBox={`0 0 ${lengthUm} ${widthUm}`}
          role="img"
          aria-label={`${title}: ${count(plan.placements.length)} placed on ${size(lengthUm)} by ${size(widthUm)} stock planed to ${size(plan.millThicknessUm)}`}
        >
          <defs>
            <pattern id={patternId} width={hatch} height={hatch} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line className="stock-layout__hatch" y2={hatch} strokeWidth={hatch / 4} />
            </pattern>
          </defs>
          <rect className="stock-layout__board" width={lengthUm} height={widthUm} />
          {plan.offcuts.map((rect) => (
            <rect key={`${rect.x}:${rect.y}`} className="stock-layout__offcut" x={rect.y} y={rect.x} width={rect.height} height={rect.width} fill={`url(#${patternId})`} />
          ))}
          {plan.placements.map(({ partId, rect }) => {
            const group = groups.find((candidate) => candidate.partId === partId)!
            const label = `${group.letter} · ${size(group.widthUm)}`
            // A strip too small for its label is still listed below the drawing.
            const fits = rect.width >= fontSize * 1.15 && rect.height >= label.length * fontSize * 0.65
            return (
              <g key={`${rect.x}:${rect.y}`}>
                <rect className="stock-layout__part" x={rect.y} y={rect.x} width={rect.height} height={rect.width} />
                {fits && (
                  <text transform={`translate(${rect.y + rect.height / 2} ${rect.x + rect.width / 2}) scale(${fontSize / LABEL_SIZE})`} fontSize={LABEL_SIZE} textAnchor="middle" dominantBaseline="central">
                    {label}
                  </text>
                )}
              </g>
            )
          })}
          <rect className="stock-layout__outline" width={lengthUm} height={widthUm} />
        </svg>
        </div>
      </div>
      <ul className="stock-layout__cuts" aria-label={`Cuts from ${title}`}>
        {cuts.map((cut) => (
          <li key={cut.partId}>
            {cut.letter}: {count(cut.amount)}, <span className="mono">{size(cut.widthUm)}</span> wide × <span className="mono">{size(cut.lengthUm)}</span> long (strip list {cut.numbers.map((number) => `#${number}`).join(', ')})
          </li>
        ))}
      </ul>
    </figure>
  )
}
