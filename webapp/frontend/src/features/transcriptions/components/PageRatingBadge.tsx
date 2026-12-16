import { useTranslation } from 'react-i18next'

import { confidencePercent, levelColors, type Rating } from '../utils/transcriptionLines'

type Props = {
  rating: Rating | null | undefined
}

export default function PageRatingBadge({ rating }: Props) {
  const { t } = useTranslation()
  if (rating === undefined) return null

  return (
    <span className="inline-flex items-center gap-1.5 text-[0.7rem] font-normal text-[#6b5a45]">
      <span
        className="size-2 shrink-0 rounded-full"
        style={{ backgroundColor: rating ? levelColors[rating.level].stroke : '#dccdb3' }}
        aria-hidden="true"
      />
      {rating
        ? t('documents.confidence', { value: confidencePercent(rating.average) })
        : t('documents.notTranscribed')}
    </span>
  )
}
