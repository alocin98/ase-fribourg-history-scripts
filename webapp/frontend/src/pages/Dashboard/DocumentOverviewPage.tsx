import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import {
  canEditDocument,
  deleteDocument,
  deletePage,
  exportDocumentPdf,
  getDocument,
  isDocumentOwner,
  listPages,
  pageImageInfoUrl,
  pageImageUrl,
  type DocumentPage,
  type StoredDocument,
} from '../../api/documents'
import { getActiveJobs } from '../../api/transcription'
import ConfirmDialog from '../../components/ConfirmDialog'
import DocumentsFrame from './DocumentsFrame'
import { entitiesByLine } from './entities'
import LineDialog from './LineDialog'
import DocumentHeader from './overview/DocumentHeader'
import EntitySummaryCard from './overview/EntitySummaryCard'
import PageList from './overview/PageList'
import { needsWork, rateDocument } from './overview/pageState'
import PageViewer from './overview/PageViewer'
import TranscriptionPanel from './overview/TranscriptionPanel'
import TranscriptionProgress from './overview/TranscriptionProgress'
import UploadDialog from './overview/UploadDialog'
import { useEntityInfo } from './overview/useEntityInfo'
import { usePageTranscriptions } from './overview/usePageTranscriptions'
import { useTranscriptionEditing } from './overview/useTranscriptionEditing'
import { pageLayout } from './pageLayout'
import ShareDialog from './ShareDialog'
import { linesOf } from './transcriptionLines'

const SHOW_ENTITIES_KEY = 'ase_show_entities'

type LineRef = { pageId: string; index: number }

function ErrorMessage({ children }: { children: string }) {
  return (
    <p className="mt-4 mb-0 text-[0.9rem] text-danger" role="alert">
      {children}
    </p>
  )
}

// The content is keyed by document so that opening another document (for example from
// the search bar) starts from a fresh state, while the surrounding frame stays mounted.
export default function DocumentOverviewPage() {
  const { documentId = '' } = useParams()
  return (
    <DocumentsFrame>
      <DocumentOverview key={documentId} documentId={documentId} />
    </DocumentsFrame>
  )
}

// Three columns show image names, the selected image, and its transcription.
// The state lives in the hooks of `overview/`, and each column is its own component.
function DocumentOverview({ documentId }: { documentId: string }) {
  const { t } = useTranslation()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  // undefined while loading, null if the document was not found.
  const [document, setDocument] = useState<StoredDocument | null | undefined>(undefined)
  const [pages, setPages] = useState<DocumentPage[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // Line highlighted from search results in both the image and the transcript.
  const [focus, setFocus] = useState<LineRef | null>(null)
  // Hovered line and hover source, or the line open in the dialog, for a given page.
  const [hover, setHover] = useState<(LineRef & { from: 'text' | 'image' }) | null>(null)
  const [opened, setOpened] = useState<LineRef | null>(null)
  const [isUploadOpen, setIsUploadOpen] = useState(false)
  const [isShareOpen, setIsShareOpen] = useState(false)
  const [deleteError, setDeleteError] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [exportError, setExportError] = useState(false)
  // Image waiting for delete confirmation, then the deletion in progress.
  const [pageToDelete, setPageToDelete] = useState<string | null>(null)
  const [isDeletingPage, setIsDeletingPage] = useState(false)
  const [deletePageError, setDeletePageError] = useState(false)
  const [showEntities, setShowEntities] = useState(
    () => localStorage.getItem(SHOW_ENTITIES_KEY) === 'true',
  )

  const transcriptions = usePageTranscriptions(documentId, pages, selectedId)
  const { texts, pendingIds, documentJob, resumeJobs } = transcriptions
  const { entityInfo, setEntityInfo, inspect } = useEntityInfo()
  const editing = useTranscriptionEditing(documentId, (pageId, updated) => {
    transcriptions.setText(pageId, updated)
    if (updated.entities === null) void transcriptions.followEntityRecognition(pageId)
  })

  useEffect(() => {
    let cancelled = false
    getDocument(documentId)
      .then(async (found) => {
        if (cancelled) return
        setDocument(found)
        const items = await listPages(found.id)
        if (cancelled) return
        setPages(items)
        const pageFromUrl = new URLSearchParams(window.location.search).get('page')
        const initial =
          pageFromUrl && items.some((page) => page.id === pageFromUrl)
            ? pageFromUrl
            : (items[0]?.id ?? null)
        setSelectedId(initial)
        const jobs = await getActiveJobs(found.id).catch(() => [])
        if (!cancelled) resumeJobs(jobs, items)
      })
      .catch(() => {
        if (!cancelled) setDocument((current) => (current === undefined ? null : current))
      })
    return () => {
      cancelled = true
    }
  }, [documentId, resumeJobs])

  // Open the page and line requested by search (?page=&line=).
  useEffect(() => {
    const pageId = searchParams.get('page')
    const lineRaw = searchParams.get('line')
    if (!pageId || pages.length === 0) return
    if (!pages.some((page) => page.id === pageId)) return
    setSelectedId(pageId)
    if (lineRaw === null || lineRaw === '') return
    const index = Number(lineRaw)
    if (Number.isFinite(index)) setFocus({ pageId, index })
  }, [searchParams, pages])

  // Delete the confirmed image, then select the one taking its place in the list.
  const confirmDeletePage = async () => {
    if (!pageToDelete || isDeletingPage) return
    const pageId = pageToDelete
    const position = pages.findIndex((page) => page.id === pageId)
    setIsDeletingPage(true)
    setDeletePageError(false)
    try {
      await deletePage(documentId, pageId)
    } catch {
      setDeletePageError(true)
      setIsDeletingPage(false)
      setPageToDelete(null)
      return
    }

    transcriptions.forgetPage(pageId)
    if (editing.editingId === pageId) editing.setEditingId(null)
    setHover(null)
    setOpened(null)
    setFocus(null)
    setEntityInfo((current) => (current?.pageId === pageId ? null : current))

    const items = await listPages(documentId).catch(() =>
      pages.filter((page) => page.id !== pageId),
    )
    setPages(items)
    setSelectedId((current) => {
      if (current !== pageId && items.some((page) => page.id === current)) return current
      return items[Math.min(Math.max(position, 0), items.length - 1)]?.id ?? null
    })
    setIsDeletingPage(false)
    setPageToDelete(null)
  }

  const exportPdf = async () => {
    if (!document || isExporting || pages.length === 0) return
    setIsExporting(true)
    setExportError(false)
    try {
      await exportDocumentPdf(documentId, document.name)
    } catch {
      setExportError(true)
    } finally {
      setIsExporting(false)
    }
  }

  const shownText = selectedId ? texts[selectedId] : undefined
  const isPending = selectedId !== null && pendingIds.includes(selectedId)
  const failed = selectedId !== null && transcriptions.failedIds.includes(selectedId) && !shownText
  const lines = shownText ? linesOf(shownText) : []
  // Reconstruct the page layout from line boxes. Use null when there are no boxes.
  const layout = useMemo(() => (shownText ? pageLayout(linesOf(shownText)) : null), [shownText])
  const lineEntities =
    showEntities && shownText?.entities
      ? entitiesByLine(shownText.text, lines, shownText.entities)
      : {}
  const hovered = hover !== null && hover.pageId === selectedId ? hover : null
  const openedIndex = opened !== null && opened.pageId === selectedId ? opened.index : null
  const focused = focus !== null && focus.pageId === selectedId ? focus : null
  const isEditing = selectedId !== null && editing.editingId === selectedId
  const { pageRatings, ratedCount, documentRating } = rateDocument(pages, texts)

  // Hover takes priority over the open dialog, followed by the search result.
  const activeIndex = hovered?.index ?? openedIndex ?? focused?.index ?? null
  const activeLine = lines.find((line) => line.index === activeIndex) ?? null

  let status: 'failed' | 'lostJob' | 'waiting' | 'ready' = 'ready'
  if (failed) status = transcriptions.lostJobIds.includes(selectedId) ? 'lostJob' : 'failed'
  else if (isPending && !shownText) status = 'waiting'

  const imageSrc = selectedId ? pageImageUrl(documentId, selectedId) : ''
  const owner = isDocumentOwner(document)
  const canEdit = canEditDocument(document)
  // Only lines detected by the model (complete transcription) can be corrected.
  const canEditText =
    canEdit && !!shownText?.complete && lines.length > 0 && !isPending && documentJob === null
  const hoverLine = (from: 'text' | 'image', index: number | null) => {
    if (index === null || !selectedId) setHover(null)
    else setHover({ pageId: selectedId, index, from })
  }
  const openLine = (index: number) => {
    if (selectedId) setOpened({ pageId: selectedId, index })
  }
  const pageNumberOf = (pageId: string | null) =>
    pages.find((page) => page.id === pageId)?.page_number

  return (
    <>
      <main className="flex h-full min-h-0 flex-col overflow-hidden px-5 py-6 max-[899px]:overflow-y-auto sm:px-8 lg:px-10">
        {document === undefined ? (
          <p className="m-0 font-sans text-[1rem] text-ink-subtle">{t('common.loading')}</p>
        ) : document === null ? (
          <p className="m-0 font-sans text-[1rem] text-ink-subtle">{t('documents.missing')}</p>
        ) : (
          <>
            <DocumentHeader
              document={document}
              rating={documentRating}
              ratedCount={ratedCount}
              pageCount={pages.length}
              owner={owner}
              canEdit={canEdit}
              isExporting={isExporting}
              // Keep the number of submitted pages in the button label during transcription.
              transcribeCount={
                documentJob ? documentJob.pageIds.length : transcriptions.remainingIds.length
              }
              showTranscribe={transcriptions.remainingIds.length > 0 || documentJob !== null}
              transcribeDisabled={documentJob !== null || pendingIds.length > 0}
              onRemove={() => {
                setDeleteError(false)
                void deleteDocument(documentId)
                  .then(() => navigate('/app/documents'))
                  .catch(() => setDeleteError(true))
              }}
              onShare={() => setIsShareOpen(true)}
              onExport={() => void exportPdf()}
              onTranscribeRemaining={() => void transcriptions.transcribeRemaining()}
              onUpload={() => setIsUploadOpen(true)}
            />
            {documentJob && (
              <TranscriptionProgress
                done={transcriptions.doneCount}
                total={documentJob.pageIds.length}
              />
            )}
            {transcriptions.documentJobError && (
              <ErrorMessage>
                {t(
                  transcriptions.documentJobError === 'notFound'
                    ? 'errors.transcriptionJobNotFound'
                    : 'errors.documentTranscriptionFailed',
                )}
              </ErrorMessage>
            )}
            {exportError && <ErrorMessage>{t('errors.exportPdfFailed')}</ErrorMessage>}
            {deletePageError && <ErrorMessage>{t('errors.deletePageFailed')}</ErrorMessage>}
            {deleteError && <ErrorMessage>{t('errors.deleteFailed')}</ErrorMessage>}
            <div className="mt-6 grid min-h-0 flex-1 grid-cols-1 items-stretch gap-4 overflow-hidden max-[899px]:flex-none max-[899px]:overflow-visible min-[900px]:grid-cols-[10.5rem_minmax(0,1fr)_minmax(0,1.45fr)]">
              <PageList
                pages={pages}
                selectedId={selectedId}
                ratings={pageRatings}
                onSelect={(pageId) => {
                  setSelectedId(pageId)
                  setFocus(null)
                  if (pageId !== editing.editingId) editing.cancel()
                }}
              />
              <PageViewer
                tileSource={selectedId ? pageImageInfoUrl(selectedId) : null}
                pageNumber={pageNumberOf(selectedId)}
                size={shownText ? shownText.imageSize : null}
                lines={lines}
                showRating={!!shownText && lines.length > 0}
                activeIndex={activeIndex}
                canEdit={canEdit}
                showTranscribe={needsWork(shownText) || isPending}
                isPending={isPending}
                transcribeDisabled={!selectedId || isPending || documentJob !== null}
                deleteDisabled={isDeletingPage || editing.isSaving || documentJob !== null}
                onHover={(index) => hoverLine('image', index)}
                onOpen={openLine}
                onTranscribe={() => void transcriptions.transcribeSelected()}
                onDelete={() => {
                  setDeletePageError(false)
                  setPageToDelete(selectedId)
                }}
              />
              <TranscriptionPanel
                transcription={shownText}
                lines={lines}
                layout={layout}
                status={status}
                pageId={selectedId}
                imageSrc={imageSrc}
                activeLine={activeLine}
                activeIndex={activeIndex}
                revealActive={hovered?.from === 'image'}
                focusedIndex={focused?.index ?? null}
                entities={lineEntities}
                showEntities={showEntities}
                onShowEntitiesChange={(next) => {
                  setShowEntities(next)
                  localStorage.setItem(SHOW_ENTITIES_KEY, String(next))
                }}
                canEditText={canEditText}
                editing={isEditing}
                saving={editing.isSaving}
                editError={editing.error}
                entityCard={
                  entityInfo &&
                  entityInfo.pageId === selectedId && (
                    <EntitySummaryCard info={entityInfo} onClose={() => setEntityInfo(null)} />
                  )
                }
                onStartEditing={() => {
                  if (!selectedId) return
                  editing.start(selectedId)
                  setHover(null)
                  setEntityInfo(null)
                }}
                onSave={(updates) => {
                  if (selectedId) void editing.save(selectedId, updates)
                }}
                onCancelEditing={editing.cancel}
                onHover={(index) => hoverLine('text', index)}
                onOpen={openLine}
                onEntityInspect={(entity) => {
                  if (selectedId) inspect(selectedId, entity)
                }}
              />
            </div>
          </>
        )}
      </main>

      {openedIndex !== null && (
        <LineDialog
          src={imageSrc}
          size={shownText ? shownText.imageSize : null}
          lines={layout ? layout.ordered : lines}
          index={openedIndex}
          numbers={layout?.numbers}
          total={layout?.rowCount}
          onNavigate={openLine}
          onClose={() => setOpened(null)}
        />
      )}

      {isUploadOpen && (
        <UploadDialog
          documentId={documentId}
          onClose={() => setIsUploadOpen(false)}
          onUploaded={(items) => {
            setPages(items)
            setSelectedId(items[0]?.id ?? null)
          }}
        />
      )}

      {pageToDelete !== null && (
        <ConfirmDialog
          title={t('documents.confirmDeleteImage')}
          message={t('documents.confirmDeleteImageHint', { n: pageNumberOf(pageToDelete) ?? '' })}
          confirmLabel={t('documents.deleteImage')}
          busy={isDeletingPage}
          onConfirm={() => void confirmDeletePage()}
          onClose={() => {
            if (!isDeletingPage) setPageToDelete(null)
          }}
        />
      )}

      {isShareOpen && <ShareDialog documentId={documentId} onClose={() => setIsShareOpen(false)} />}
    </>
  )
}
