import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import DashboardLayout from '@/components/layouts/DashboardLayout'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import {
  DocumentHeader,
  pageImageInfoUrl,
  pageImageUrl,
  PageList,
  ShareDialog,
  UploadDocumentDialog,
  useDocument,
} from '@/features/documents'
import {
  DocumentRating,
  LineDialog,
  PageImagePanel,
  PageRatingBadge,
  TranscriptionPanel,
  TranscriptionProgress,
  TranscriptionSearch,
  useDocumentTranscriptions,
  useEntitySummary,
  type TranscriptionLineData,
} from '@/features/transcriptions'

// Remount on documentId change so all hooks and active polls reset cleanly.
export default function DocumentOverviewRoute() {
  const { documentId = '' } = useParams()
  return <DocumentOverviewContent key={documentId} documentId={documentId} />
}

// Three columns show image names, the selected image, and its transcription.
function DocumentOverviewContent({ documentId }: { documentId: string }) {
  const { t } = useTranslation()
  const [isUploadOpen, setIsUploadOpen] = useState(false)
  const [isShareOpen, setIsShareOpen] = useState(false)
  // Hovered line and hover source, or the line open in the dialog, for a given page.
  const [hover, setHover] = useState<{
    pageId: string
    index: number
    from: 'text' | 'image'
  } | null>(null)
  const [opened, setOpened] = useState<{ pageId: string; index: number } | null>(null)
  const onPageDeletedRef = useRef<((pageId: string) => void) | null>(null)

  const doc = useDocument({
    documentId,
    onPageDeleted: (pageId) => onPageDeletedRef.current?.(pageId),
  })
  const pageIds = useMemo(() => doc.pages.map((page) => page.id), [doc.pages])
  const transcriptions = useDocumentTranscriptions({
    documentId,
    pageIds,
    selectedPageId: doc.selectedId,
  })
  const entitySummary = useEntitySummary()

  useLayoutEffect(() => {
    onPageDeletedRef.current = (pageId) => {
      transcriptions.forgetPage(pageId)
      setHover(null)
      setOpened(null)
      entitySummary.clear(pageId)
    }
  })

  const hovered = hover !== null && hover.pageId === doc.selectedId ? hover : null
  const openedIndex = opened !== null && opened.pageId === doc.selectedId ? opened.index : null

  // Hover takes priority over the open dialog, followed by the search result.
  let activeIndex: number | null = doc.focused?.index ?? null
  if (openedIndex !== null) activeIndex = openedIndex
  if (hovered !== null) activeIndex = hovered.index

  let activeLine: TranscriptionLineData | null = null
  let hasBoxes = false
  for (const line of transcriptions.lines) {
    if (line.index === activeIndex) activeLine = line
    if (line.bbox !== null) hasBoxes = true
  }

  const imageSrc = doc.selectedId ? pageImageUrl(documentId, doc.selectedId) : ''
  const imageInfoSrc = doc.selectedId ? pageImageInfoUrl(doc.selectedId) : ''
  // Seules les lignes détectées par le modèle (transcription complète) se corrigent.
  const canEditText =
    doc.canEdit &&
    !!transcriptions.shownText?.complete &&
    transcriptions.lines.length > 0 &&
    !transcriptions.isPending &&
    transcriptions.documentJob === null

  const hoverLine = (from: 'text' | 'image', index: number | null) => {
    if (index === null || !doc.selectedId) setHover(null)
    else setHover({ pageId: doc.selectedId, index, from })
  }
  const openLine = (index: number) => {
    if (doc.selectedId) setOpened({ pageId: doc.selectedId, index })
  }

  return (
    <DashboardLayout
      headerCenter={documentId ? <TranscriptionSearch documentId={documentId} /> : undefined}
    >
      <main className="flex h-full min-h-0 flex-col overflow-hidden px-5 py-6 max-[899px]:overflow-y-auto sm:px-8 lg:px-10">
        {doc.document === undefined ? (
          <p className="m-0 font-sans text-[1rem] text-[#6b5a45]">{t('common.loading')}</p>
        ) : doc.document === null ? (
          <p className="m-0 font-sans text-[1rem] text-[#6b5a45]">{t('documents.missing')}</p>
        ) : (
          <>
            <DocumentHeader
              document={doc.document}
              owner={doc.owner}
              canEdit={doc.canEdit}
              canExport={doc.pages.length > 0}
              isExporting={doc.isExporting}
              ratingBadge={
                transcriptions.documentRating && (
                  <DocumentRating
                    rating={transcriptions.documentRating}
                    rated={transcriptions.ratedCount}
                    total={doc.pages.length}
                  />
                )
              }
              extraActions={
                doc.canEdit &&
                (transcriptions.remainingIds.length > 0 || transcriptions.documentJob) && (
                  <button
                    type="button"
                    className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#8a5a2b] px-3 font-sans text-[0.75rem] font-bold whitespace-nowrap text-white hover:bg-[#6e4520] disabled:cursor-not-allowed disabled:opacity-70 max-sm:px-2.5"
                    disabled={
                      transcriptions.documentJob !== null || transcriptions.pendingIds.length > 0
                    }
                    onClick={() => {
                      void transcriptions.transcribeRemaining()
                    }}
                  >
                    <span className="max-sm:hidden">
                      {t('documents.transcribeRemaining', { count: transcriptions.buttonCount })}
                    </span>
                    <span className="sm:hidden">
                      {t('documents.transcribeRemainingShort', {
                        count: transcriptions.buttonCount,
                      })}
                    </span>
                  </button>
                )
              }
              onRemove={doc.removeDocument}
              onShare={() => setIsShareOpen(true)}
              onExportPdf={() => {
                void doc.exportPdf()
              }}
              onUpload={() => setIsUploadOpen(true)}
            />

            {transcriptions.documentJob && (
              <TranscriptionProgress
                done={transcriptions.doneCount}
                total={transcriptions.documentJob.pageIds.length}
              />
            )}
            {transcriptions.documentJobError && (
              <p className="mt-4 mb-0 text-[0.9rem] text-[#dc2626]" role="alert">
                {t(
                  transcriptions.documentJobError === 'notFound'
                    ? 'errors.transcriptionJobNotFound'
                    : 'errors.documentTranscriptionFailed',
                )}
              </p>
            )}
            {doc.exportError && (
              <p className="mt-4 mb-0 text-[0.9rem] text-[#dc2626]" role="alert">
                {t('errors.exportPdfFailed')}
              </p>
            )}
            {doc.deletePageError && (
              <p className="mt-4 mb-0 text-[0.9rem] text-[#dc2626]" role="alert">
                {t('errors.deletePageFailed')}
              </p>
            )}
            {doc.deleteError && (
              <p className="mt-4 mb-0 text-[0.9rem] text-[#dc2626]" role="alert">
                {t('errors.deleteFailed')}
              </p>
            )}

            <div className="mt-6 grid min-h-0 flex-1 grid-cols-1 items-stretch gap-4 overflow-hidden max-[899px]:flex-none max-[899px]:overflow-visible min-[900px]:grid-cols-[10.5rem_minmax(0,1fr)_minmax(0,1.45fr)]">
              <PageList
                pages={doc.pages}
                selectedId={doc.selectedId}
                onSelect={(pageId) => {
                  doc.selectPage(pageId)
                  if (pageId !== transcriptions.editingId) transcriptions.cancelEditing()
                }}
                renderPageMeta={(page) => (
                  <PageRatingBadge rating={transcriptions.pageRatings[page.id]} />
                )}
              />

              <PageImagePanel
                pageId={doc.selectedId}
                pageNumber={doc.selectedPageNumber}
                tileSource={imageInfoSrc}
                imageSize={transcriptions.imageSize}
                lines={transcriptions.lines}
                hasTranscription={Boolean(transcriptions.shownText)}
                activeIndex={activeIndex}
                canEdit={doc.canEdit}
                showTranscribe={transcriptions.selectedNeedsWork || transcriptions.isPending}
                isPending={transcriptions.isPending}
                transcribeDisabled={
                  !doc.selectedId || transcriptions.isPending || transcriptions.documentJob !== null
                }
                extraActions={
                  doc.selectedId && (
                    <button
                      type="button"
                      className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[#f3d0d0] bg-[#fffdf8] px-4 font-sans text-[0.8rem] font-bold text-[#dc2626] hover:border-[#dc2626] disabled:cursor-not-allowed disabled:opacity-60"
                      onClick={() => doc.requestDeletePage(doc.selectedId!)}
                      disabled={
                        doc.isDeletingPage ||
                        transcriptions.isSavingEdit ||
                        transcriptions.documentJob !== null
                      }
                    >
                      <svg
                        viewBox="0 0 24 24"
                        width="15"
                        height="15"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        aria-hidden="true"
                      >
                        <path d="M5 7h14" />
                        <path d="M9 7V5h6v2" />
                        <path d="M8 7l1 12h6l1-12" />
                      </svg>
                      {t('documents.deleteImage')}
                    </button>
                  )
                }
                onHover={(index) => hoverLine('image', index)}
                onOpen={openLine}
                onTranscribe={() => {
                  void transcriptions.transcribeCurrentPage()
                }}
              />

              <TranscriptionPanel
                pageId={doc.selectedId}
                imageSrc={imageSrc}
                imageSize={transcriptions.imageSize}
                transcription={transcriptions.shownText}
                lines={transcriptions.lines}
                layout={transcriptions.layout}
                hasBoxes={hasBoxes}
                activeIndex={activeIndex}
                activeLine={activeLine}
                revealFromImage={hovered?.from === 'image'}
                focusedIndex={doc.focused?.index ?? null}
                waiting={transcriptions.waiting}
                failed={transcriptions.failed}
                lostJob={transcriptions.lostJob}
                canEditText={canEditText}
                isEditing={transcriptions.isEditing}
                isSavingEdit={transcriptions.isSavingEdit}
                editError={transcriptions.editError}
                entityInfo={entitySummary.entityInfo}
                onHover={(index) => hoverLine('text', index)}
                onOpen={openLine}
                onStartEditing={() => {
                  transcriptions.startEditing()
                  setHover(null)
                  entitySummary.clear()
                }}
                onSaveEditing={(updates) => {
                  if (doc.selectedId) void transcriptions.saveTranscription(doc.selectedId, updates)
                }}
                onCancelEditing={transcriptions.cancelEditing}
                onEntityInspect={(entity) => entitySummary.inspect(entity, doc.selectedId)}
                onEntityClose={() => entitySummary.clear()}
              />
            </div>
          </>
        )}
      </main>

      {openedIndex !== null && (
        <LineDialog
          src={imageSrc}
          size={transcriptions.imageSize}
          lines={transcriptions.layout ? transcriptions.layout.ordered : transcriptions.lines}
          index={openedIndex}
          numbers={transcriptions.layout?.numbers}
          total={transcriptions.layout?.rowCount}
          onNavigate={openLine}
          onClose={() => setOpened(null)}
        />
      )}

      {isUploadOpen && (
        <UploadDocumentDialog
          documentId={documentId}
          onUploaded={doc.handlePagesUploaded}
          onClose={() => setIsUploadOpen(false)}
        />
      )}

      {doc.pageToDelete !== null && (
        <ConfirmDialog
          title={t('documents.confirmDeleteImage')}
          message={t('documents.confirmDeleteImageHint', { n: doc.pageToDeleteNumber ?? '' })}
          confirmLabel={t('documents.deleteImage')}
          busy={doc.isDeletingPage}
          onConfirm={() => {
            void doc.confirmDeletePage()
          }}
          onClose={doc.cancelDeletePage}
        />
      )}

      {isShareOpen && <ShareDialog documentId={documentId} onClose={() => setIsShareOpen(false)} />}
    </DashboardLayout>
  )
}
