import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import type { TranscriptionLine as Line } from '../../api/transcription'
import { highlightedText } from './highlightedText'
import { confidenceLevel, confidencePercent, levelColors } from './transcriptionLines'
import type { LineEntity } from './entities'

type Props = {
  line: Line
  active: boolean
  // Vrai quand la ligne est activée depuis l'image : on la ramène dans la zone visible.
  reveal: boolean
  onHover: (index: number | null) => void
  onOpen: (index: number) => void
  onEntityInspect?: (entity: LineEntity) => void
  entities?: LineEntity[]
}

// Une ligne de transcription, reliée à son cadre sur l'image au survol ; un clic l'ouvre.
export default function TranscriptionLine({
  line,
  active,
  reveal,
  onHover,
  onOpen,
  onEntityInspect,
  entities = [],
}: Props) {
  const { t } = useTranslation()
  const ref = useRef<HTMLButtonElement>(null)
  const level = confidenceLevel(line.confidence)

  useEffect(() => {
    if (active && reveal) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [active, reveal])

  return (
    <li>
      <button
        ref={ref}
        type="button"
        className={`group grid w-full cursor-pointer grid-cols-[1.75rem_minmax(0,1fr)_auto] items-baseline gap-2 rounded-lg px-2 py-1 text-left font-sans text-[0.98rem] leading-7 text-[#33251a] ${active ? 'bg-[#f5ead6]' : 'hover:bg-[#faf5ec]'}`}
        aria-haspopup="dialog"
        onMouseEnter={() => onHover(line.index)}
        onMouseLeave={() => onHover(null)}
        onFocus={() => onHover(line.index)}
        onBlur={() => onHover(null)}
        onClick={() => onOpen(line.index)}
      >
        <span className="text-right font-sans text-[0.72rem] text-[#a8957b] tabular-nums">
          {line.index}
        </span>
        <span className="break-words whitespace-pre-wrap">
          {line.text ? (
            highlightedText(
              line.text,
              entities,
              (kind) => t(`documents.entities.${kind}`),
              onEntityInspect,
            )
          ) : (
            <span className="text-[#a8957b]">—</span>
          )}
        </span>
        {line.confidence !== null && (
          <span
            className={`rounded-full px-2 py-0.5 text-[0.7rem] font-semibold tabular-nums ${levelColors[level].chip} ${active || level === 'low' ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'}`}
            title={t('documents.confidenceHint')}
          >
            {t('documents.confidence', { value: confidencePercent(line.confidence) })}
          </span>
        )}
      </button>
    </li>
  )
}
