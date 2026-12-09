import type { BBox } from '../../api/transcription'

type Props = {
  src: string
  size: [number, number]
  bbox: BBox
  // Maximum crop height. Width follows the line's aspect ratio.
  maxHeightRem: number
  label: string
}

// Crop the background image to the line's bounding box.
export default function LineCrop({ src, size: [width, height], bbox, maxHeightRem, label }: Props) {
  const [left, top, right, bottom] = bbox
  const cropWidth = Math.max(right - left, 1)
  const cropHeight = Math.max(bottom - top, 1)

  // Scale the full image until the bounding box fills the container.
  const zoomX = (width / cropWidth) * 100
  const zoomY = (height / cropHeight) * 100
  // Then shift the image so the bounding box and container corners line up.
  // In CSS, 0% aligns the image's left edge and 100% aligns its right edge.
  let positionX = 0
  if (width !== cropWidth) positionX = (left / (width - cropWidth)) * 100
  let positionY = 0
  if (height !== cropHeight) positionY = (top / (height - cropHeight)) * 100

  return (
    <div
      className="max-w-full rounded-md bg-card bg-no-repeat shadow-[inset_0_0_0_1px_var(--color-line)]"
      style={{
        width: `min(100%, ${maxHeightRem * (cropWidth / cropHeight)}rem)`,
        aspectRatio: `${cropWidth} / ${cropHeight}`,
        backgroundImage: `url("${src}")`,
        backgroundSize: `${zoomX}% ${zoomY}%`,
        backgroundPosition: `${positionX}% ${positionY}%`,
      }}
      role="img"
      aria-label={label}
    />
  )
}
