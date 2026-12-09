import { useTranslation } from 'react-i18next'

import type { EntityInfoState } from './useEntityInfo'

// Floating card with the Wikipedia summary of the clicked entity.
export default function EntitySummaryCard({
  info,
  onClose,
}: {
  info: EntityInfoState
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { entity, result } = info

  return (
    <aside className="absolute right-5 bottom-5 left-5 z-30 max-h-[45%] overflow-y-auto rounded-xl border border-line bg-surface-soft p-3 text-sm text-ink-muted shadow-[0_14px_35px_rgba(42,29,16,0.2)]">
      <button
        type="button"
        className="absolute top-2 right-2 cursor-pointer rounded-md px-2 py-0.5 text-ink-subtle hover:bg-line-soft"
        aria-label={t('documents.entities.closeSummary')}
        onClick={onClose}
      >
        ×
      </button>
      <p className="m-0 pr-7 text-xs font-semibold tracking-wide text-ink-subtle uppercase">
        {t(`documents.entities.${entity.label}`)} · Wikipedia
      </p>
      {info.loading ? (
        <p className="mt-2 mb-0">{t('documents.entities.summaryLoading')}</p>
      ) : info.failed ? (
        <p className="mt-2 mb-0 text-confidence-low-text">
          {t('documents.entities.summaryFailed')}
        </p>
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
            <h3 className="m-0 pr-5 text-sm font-bold text-ink-soft">
              {result.title ?? entity.text}
            </h3>
            {result.summary && <p className="mt-1 mb-0 leading-5">{result.summary}</p>}
            {result.url && (
              <a
                className="mt-2 inline-block font-semibold text-accent hover:underline"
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
