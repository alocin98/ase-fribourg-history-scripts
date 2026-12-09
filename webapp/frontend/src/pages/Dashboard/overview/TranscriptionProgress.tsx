import { useTranslation } from 'react-i18next'

// Progress bar shown while the whole document is being transcribed.
export default function TranscriptionProgress({ done, total }: { done: number; total: number }) {
  const { t } = useTranslation()

  return (
    <div
      className="mx-auto mt-3 flex w-full max-w-sm items-center gap-2.5 rounded-full border border-line bg-card px-4 py-1.5 shadow-[0_4px_12px_rgba(42,29,16,0.05)]"
      aria-live="polite"
    >
      <span
        className="size-3 shrink-0 animate-spin rounded-full border-2 border-accent/25 border-t-accent"
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3 font-sans">
          <span className="truncate text-[0.75rem] font-semibold text-ink">
            {t('documents.progress.label')}
          </span>
          <span className="shrink-0 text-[0.7rem] text-ink-subtle tabular-nums">
            {t('documents.progress.count', { done, total })}
          </span>
        </div>
        <div
          className="mt-1 h-1 overflow-hidden rounded-full bg-surface-hover"
          role="progressbar"
          aria-label={t('documents.progress.label')}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
        >
          <div
            className="h-full min-w-1 rounded-full bg-gradient-to-r from-accent-light to-accent transition-[width] duration-700 ease-out"
            style={{ width: `${total ? (done / total) * 100 : 0}%` }}
          />
        </div>
      </div>
    </div>
  )
}
