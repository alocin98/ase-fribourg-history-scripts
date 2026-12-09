import { useTranslation } from 'react-i18next'

import type { TranscriptionLine as TranscriptionLineData } from '../../../api/transcription'
import PageImage from '../PageImage'
import PageRating from '../PageRating'
import { TrashIcon } from './icons'
import { panelClass } from './styles'

// Middle column: the selected image with its line boxes, and the page actions.
export default function PageViewer({
  tileSource,
  pageNumber,
  size,
  lines,
  showRating,
  activeIndex,
  canEdit,
  showTranscribe,
  isPending,
  transcribeDisabled,
  deleteDisabled,
  onHover,
  onOpen,
  onTranscribe,
  onDelete,
}: {
  tileSource: string | null
  pageNumber: number | undefined
  size: [number, number] | null
  lines: TranscriptionLineData[]
  showRating: boolean
  activeIndex: number | null
  canEdit: boolean
  showTranscribe: boolean
  isPending: boolean
  transcribeDisabled: boolean
  deleteDisabled: boolean
  onHover: (index: number | null) => void
  onOpen: (index: number) => void
  onTranscribe: () => void
  onDelete: () => void
}) {
  const { t } = useTranslation()

  return (
    <section className={`${panelClass} p-3 max-[899px]:h-[65dvh] max-[899px]:min-h-[22rem]`}>
      {showRating && <PageRating lines={lines} />}
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-xl bg-card">
        {tileSource && (
          <PageImage
            key={tileSource}
            tileSource={tileSource}
            alt={t('documents.image', { n: pageNumber ?? '' })}
            zoomInLabel={t('documents.zoomIn')}
            zoomOutLabel={t('documents.zoomOut')}
            resetZoomLabel={t('documents.resetZoom')}
            size={size}
            lines={lines}
            activeIndex={activeIndex}
            onHover={onHover}
            onOpen={onOpen}
          />
        )}
      </div>
      {canEdit && tileSource && (
        <div className="mt-3 flex shrink-0 flex-wrap items-center justify-center gap-2">
          {showTranscribe && (
            <button
              type="button"
              className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-full bg-accent px-4 font-sans text-[0.8rem] font-bold text-white hover:bg-accent-deep disabled:cursor-not-allowed disabled:opacity-60"
              onClick={onTranscribe}
              disabled={transcribeDisabled}
            >
              {isPending && (
                <span
                  className="size-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white"
                  aria-hidden="true"
                />
              )}
              {isPending ? t('documents.transcribing') : t('documents.transcribe')}
            </button>
          )}
          <button
            type="button"
            className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-danger-line bg-card px-4 font-sans text-[0.8rem] font-bold text-danger hover:border-danger disabled:cursor-not-allowed disabled:opacity-60"
            onClick={onDelete}
            disabled={deleteDisabled}
          >
            <TrashIcon />
            {t('documents.deleteImage')}
          </button>
        </div>
      )}
    </section>
  )
}
