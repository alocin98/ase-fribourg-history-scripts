import { useTranslation } from 'react-i18next'

import type { EntitySummary, RecognizedEntity } from '../types'

type Props = {
  entity: RecognizedEntity
  loading: boolean
  failed: boolean
  result: EntitySummary | null
  onClose: () => void
}

export default function EntitySummaryCard({ entity, loading, failed, result, onClose }: Props) {
  const { t } = useTranslation()

  return (
    <aside className="absolute right-5 bottom-5 left-5 z-30 max-h-[45%] overflow-y-auto rounded-xl border border-[#e8dcc8] bg-[#fcf8f0] p-3 text-sm text-[#4a3b2a] shadow-[0_14px_35px_rgba(42,29,16,0.2)]">
      <button
        type="button"
        className="absolute top-2 right-2 cursor-pointer rounded-md px-2 py-0.5 text-[#6b5a45] hover:bg-[#efe6d6]"
        aria-label={t('documents.entities.closeSummary')}
        onClick={onClose}
      >
        ×
      </button>
      <p className="m-0 pr-7 text-xs font-semibold tracking-wide text-[#6b5a45] uppercase">
        {t(`documents.entities.${entity.label}`)} · Wikipedia
      </p>
      {loading ? (
        <p className="mt-2 mb-0">{t('documents.entities.summaryLoading')}</p>
      ) : failed ? (
        <p className="mt-2 mb-0 text-[#b91c1c]">{t('documents.entities.summaryFailed')}</p>
      ) : !result?.found ? (
        <p className="mt-2 mb-0">{t('documents.entities.summaryMissing')}</p>
      ) : (
        <div className="mt-2 flex gap-3">
          {result.thumbnail_url && (
            <img
              className="size-16 shrink-0 rounded-lg object-cover"
              src={result.thumbnail_url}
              alt=""
            />
          )}
          <div className="min-w-0">
            <h3 className="m-0 pr-5 text-sm font-bold text-[#33251a]">
              {result.title ?? entity.text}
            </h3>
            {result.summary && <p className="mt-1 mb-0 leading-5">{result.summary}</p>}
            {result.url && (
              <a
                className="mt-2 inline-block font-semibold text-[#8a5a2b] hover:underline"
                href={result.url}
                target="_blank"
                rel="noreferrer"
              >
                {t('documents.entities.readWikipedia')}
              </a>
            )}
          </div>
        </div>
      )}
    </aside>
  )
}
