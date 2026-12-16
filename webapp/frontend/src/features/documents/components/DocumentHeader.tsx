import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import type { StoredDocument } from '../types'
import DocumentActions from './DocumentActions'
import DocumentDescription from './DocumentDescription'

type Props = {
  document: StoredDocument
  owner: boolean
  canEdit: boolean
  canExport: boolean
  isExporting: boolean
  ratingBadge?: ReactNode
  extraActions?: ReactNode
  onRemove: () => void
  onShare: () => void
  onExportPdf: () => void
  onUpload: () => void
}

export default function DocumentHeader({
  document,
  owner,
  canEdit,
  canExport,
  isExporting,
  ratingBadge,
  extraActions,
  onRemove,
  onShare,
  onExportPdf,
  onUpload,
}: Props) {
  const { t } = useTranslation()

  return (
    <div className="flex w-full min-w-0 flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h1 className="m-0 min-w-0 font-serif text-[clamp(1.45rem,3vw,1.85rem)] leading-tight font-semibold break-words text-[#2a1d10]">
            {document.name}
          </h1>
          {ratingBadge}
        </div>
        {document.description && (
          <DocumentDescription key={document.id} description={document.description} />
        )}
      </div>
      <div className="flex w-full shrink-0 flex-wrap items-center gap-1.5 max-sm:gap-1 sm:w-auto sm:justify-end">
        <DocumentActions id={document.id} showView={false} showRemove={owner} onRemove={onRemove} />
        {owner && (
          <div className="group relative shrink-0">
            <button
              type="button"
              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-[#e8dcc8] bg-[#fffdf8] text-[#7a4d22] hover:border-[#d9c19a]"
              onClick={onShare}
              aria-label={t('documents.share.action')}
            >
              <svg
                viewBox="0 0 24 24"
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="18" cy="5" r="2.5" />
                <circle cx="6" cy="12" r="2.5" />
                <circle cx="18" cy="19" r="2.5" />
                <path d="M8.4 13.2l7.2 4.1M15.6 6.7l-7.2 4.1" />
              </svg>
            </button>
            <span
              role="tooltip"
              className="pointer-events-none absolute top-full left-1/2 z-20 mt-1.5 -translate-x-1/2 rounded-md bg-[#2a1d10] px-2 py-1 font-sans text-[0.7rem] font-semibold whitespace-nowrap text-white opacity-0 shadow-[0_4px_12px_rgba(42,29,16,0.2)] transition-opacity duration-75 group-hover:opacity-100 group-focus-within:opacity-100"
            >
              {t('documents.share.action')}
            </span>
          </div>
        )}
        <div className="group relative shrink-0">
          <button
            type="button"
            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-[#e8dcc8] bg-[#fffdf8] text-[#7a4d22] hover:border-[#d9c19a] disabled:cursor-not-allowed disabled:opacity-60"
            onClick={onExportPdf}
            disabled={isExporting || !canExport}
            aria-busy={isExporting}
            aria-label={isExporting ? t('documents.exportingPdf') : t('documents.exportPdf')}
          >
            {isExporting ? (
              <span
                className="size-3.5 animate-spin rounded-full border-2 border-[#7a4d22]/40 border-t-[#7a4d22]"
                aria-hidden="true"
              />
            ) : (
              <svg
                viewBox="0 0 24 24"
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 19V5" />
                <path d="M7 10l5-5 5 5" />
              </svg>
            )}
          </button>
          <span
            role="tooltip"
            className="pointer-events-none absolute top-full left-1/2 z-20 mt-1.5 -translate-x-1/2 rounded-md bg-[#2a1d10] px-2 py-1 font-sans text-[0.7rem] font-semibold whitespace-nowrap text-white opacity-0 shadow-[0_4px_12px_rgba(42,29,16,0.2)] transition-opacity duration-75 group-hover:opacity-100 group-focus-within:opacity-100"
          >
            {isExporting ? t('documents.exportingPdf') : t('documents.exportPdf')}
          </span>
        </div>
        {extraActions}
        {canEdit && (
          <button
            type="button"
            className="inline-flex h-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[#dfcfb2] bg-[#fffdf8] px-3 font-sans text-[0.75rem] font-bold whitespace-nowrap text-[#7a4d22] hover:bg-[#8a5a2b] hover:text-white max-sm:px-2.5"
            onClick={onUpload}
          >
            {t('documents.upload')}
          </button>
        )}
      </div>
    </div>
  )
}
