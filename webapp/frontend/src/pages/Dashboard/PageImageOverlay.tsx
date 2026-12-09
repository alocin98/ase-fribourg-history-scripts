import {
  useRef,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react'

import type { TranscriptionLine } from '../../api/transcription'
import { confidenceLevel, levelColors } from './transcriptionLines'

type Bar = { line: TranscriptionLine; top: number; bottom: number }
export type ImageBounds = { left: number; top: number; width: number; height: number }

// Vertical confidence bars on the left edge, one per line, without overlapping each other.
function qualityBars(lines: TranscriptionLine[], height: number): Bar[] {
  const boxes: Bar[] = []
  for (const line of lines) {
    if (line.bbox !== null) boxes.push({ line, top: line.bbox[1], bottom: line.bbox[3] })
  }
  boxes.sort((a, b) => a.top - b.top)

  const gap = height * 0.004
  return boxes.map((box, index) => {
    let start = box.top
    let end = box.bottom
    if (index > 0 && boxes[index - 1].bottom > start) {
      start = (boxes[index - 1].bottom + box.top) / 2
    }
    if (index < boxes.length - 1 && boxes[index + 1].top < end) {
      end = (box.bottom + boxes[index + 1].top) / 2
    }
    return {
      line: box.line,
      top: start + gap,
      bottom: Math.max(end - gap, start + gap),
    }
  })
}

// SVG layer drawn over the IIIF image: confidence bars and line boxes.
// Hovering highlights a line, a click opens it, and dragging pans the image.
export default function PageImageOverlay({
  bounds,
  size: [width, height],
  lines,
  activeIndex,
  onHover,
  onOpen,
  onPan,
  onZoom,
}: {
  bounds: ImageBounds
  size: [number, number]
  lines: TranscriptionLine[]
  activeIndex: number | null
  onHover: (index: number | null) => void
  onOpen: (index: number) => void
  onPan: (deltaX: number, deltaY: number) => void
  onZoom: (event: ReactWheelEvent<SVGGElement>) => void
}) {
  const barWidth = width * 0.0135
  const pointer = useRef<{
    x: number
    y: number
    lastX: number
    lastY: number
    dragged: boolean
  } | null>(null)

  const startPointer = (event: ReactPointerEvent<SVGRectElement>) => {
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    pointer.current = {
      x: event.clientX,
      y: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      dragged: false,
    }
  }

  const movePointer = (event: ReactPointerEvent<SVGRectElement>) => {
    const current = pointer.current
    if (!current) return
    const deltaX = event.clientX - current.lastX
    const deltaY = event.clientY - current.lastY
    if (!current.dragged && Math.hypot(event.clientX - current.x, event.clientY - current.y) > 4) {
      current.dragged = true
    }
    if (current.dragged && (deltaX !== 0 || deltaY !== 0)) onPan(deltaX, deltaY)
    current.lastX = event.clientX
    current.lastY = event.clientY
  }

  const endPointer = (event: ReactPointerEvent<SVGRectElement>, index: number) => {
    const current = pointer.current
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    pointer.current = null
    if (current && !current.dragged) onOpen(index)
  }

  const cancelPointer = (event: ReactPointerEvent<SVGRectElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    pointer.current = null
  }

  return (
    <svg
      className="pointer-events-none absolute"
      style={{
        left: bounds.left,
        top: bounds.top,
        width: bounds.width,
        height: bounds.height,
      }}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      role="img"
      aria-label="Transcription line annotations"
    >
      <g className="pointer-events-auto" onWheel={onZoom}>
        {qualityBars(lines, height).map(({ line, top, bottom }) => {
          const active = line.index === activeIndex
          return (
            <rect
              key={`bar-${line.index}`}
              className="cursor-pointer transition-opacity duration-100"
              x={0}
              y={top}
              width={active ? barWidth * 1.5 : barWidth}
              height={bottom - top}
              rx={barWidth / 2}
              fill={levelColors[confidenceLevel(line.confidence)].stroke}
              opacity={activeIndex === null || active ? 1 : 0.35}
              onMouseEnter={() => onHover(line.index)}
              onMouseLeave={() => onHover(null)}
              onPointerDown={startPointer}
              onPointerMove={movePointer}
              onPointerUp={(event) => endPointer(event, line.index)}
              onPointerCancel={cancelPointer}
            />
          )
        })}
        {lines.map((line) => {
          if (!line.bbox) return null
          const [left, top, right, bottom] = line.bbox
          const active = line.index === activeIndex
          const stroke = levelColors[confidenceLevel(line.confidence)].stroke
          return (
            <rect
              key={line.index}
              className="cursor-pointer transition-[fill,stroke-opacity] duration-100"
              x={left}
              y={top}
              width={right - left}
              height={bottom - top}
              rx={6}
              fill={active ? stroke : 'transparent'}
              fillOpacity={active ? 0.14 : 0}
              stroke={active ? stroke : 'var(--color-accent)'}
              strokeOpacity={active ? 1 : activeIndex === null ? 0.18 : 0.08}
              strokeWidth={active ? 2 : 1}
              vectorEffect="non-scaling-stroke"
              onMouseEnter={() => onHover(line.index)}
              onMouseLeave={() => onHover(null)}
              onPointerDown={startPointer}
              onPointerMove={movePointer}
              onPointerUp={(event) => endPointer(event, line.index)}
              onPointerCancel={cancelPointer}
            />
          )
        })}
      </g>
    </svg>
  )
}
