// Proportional strip preview mat shared by starter cards and saved-design thumbnails.
import { finishedWidthUm } from '@/domain/cutting-board/geometry'
import type { CuttingBoardDesignV1 } from '@/domain/cutting-board/types'
import { SPECIES } from '@/domain/shared/species'

export function BoardThumbnail({ design, clamped = false }: {
  design: CuttingBoardDesignV1
  /** Clamps the rendered aspect ratio between 1:1 and 4:1 for compact cards. */
  clamped?: boolean
}) {
  const width = finishedWidthUm(design)
  const aspectRatio =
    design.strips.length === 0 || width <= 0
      ? '3 / 2'
      : clamped
        ? String(Math.min(4, Math.max(1, design.finishedLengthUm / width)))
        : `${design.finishedLengthUm} / ${width}`

  return (
    <span className="starter__mat" aria-hidden="true">
      <span className="starter__preview" style={{ aspectRatio }}>
        {design.strips.map((strip) => (
          <span key={strip.id} style={{ flexGrow: strip.widthUm, background: SPECIES.find((item) => item.id === strip.speciesId)?.color }} />
        ))}
      </span>
    </span>
  )
}
