import { useTranslation } from 'react-i18next'

type Props = {
  done: number
  total: number
}

export default function TranscriptionProgress({ done, total }: Props) {
  const { t } = useTranslation()

  return (
    <div
      className="mx-auto mt-3 flex w-full max-w-sm items-center gap-2.5 rounded-full border border-[#e8dcc8] bg-[#fffdf8] px-4 py-1.5 shadow-[0_4px_12px_rgba(42,29,16,0.05)]"
      aria-live="polite"
    >
      <span
        className="size-3 shrink-0 animate-spin rounded-full border-2 border-[#8a5a2b]/25 border-t-[#8a5a2b]"
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3 font-sans">
          <span className="truncate text-[0.75rem] font-semibold text-[#2a1d10]">
            {t('documents.progress.label')}
          </span>
          <span className="shrink-0 text-[0.7rem] text-[#6b5a45] tabular-nums">
            {t('documents.progress.count', { done, total })}
          </span>
        </div>
        <div
          className="mt-1 h-1 overflow-hidden rounded-full bg-[#f1e9da]"
          role="progressbar"
          aria-label={t('documents.progress.label')}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
        >
          <div
            className="h-full min-w-1 rounded-full bg-gradient-to-r from-[#b98a52] to-[#8a5a2b] transition-[width] duration-700 ease-out"
            style={{ width: `${total ? (done / total) * 100 : 0}%` }}
          />
        </div>
      </div>
    </div>
  )
}
