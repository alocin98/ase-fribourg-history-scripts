import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import type { TranscriptionLine } from '../types'
import PageImage from './PageImage'
import PageRating from './PageRating'

type Props = {
  pageId: string | null
  pageNumber?: number
  tileSource: string
  imageSize: [number, number] | null
  lines: TranscriptionLine[]
  hasTranscription: boolean
  activeIndex: number | null
  canEdit: boolean
  showTranscribe: boolean
  isPending: boolean
  transcribeDisabled: boolean
  extraActions?: ReactNode
  onHover: (index: number | null) => void
  onOpen: (index: number) => void
  onTranscribe: () => void
}

export default function PageImagePanel({
  pageId,
  pageNumber,
  tileSource,
  imageSize,
  lines,
  hasTranscription,
  activeIndex,
  canEdit,
  showTranscribe,
  isPending,
  transcribeDisabled,
  extraActions,
  onHover,
  onOpen,
  onTranscribe,
}: Props) {
  const { t } = useTranslation()

  return (
    <section className="flex min-h-0 flex-col overflow-hidden rounded-[1.25rem] bg-[#fffdf8] p-3 shadow-[0_10px_28px_rgba(42,29,16,0.06)] max-[899px]:h-[65dvh] max-[899px]:min-h-[22rem]">
      {hasTranscription && lines.length > 0 && <PageRating lines={lines} />}
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-xl bg-[#fffdf8]">
        {pageId && (
          <PageImage
            key={pageId}
            tileSource={tileSource}
            alt={t('documents.image', { n: pageNumber ?? '' })}
            zoomInLabel={t('documents.zoomIn')}
            zoomOutLabel={t('documents.zoomOut')}
            resetZoomLabel={t('documents.resetZoom')}
            size={imageSize}
            lines={lines}
            activeIndex={activeIndex}
            onHover={onHover}
            onOpen={onOpen}
          />
        )}
      </div>
      {canEdit && pageId && (
        <div className="mt-3 flex shrink-0 flex-wrap items-center justify-center gap-2">
          {showTranscribe && (
            <button
              type="button"
              className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-full bg-[#8a5a2b] px-4 font-sans text-[0.8rem] font-bold text-white hover:bg-[#6e4520] disabled:cursor-not-allowed disabled:opacity-60"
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
          {extraActions}
        </div>
      )}
    </section>
  )
}
