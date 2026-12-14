import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { pageThumbnailUrl } from '../api/documents'
import type { DocumentPage } from '../types'

type Props = {
  pages: DocumentPage[]
  selectedId: string | null
  onSelect: (pageId: string) => void
  renderPageMeta?: (page: DocumentPage) => ReactNode
}

export default function PageList({ pages, selectedId, onSelect, renderPageMeta }: Props) {
  const { t } = useTranslation()

  return (
    <section className="flex min-h-0 flex-col overflow-hidden rounded-[1.25rem] bg-[#fffdf8] p-3 shadow-[0_10px_28px_rgba(42,29,16,0.06)] max-[899px]:max-h-60">
      <h2 className="m-0 shrink-0 font-sans text-[0.72rem] font-semibold tracking-[0.08em] text-[#6b5a45] uppercase">
        {t('documents.images')}
      </h2>
      {pages.length === 0 ? (
        <p className="mt-3 mb-0 font-sans text-[0.8rem] leading-5 text-[#6b5a45]">
          {t('documents.noImages')}
        </p>
      ) : (
        <ol className="mt-3 mb-0 grid min-h-0 flex-1 list-none gap-1.5 overflow-y-auto p-0">
          {pages.map((page) => {
            const label = t('documents.image', { n: page.page_number })
            const selected = page.id === selectedId
            return (
              <li key={page.id}>
                <button
                  type="button"
                  className={`flex w-full cursor-pointer items-center gap-2 rounded-xl px-2 py-1.5 text-left font-sans text-[0.8rem] ${selected ? 'bg-[#f1e9da] font-semibold text-[#2a1d10] shadow-[inset_0_0_0_1px_#e8dcc8]' : 'text-[#4a3b2a] hover:bg-[#faf5ec]'}`}
                  aria-pressed={selected}
                  onClick={() => onSelect(page.id)}
                >
                  <span className="relative h-13 w-10 shrink-0 overflow-hidden rounded-md bg-[#efe6d6] shadow-[0_1px_2px_rgba(42,29,16,0.12)]">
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
                    <span className="absolute bottom-0.5 left-0.5 grid min-w-4 place-items-center rounded-full bg-[#fffdf8]/95 px-1 font-sans text-[0.6rem] leading-4 font-semibold text-[#4a3b2a]">
                      {page.page_number}
                    </span>
                  </span>
                  <span className="flex min-w-0 flex-col">
                    {label}
                    {renderPageMeta?.(page)}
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
