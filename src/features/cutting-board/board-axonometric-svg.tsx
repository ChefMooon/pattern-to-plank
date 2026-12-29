// Pure-React static axonometric SVG used for WebGL/chunk-failure fallback and `@media print`.
import type { Board3DLayout } from '@/domain/cutting-board/board-3d-model'

function projectIso(x: number, y: number, z: number): [number, number] {
  return [x * 0.86 - z * 0.55, x * 0.28 + z * 0.42 - y * 0.9]
}

function pointsAttr(pts: [number, number][]): string {
  return pts.map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join(' ')
}

/** Pure-React static axonometric SVG with zero Three.js imports. */
export function BoardAxonometricSvg({
  layout,
  className,
}: {
  layout: Board3DLayout
  className?: string
}) {
  if (layout.empty) return null
  const { lengthX, thicknessY, widthZ } = layout.boundsMm
  const corners = [
    [-lengthX / 2, -thicknessY / 2, -widthZ / 2],
    [lengthX / 2, -thicknessY / 2, -widthZ / 2],
    [-lengthX / 2, thicknessY / 2, -widthZ / 2],
    [lengthX / 2, thicknessY / 2, -widthZ / 2],
    [-lengthX / 2, -thicknessY / 2, widthZ / 2],
    [lengthX / 2, -thicknessY / 2, widthZ / 2],
    [-lengthX / 2, thicknessY / 2, widthZ / 2],
    [lengthX / 2, thicknessY / 2, widthZ / 2],
  ].map(([cx, cy, cz]) => projectIso(cx!, cy!, cz!))
  const pad = Math.max(lengthX, widthZ, thicknessY) * 0.08 + 8
  const minX = Math.min(...corners.map(([px]) => px!)) - pad
  const maxX = Math.max(...corners.map(([px]) => px!)) + pad
  const minY = Math.min(...corners.map(([, py]) => py!)) - pad
  const maxY = Math.max(...corners.map(([, py]) => py!)) + pad
  const strokeWidth = Math.max(0.6, (maxX - minX) * 0.003)

  return (
    <svg
      className={className}
      viewBox={`${minX.toFixed(1)} ${minY.toFixed(1)} ${(maxX - minX).toFixed(1)} ${(maxY - minY).toFixed(1)}`}
      role="img"
      aria-label="Axonometric drawing of the cutting board strips"
    >
      {layout.elements.map((el) => {
        const x0 = el.centerMm.x - el.sizeMm.x / 2
        const x1 = el.centerMm.x + el.sizeMm.x / 2
        const y0 = el.centerMm.y - el.sizeMm.y / 2
        const y1 = el.centerMm.y + el.sizeMm.y / 2
        const z0 = el.centerMm.z - el.sizeMm.z / 2
        const z1 = el.centerMm.z + el.sizeMm.z / 2
        const top = [projectIso(x0, y1, z0), projectIso(x1, y1, z0), projectIso(x1, y1, z1), projectIso(x0, y1, z1)]
        const front = [projectIso(x0, y1, z1), projectIso(x1, y1, z1), projectIso(x1, y0, z1), projectIso(x0, y0, z1)]
        const end = [projectIso(x1, y1, z0), projectIso(x1, y1, z1), projectIso(x1, y0, z1), projectIso(x1, y0, z0)]
        return (
          <g key={el.id} stroke="#181a1d" strokeWidth={strokeWidth} strokeLinejoin="round">
            <polygon points={pointsAttr(top)} fill={el.colorHex} />
            <polygon points={pointsAttr(front)} fill={el.colorHex} fillOpacity={0.86} />
            <polygon points={pointsAttr(end)} fill={el.colorHex} fillOpacity={0.72} />
          </g>
        )
      })}
    </svg>
  )
}
