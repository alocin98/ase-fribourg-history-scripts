import { useTranslation } from 'react-i18next'

import type { TranscriptionLine } from '../../api/transcription'
import LineCrop from './LineCrop'
import { confidenceLevel, confidencePercent, levelColors } from './transcriptionLines'

type Props = {
  src: string
  size: [number, number] | null
  line: TranscriptionLine | null
  // Numéro affiché de la ligne ; par défaut son index dans le modèle.
  number?: number
}

const STRIP_HEIGHT_REM = 3.5

// Bande fixe au-dessus du texte : l'extrait de l'image d'où vient la ligne active.
export default function LineSource({ src, size, line, number }: Props) {
  const { t } = useTranslation()

  if (!line || !line.bbox || !size) {
    return (
      <div className="grid h-[5.5rem] shrink-0 place-items-center rounded-xl border border-dashed border-[#e8dcc8] px-3 text-center font-sans text-[0.8rem] text-[#a8957b]">
        {t('documents.lineSourceHint')}
      </div>
    )
  }

  const level = confidenceLevel(line.confidence)
  const n = number ?? line.index

  return (
    <div className="flex h-[5.5rem] shrink-0 flex-col justify-center gap-1.5 rounded-xl bg-[#faf5ec] px-3 py-2">
      <LineCrop
        src={src}
        size={size}
        bbox={line.bbox}
        maxHeightRem={STRIP_HEIGHT_REM}
        label={t('documents.lineSource', { n })}
      />
      <p className="m-0 flex items-center gap-2 font-sans text-[0.72rem] text-[#6b5a45]">
        <span>{t('documents.lineSource', { n })}</span>
        {line.confidence !== null && (
          <span className={`rounded-full px-1.5 font-semibold ${levelColors[level].chip}`}>
            {t('documents.confidence', { value: confidencePercent(line.confidence) })}
          </span>
        )}
      </p>
    </div>
  )
}
