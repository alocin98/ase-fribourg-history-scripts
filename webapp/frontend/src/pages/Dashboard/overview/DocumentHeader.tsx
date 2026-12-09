import { useTranslation } from 'react-i18next'

import type { StoredDocument } from '../../../api/documents'
import DocumentActions from '../DocumentActions'
import DocumentRating from '../DocumentRating'
import type { Rating } from '../transcriptionLines'
import DocumentDescription from './DocumentDescription'
import { ExportIcon, ShareIcon } from './icons'
import TooltipIconButton from './TooltipIconButton'

// Title, rating and description of the document, with its actions on the right.
export default function DocumentHeader({
  document,
  rating,
  ratedCount,
  pageCount,
  owner,
  canEdit,
  isExporting,
  transcribeCount,
  showTranscribe,
  transcribeDisabled,
  onRemove,
  onShare,
  onExport,
  onTranscribeRemaining,
  onUpload,
}: {
  document: StoredDocument
  rating: Rating | null
  ratedCount: number
  pageCount: number
  owner: boolean
  canEdit: boolean
  isExporting: boolean
  transcribeCount: number
  showTranscribe: boolean
  transcribeDisabled: boolean
  onRemove: () => void
  onShare: () => void
  onExport: () => void
  onTranscribeRemaining: () => void
  onUpload: () => void
}) {
  const { t } = useTranslation()
  const exportLabel = isExporting ? t('documents.exportingPdf') : t('documents.exportPdf')

  return (
    <div className="flex w-full min-w-0 flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h1 className="m-0 min-w-0 font-serif text-[clamp(1.45rem,3vw,1.85rem)] leading-tight font-semibold break-words text-ink">
            {document.name}
          </h1>
          {rating && <DocumentRating rating={rating} rated={ratedCount} total={pageCount} />}
        </div>
        {document.description && (
          <DocumentDescription key={document.id} text={document.description} />
        )}
      </div>
      <div className="flex w-full shrink-0 flex-wrap items-center gap-1.5 max-sm:gap-1 sm:w-auto sm:justify-end">
        <DocumentActions id={document.id} showView={false} showRemove={owner} onRemove={onRemove} />
        {owner && (
          <TooltipIconButton label={t('documents.share.action')} onClick={onShare}>
            <ShareIcon />
          </TooltipIconButton>
        )}
        <TooltipIconButton
          label={exportLabel}
          onClick={onExport}
          disabled={isExporting || pageCount === 0}
          busy={isExporting}
        >
          {isExporting ? (
            <span
              className="size-3.5 animate-spin rounded-full border-2 border-accent-strong/40 border-t-accent-strong"
              aria-hidden="true"
            />
          ) : (
            <ExportIcon />
          )}
        </TooltipIconButton>
        {canEdit && showTranscribe && (
          <button
            type="button"
            className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-accent px-3 font-sans text-[0.75rem] font-bold whitespace-nowrap text-white hover:bg-accent-deep disabled:cursor-not-allowed disabled:opacity-70 max-sm:px-2.5"
            disabled={transcribeDisabled}
            onClick={onTranscribeRemaining}
          >
            <span className="max-sm:hidden">
              {t('documents.transcribeRemaining', { count: transcribeCount })}
            </span>
            <span className="sm:hidden">
              {t('documents.transcribeRemainingShort', { count: transcribeCount })}
            </span>
          </button>
        )}
        {canEdit && (
          <button
            type="button"
            className="inline-flex h-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-line-strong bg-card px-3 font-sans text-[0.75rem] font-bold whitespace-nowrap text-accent-strong hover:bg-accent hover:text-white max-sm:px-2.5"
            onClick={onUpload}
          >
            {t('documents.upload')}
          </button>
        )}
      </div>
    </div>
  )
}
