import { useTranslation } from 'react-i18next'

import { pageThumbnailUrl, type DocumentPage } from '../../../api/documents'
import { confidencePercent, levelColors } from '../transcriptionLines'
import type { PageRatings } from './pageState'
import { panelClass, panelTitleClass } from './styles'

// Left column: thumbnails of the document's images with their confidence.
export default function PageList({
  pages,
  selectedId,
  ratings,
  onSelect,
}: {
  pages: DocumentPage[]
  selectedId: string | null
  ratings: PageRatings
  onSelect: (pageId: string) => void
}) {
  const { t } = useTranslation()

  return (
    <section className={`${panelClass} p-3 max-[899px]:max-h-60`}>
      <h2 className={`${panelTitleClass} shrink-0`}>{t('documents.images')}</h2>
      {pages.length === 0 ? (
        <p className="mt-3 mb-0 font-sans text-[0.8rem] leading-5 text-ink-subtle">
          {t('documents.noImages')}
        </p>
      ) : (
        <ol className="mt-3 mb-0 grid min-h-0 flex-1 list-none gap-1.5 overflow-y-auto p-0">
          {pages.map((page) => {
            const selected = page.id === selectedId
            const rating = ratings[page.id]
            return (
              <li key={page.id}>
                <button
                  type="button"
                  className={`flex w-full cursor-pointer items-center gap-2 rounded-xl px-2 py-1.5 text-left font-sans text-[0.8rem] ${selected ? 'bg-surface-hover font-semibold text-ink shadow-[inset_0_0_0_1px_var(--color-line)]' : 'text-ink-muted hover:bg-surface'}`}
                  aria-pressed={selected}
                  onClick={() => onSelect(page.id)}
                >
                  <span className="relative h-13 w-10 shrink-0 overflow-hidden rounded-md bg-line-soft shadow-[0_1px_2px_rgba(42,29,16,0.12)]">
                    <img
                      src={pageThumbnailUrl(page.id)}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="size-full object-cover"
                      onError={(event) => {
                        event.currentTarget.style.visibility = 'hidden'
                      }}
                    />
                    <span className="absolute bottom-0.5 left-0.5 grid min-w-4 place-items-center rounded-full bg-card/95 px-1 font-sans text-[0.6rem] leading-4 font-semibold text-ink-muted">
                      {page.page_number}
                    </span>
                  </span>
                  <span className="flex min-w-0 flex-col">
                    {t('documents.image', { n: page.page_number })}
                    {rating !== undefined && (
                      <span className="inline-flex items-center gap-1.5 text-[0.7rem] font-normal text-ink-subtle">
                        <span
                          className="size-2 shrink-0 rounded-full"
                          style={{
                            backgroundColor: rating
                              ? levelColors[rating.level].stroke
                              : 'var(--color-line-muted)',
                          }}
                          aria-hidden="true"
                        />
                        {rating
                          ? t('documents.confidence', { value: confidencePercent(rating.average) })
                          : t('documents.notTranscribed')}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
