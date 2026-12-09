import OpenSeadragon from 'openseadragon'
import { useEffect, useRef, useState, type WheelEvent as ReactWheelEvent } from 'react'

import type { TranscriptionLine } from '../../api/transcription'
import PageImageOverlay, { type ImageBounds } from './PageImageOverlay'

type Props = {
  tileSource: string
  alt: string
  size: [number, number] | null
  lines: TranscriptionLine[]
  activeIndex: number | null
  onHover: (index: number | null) => void
  onOpen: (index: number) => void
  zoomInLabel: string
  zoomOutLabel: string
  resetZoomLabel: string
}

// OpenSeadragon viewer for a page image, with zoom buttons and the line overlay.
export default function PageImage({
  tileSource,
  alt,
  size,
  lines,
  activeIndex,
  onHover,
  onOpen,
  zoomInLabel,
  zoomOutLabel,
  resetZoomLabel,
}: Props) {
  const viewerElement = useRef<HTMLDivElement>(null)
  const viewer = useRef<OpenSeadragon.Viewer | null>(null)
  const [imageBounds, setImageBounds] = useState<ImageBounds | null>(null)
  const hasBoxes = size !== null && lines.some((line) => line.bbox !== null)

  useEffect(() => {
    if (!viewerElement.current || !tileSource) return

    let cancelled = false
    let instance: OpenSeadragon.Viewer | null = null
    setImageBounds(null)

    // info.json returns an absolute backend URL. Rewrite it to the current origin
    // through the Vite proxy so tile requests include the session cookie.
    const sameOriginId = new URL(tileSource.replace(/\/info\.json$/i, ''), window.location.origin)
      .href

    const openViewer = (source: OpenSeadragon.Options['tileSources']) => {
      if (cancelled || !viewerElement.current) return
      instance = OpenSeadragon({
        element: viewerElement.current,
        tileSources: source,
        ajaxWithCredentials: true,
        crossOriginPolicy: 'use-credentials',
        showNavigationControl: false,
        showHomeControl: false,
        showZoomControl: false,
        showFullPageControl: false,
        showRotationControl: false,
        visibilityRatio: 1,
        constrainDuringPan: true,
        animationTime: 0.25,
        gestureSettingsMouse: { clickToZoom: false, scrollToZoom: true },
      })
      viewer.current = instance

      const updateBounds = () => {
        if (!instance?.world.getItemAt(0)) return
        const topLeft = instance.viewport.imageToViewerElementCoordinates(
          new OpenSeadragon.Point(0, 0),
        )
        const bottomRight = instance.viewport.imageToViewerElementCoordinates(
          instance.world.getItemAt(0).getContentSize(),
        )
        setImageBounds({
          left: topLeft.x,
          top: topLeft.y,
          width: bottomRight.x - topLeft.x,
          height: bottomRight.y - topLeft.y,
        })
      }

      instance.addHandler('open', updateBounds)
      instance.addHandler('animation', updateBounds)
      instance.addHandler('resize', updateBounds)
      instance.addHandler('pan', updateBounds)
      instance.addHandler('zoom', updateBounds)
    }

    void fetch(tileSource, { credentials: 'include' })
      .then(async (response) => {
        if (!response.ok) throw new Error(`IIIF info ${response.status}`)
        const info = (await response.json()) as Record<string, unknown>
        openViewer({
          ...info,
          id: sameOriginId,
          '@id': sameOriginId,
        } as OpenSeadragon.TileSourceOptions)
      })
      .catch(() => {
        openViewer(sameOriginId)
      })

    return () => {
      cancelled = true
      instance?.destroy()
      viewer.current = null
    }
  }, [tileSource])

  const zoomBy = (factor: number) => {
    const currentViewer = viewer.current
    if (!currentViewer) return
    currentViewer.viewport.zoomBy(factor)
    currentViewer.viewport.applyConstraints()
  }

  const resetZoom = () => {
    viewer.current?.viewport.goHome()
  }

  const zoomImage = (event: ReactWheelEvent<SVGGElement>) => {
    event.preventDefault()
    event.stopPropagation()
    const currentViewer = viewer.current
    const element = viewerElement.current
    if (!currentViewer || !element) return
    const bounds = element.getBoundingClientRect()
    const point = currentViewer.viewport.pointFromPixel(
      new OpenSeadragon.Point(event.clientX - bounds.left, event.clientY - bounds.top),
    )
    const factor = Math.pow(1.002, -event.deltaY)
    currentViewer.viewport.zoomBy(factor, point)
  }

  const panImage = (deltaX: number, deltaY: number) => {
    const currentViewer = viewer.current
    if (!currentViewer) return
    const delta = currentViewer.viewport.deltaPointsFromPixels(
      new OpenSeadragon.Point(-deltaX, -deltaY),
    )
    currentViewer.viewport.panBy(delta, true)
  }

  return (
    <div className="relative h-full w-full overflow-hidden rounded-xl bg-surface">
      <div ref={viewerElement} className="absolute inset-0" aria-label={alt} />
      {hasBoxes && imageBounds && size !== null && (
        <PageImageOverlay
          bounds={imageBounds}
          size={size}
          lines={lines}
          activeIndex={activeIndex}
          onHover={onHover}
          onOpen={onOpen}
          onPan={panImage}
          onZoom={zoomImage}
        />
      )}
      <div className="absolute right-3 bottom-3 z-10 flex overflow-hidden rounded-lg bg-card/95 shadow-[0_2px_8px_rgba(42,29,16,0.18)]">
        <button
          type="button"
          className="grid size-9 place-items-center border-r border-line text-lg text-ink-soft hover:bg-surface-hover"
          onClick={() => zoomBy(1.5)}
          aria-label={zoomInLabel}
        >
          +
        </button>
        <button
          type="button"
          className="grid size-9 place-items-center border-r border-line text-lg text-ink-soft hover:bg-surface-hover"
          onClick={() => zoomBy(1 / 1.5)}
          aria-label={zoomOutLabel}
        >
          −
        </button>
        <button
          type="button"
          className="grid size-9 place-items-center text-xs font-semibold text-ink-soft hover:bg-surface-hover"
          onClick={resetZoom}
          aria-label={resetZoomLabel}
        >
          1:1
        </button>
      </div>
    </div>
  )
}
