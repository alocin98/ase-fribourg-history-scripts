import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
} from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { ApiError } from '../../api/client'
import {
  canEditDocument,
  deleteDocument,
  deletePage,
  exportDocumentPdf,
  getDocument,
  isDocumentOwner,
  listPages,
  pageImageInfoUrl,
  pageThumbnailUrl,
  pageImageUrl,
  uploadDocument,
  type DocumentPage,
  type StoredDocument,
} from '../../api/documents'
import {
  getEntitySummary,
  getPageTranscription,
  getActiveJobs,
  transcribeDocument,
  transcribePage,
  TranscriptionJobNotFoundError,
  updatePageTranscription,
  waitForDocumentTranscription,
  waitForPageTranscription,
  type EntitySummary,
  type PageTranscription,
  type RecognizedEntity,
  type TranscriptionLine as TranscriptionLineData,
  type TranscriptionLineUpdate,
} from '../../api/transcription'
import ConfirmDialog from '../../components/ConfirmDialog'
import DocumentActions from './DocumentActions'
import DocumentsFrame from './DocumentsFrame'
import ShareDialog from './ShareDialog'
import LineDialog from './LineDialog'
import LineSource from './LineSource'
import PageImage from './PageImage'
import PageTranscript from './PageTranscript'
import PageRating from './PageRating'
import TranscriptionLine from './TranscriptionLine'
import TranscriptionEditor from './TranscriptionEditor'
import DocumentRating from './DocumentRating'
import EntitiesToggle from './EntitiesToggle'
import {
  confidencePercent,
  levelColors,
  linesOf,
  pageRating,
  type Rating,
} from './transcriptionLines'
import { entitiesByLine } from './entities'
import { pageLayout } from './pageLayout'

// Minimum delay between page refreshes during document transcription.
const REFRESH_INTERVAL_MS = 3000
// Refresh pages during document transcription to update the progress bar.
const PROGRESS_REFRESH_MS = 4000

const SHOW_ENTITIES_KEY = 'ase_show_entities'

// A page still needs processing if its transcription is missing, is text-only,
// or is missing entity detection results.
function withId(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids : [...ids, id]
}

function without(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((current) => current !== id) : ids
}

function abortAll(controllers: Map<string, AbortController>) {
  for (const controller of controllers.values()) controller.abort()
  controllers.clear()
}

function needsWork(transcription: PageTranscription | null | undefined): boolean {
  if (transcription === undefined) return false
  return transcription === null || !transcription.complete || transcription.entities === null
}

const panelClass =
  'flex min-h-0 flex-col overflow-hidden rounded-[1.25rem] bg-[#fffdf8] shadow-[0_10px_28px_rgba(42,29,16,0.06)]'

type EntityInfoState = {
  pageId: string
  entity: RecognizedEntity
  loading: boolean
  failed: boolean
  result: EntitySummary | null
}

// Three columns show image names, the selected image, and its transcription.
export default function DocumentOverviewPage() {
  const { t, i18n } = useTranslation()
  const { documentId = '' } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const fileInput = useRef<HTMLInputElement>(null)
  // undefined while loading, null if the document was not found.
  const [document, setDocument] = useState<StoredDocument | null | undefined>(undefined)
  const [pages, setPages] = useState<DocumentPage[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // Line highlighted from search results in both the image and the transcript.
  const [focus, setFocus] = useState<{ pageId: string; index: number } | null>(null)
  const [isOpen, setIsOpen] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [isOver, setIsOver] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [exportError, setExportError] = useState(false)
  const [isShareOpen, setIsShareOpen] = useState(false)
  // undefined before loading, null for no transcription, or the saved transcription object.
  // Image dont la suppression attend une confirmation, puis suppression en cours.
  const [pageToDelete, setPageToDelete] = useState<string | null>(null)
  const [isDeletingPage, setIsDeletingPage] = useState(false)
  const [deletePageError, setDeletePageError] = useState(false)
  // Page dont la transcription est en cours de correction.
  const [editingId, setEditingId] = useState<string | null>(null)
  const [isSavingEdit, setIsSavingEdit] = useState(false)
  const [editError, setEditError] = useState<string | null>(null)
  // undefined : pas encore lue, null : aucune transcription, objet : transcription enregistrée.
  const [texts, setTexts] = useState<Record<string, PageTranscription | null>>({})
  const [showEntities, setShowEntities] = useState(
    () => localStorage.getItem(SHOW_ENTITIES_KEY) === 'true',
  )
  const [entityInfo, setEntityInfo] = useState<EntityInfoState | null>(null)
  const entityInfoCache = useRef(new Map<string, EntitySummary>())
  const entityInfoAbort = useRef<AbortController | null>(null)
  // Hovered line and hover source, or the line open in the dialog, for a given page.
  const [hover, setHover] = useState<{
    pageId: string
    index: number
    from: 'text' | 'image'
  } | null>(null)
  const [opened, setOpened] = useState<{ pageId: string; index: number } | null>(null)
  // Track running and failed transcriptions separately for each page.
  // Starting a page keeps tracking active for the others.
  const [pendingIds, setPendingIds] = useState<string[]>([])
  const [failedIds, setFailedIds] = useState<string[]>([])
  // Failed pages whose job no longer exists (or is no longer accessible).
  const [lostJobIds, setLostJobIds] = useState<string[]>([])
  const pollAborts = useRef(new Map<string, AbortController>())
  // Remaining pages the current document job is expected to transcribe.
  const [documentJob, setDocumentJob] = useState<{ pageIds: string[] } | null>(null)
  const [documentJobError, setDocumentJobError] = useState<'failed' | 'notFound' | null>(null)
  const documentAbort = useRef<AbortController | null>(null)
  // Keep the latest tracking callbacks available to the loading code.
  const followers = useRef<{
    page: (pageId: string, wait: (signal: AbortSignal) => Promise<PageTranscription>) => void
    document: (
      pageIds: string[],
      wait: (signal: AbortSignal, onTick: () => void) => Promise<void>,
    ) => void
  } | null>(null)
  const descriptionRef = useRef<HTMLParagraphElement>(null)
  const [descriptionOpen, setDescriptionOpen] = useState(false)
  const [descriptionOverflows, setDescriptionOverflows] = useState(false)

  useEffect(() => {
    let cancelled = false
    setDocument(undefined)
    setPages([])
    setSelectedId(null)
    setTexts({})
    setEntityInfo(null)
    entityInfoCache.current.clear()
    entityInfoAbort.current?.abort()
    setDocumentJob(null)
    setDocumentJobError(null)
    documentAbort.current?.abort()
    setPendingIds([])
    setFailedIds([])
    abortAll(pollAborts.current)
    setDescriptionOpen(false)
    setDescriptionOverflows(false)
    setIsExporting(false)
    setExportError(false)
    setFocus(null)
    setPageToDelete(null)
    setIsDeletingPage(false)
    setDeletePageError(false)
    setEditingId(null)
    setIsSavingEdit(false)
    setEditError(null)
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
        // Resume tracking in-progress transcriptions after a reload.
        const jobs = await getActiveJobs(found.id).catch(() => [])
        if (cancelled) return
        for (const job of jobs) {
          const pageId = job.page_id
          if (pageId === null) {
            const pageIds = items.map((page) => page.id)
            followers.current?.document(pageIds, (signal, onTick) =>
              waitForDocumentTranscription(job.job_id, pageIds.length, signal, onTick),
            )
          } else if (items.some((page) => page.id === pageId)) {
            followers.current?.page(pageId, (signal) =>
              waitForPageTranscription(documentId, pageId, job.job_id, signal),
            )
          }
        }
      })
      .catch(() => {
        if (!cancelled) setDocument((current) => (current === undefined ? null : current))
      })
    const pageAborts = pollAborts.current
    return () => {
      cancelled = true
      abortAll(pageAborts)
      documentAbort.current?.abort()
      entityInfoAbort.current?.abort()
    }
  }, [documentId])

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

  // Show the saved transcription when returning to an image.
  useEffect(() => {
    if (!selectedId) return
    const pageId = selectedId
    let cancelled = false
    getPageTranscription(documentId, pageId)
      .then((text) => {
        if (cancelled) return
        setTexts((current) => {
          if (text === null && current[pageId]) return current
          return { ...current, [pageId]: text }
        })
        if (text !== null) setFailedIds((current) => without(current, pageId))
      })
      .catch(() => {
        if (cancelled) return
        setTexts((current) => (pageId in current ? current : { ...current, [pageId]: null }))
      })
    return () => {
      cancelled = true
    }
  }, [documentId, selectedId])

  // Load all page transcriptions to calculate their ratings in the image list.
  useEffect(() => {
    let cancelled = false
    for (const page of pages) {
      getPageTranscription(documentId, page.id)
        .then((transcription) => {
          if (cancelled) return
          setTexts((current) =>
            current[page.id] ? current : { ...current, [page.id]: transcription },
          )
        })
        .catch(() => {})
    }
    return () => {
      cancelled = true
    }
  }, [documentId, pages])

  function inspectEntity(entity: RecognizedEntity) {
    if (entity.label === 'date' || !selectedId) return
    const pageId = selectedId
    const language = i18n.resolvedLanguage?.startsWith('fr') ? 'fr' : 'en'
    const cacheKey = `${language}:${entity.label}:${entity.text.trim().toLocaleLowerCase()}`
    const cached = entityInfoCache.current.get(cacheKey)
    entityInfoAbort.current?.abort()
    if (cached) {
      setEntityInfo({ pageId, entity, loading: false, failed: false, result: cached })
      return
    }

    const controller = new AbortController()
    entityInfoAbort.current = controller
    setEntityInfo({ pageId, entity, loading: true, failed: false, result: null })
    void getEntitySummary(entity, language, controller.signal)
      .then((result) => {
        if (result.found) entityInfoCache.current.set(cacheKey, result)
        setEntityInfo({ pageId, entity, loading: false, failed: false, result })
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setEntityInfo({ pageId, entity, loading: false, failed: true, result: null })
        }
      })
  }

  // Measure an unclamped copy to get the full height hidden by line-clamp.
  useLayoutEffect(() => {
    const node = descriptionRef.current
    if (!node || descriptionOpen) return
    const measure = () => {
      const probe = node.cloneNode(true) as HTMLParagraphElement
      probe.classList.remove('line-clamp-2')
      probe.style.position = 'absolute'
      probe.style.visibility = 'hidden'
      probe.style.pointerEvents = 'none'
      probe.style.height = 'auto'
      probe.style.maxHeight = 'none'
      probe.style.overflow = 'visible'
      probe.style.display = 'block'
      probe.style.webkitLineClamp = 'unset'
      probe.style.width = `${node.clientWidth}px`
      node.parentElement?.appendChild(probe)
      const lineHeight = Number.parseFloat(getComputedStyle(node).lineHeight) || 28
      const overflows = probe.offsetHeight > lineHeight * 2 + 1
      probe.remove()
      setDescriptionOverflows(overflows)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [document?.description, descriptionOpen])

  const takeFile = (next: File | null) => {
    setFile(next)
    setFormError(null)
  }

  const onDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault()
    setIsOver(false)
    takeFile(event.dataTransfer.files?.[0] ?? null)
  }

  const closeDialog = () => {
    setIsOpen(false)
    setFile(null)
    setFormError(null)
    setIsOver(false)
    setIsSaving(false)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const extension = file?.name.toLowerCase().split('.').pop()
    if (!file || !['zip', 'pdf', 'jpg', 'jpeg', 'png'].includes(extension ?? '')) {
      setFormError(t('errors.uploadFileOnly'))
      return
    }
    setIsSaving(true)
    setFormError(null)
    try {
      await uploadDocument(documentId, file)
      const items = await listPages(documentId)
      setPages(items)
      setSelectedId(items[0]?.id ?? null)
      closeDialog()
    } catch (error) {
      const invalid = error instanceof ApiError && (error.status === 400 || error.status === 413)
      setFormError(t(invalid ? 'errors.invalidUpload' : 'errors.server'))
      setIsSaving(false)
    }
  }

  // Track a newly started or resumed page job until its text is available.
  // Show the page as in progress in the meantime.
  const followPageJob = async (
    pageId: string,
    wait: (signal: AbortSignal) => Promise<PageTranscription>,
  ) => {
    pollAborts.current.get(pageId)?.abort()
    const controller = new AbortController()
    pollAborts.current.set(pageId, controller)
    setPendingIds((current) => withId(current, pageId))
    setFailedIds((current) => without(current, pageId))
    setLostJobIds((current) => without(current, pageId))
    try {
      const text = await wait(controller.signal)
      if (controller.signal.aborted) return
      setTexts((current) => ({ ...current, [pageId]: text }))
      setFailedIds((current) => without(current, pageId))
    } catch (error) {
      if (controller.signal.aborted) return
      setFailedIds((current) => withId(current, pageId))
      if (error instanceof TranscriptionJobNotFoundError) {
        setLostJobIds((current) => withId(current, pageId))
      }
    } finally {
      if (pollAborts.current.get(pageId) === controller) {
        pollAborts.current.delete(pageId)
        setPendingIds((current) => without(current, pageId))
      }
    }
  }

  const transcribe = async () => {
    if (!selectedId || pendingIds.includes(selectedId)) return
    const pageId = selectedId
    await followPageJob(pageId, (signal) => transcribePage(documentId, pageId, signal))
  }

  // Refresh pages one at a time and replace their transcriptions when available.
  const refreshPages = async (pageIds: string[], signal: AbortSignal) => {
    for (const pageId of pageIds) {
      try {
        const transcription = await getPageTranscription(documentId, pageId, signal)
        if (signal.aborted) return
        if (transcription !== null) {
          setTexts((current) => ({ ...current, [pageId]: transcription }))
        }
      } catch {
        // Skip to the next page if this one is temporarily unreadable.
      }
    }
  }

  // Pages that still need a complete transcription.
  const remainingIds: string[] = []
  for (const page of pages) {
    if (needsWork(texts[page.id])) remainingIds.push(page.id)
  }

  // Track a newly started or resumed document job.
  // Refresh pages as the job completes them.
  const followDocumentJob = async (
    pageIds: string[],
    wait: (signal: AbortSignal, onTick: () => void) => Promise<void>,
  ) => {
    documentAbort.current?.abort()
    const controller = new AbortController()
    documentAbort.current = controller
    setDocumentJob({ pageIds })
    setDocumentJobError(null)
    let lastRefresh = 0
    try {
      await wait(controller.signal, () => {
        // Add completed pages as the job progresses without refreshing on every poll.
        if (Date.now() - lastRefresh < REFRESH_INTERVAL_MS) return
        lastRefresh = Date.now()
        void refreshPages(pageIds, controller.signal)
      })
    } catch (error) {
      if (controller.signal.aborted) return
      setDocumentJobError(error instanceof TranscriptionJobNotFoundError ? 'notFound' : 'failed')
    }
    await refreshPages(pageIds, controller.signal)
    if (documentAbort.current === controller) setDocumentJob(null)
  }

  useLayoutEffect(() => {
    followers.current = {
      page: (pageId, wait) => void followPageJob(pageId, wait),
      document: (pageIds, wait) => void followDocumentJob(pageIds, wait),
    }
  })

  const transcribeRemaining = async () => {
    if (documentJob || remainingIds.length === 0) return
    const pageIds = remainingIds
    await followDocumentJob(pageIds, (signal, onTick) =>
      transcribeDocument(documentId, pageIds.length, signal, onTick),
    )
  }

  // Supprime l'image confirmée, puis sélectionne celle qui prend sa place dans la liste.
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

    // La page n'existe plus : arrêter son suivi et oublier sa transcription.
    pollAborts.current.get(pageId)?.abort()
    pollAborts.current.delete(pageId)
    setPendingIds((current) => without(current, pageId))
    setFailedIds((current) => without(current, pageId))
    setTexts((current) => {
      const next = { ...current }
      delete next[pageId]
      return next
    })
    if (editingId === pageId) setEditingId(null)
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

  // Après une correction, les entités de la page sont recherchées à nouveau par un job :
  // on le suit comme une transcription pour afficher le résultat dès qu'il est prêt.
  const followEntityRecognition = async (pageId: string) => {
    const jobs = await getActiveJobs(documentId).catch(() => [])
    const job = jobs.find((current) => current.page_id === pageId)
    if (job) {
      await followPageJob(pageId, (signal) =>
        waitForPageTranscription(documentId, pageId, job.job_id, signal),
      )
      return
    }
    // Job déjà terminé (ou introuvable) : relire simplement la transcription.
    const transcription = await getPageTranscription(documentId, pageId).catch(() => null)
    if (transcription !== null) setTexts((current) => ({ ...current, [pageId]: transcription }))
  }

  const saveTranscription = async (pageId: string, updates: TranscriptionLineUpdate[]) => {
    setIsSavingEdit(true)
    setEditError(null)
    try {
      const updated = await updatePageTranscription(documentId, pageId, updates)
      setTexts((current) => ({ ...current, [pageId]: updated }))
      setEditingId(null)
      if (updated.entities === null) void followEntityRecognition(pageId)
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setEditError(t('documents.editTranscription.noLines'))
      } else if (error instanceof ApiError && error.status === 403) {
        setEditError(t('documents.editTranscription.forbidden'))
      } else {
        setEditError(t('errors.updateTranscriptionFailed'))
      }
    } finally {
      setIsSavingEdit(false)
    }
  }

  const startEditing = () => {
    if (!selectedId) return
    setEditingId(selectedId)
    setEditError(null)
    setHover(null)
    setEntityInfo(null)
  }

  const cancelEditing = () => {
    setEditingId(null)
    setEditError(null)
  }

  // Pendant la transcription du document, relit régulièrement les pages pas encore finies
  // pour que la barre de progression avance en direct (le job n'est sondé que toutes les 10 s).
  const textsRef = useRef(texts)
  const refreshPagesRef = useRef(refreshPages)
  useEffect(() => {
    textsRef.current = texts
    refreshPagesRef.current = refreshPages
  })
  useEffect(() => {
    if (!documentJob) return
    const controller = new AbortController()
    let running = false
    const timer = window.setInterval(() => {
      if (running) return
      const pending = documentJob.pageIds.filter((pageId) => needsWork(textsRef.current[pageId]))
      if (pending.length === 0) return
      running = true
      void refreshPagesRef.current(pending, controller.signal).finally(() => {
        running = false
      })
    }, PROGRESS_REFRESH_MS)
    return () => {
      window.clearInterval(timer)
      controller.abort()
    }
  }, [documentJob])

  const shownText = selectedId ? texts[selectedId] : undefined
  const isPending = selectedId !== null && pendingIds.includes(selectedId)
  const waiting = isPending && !shownText
  const failed = selectedId !== null && failedIds.includes(selectedId) && !shownText
  const imageSize = shownText ? shownText.imageSize : null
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
  const isEditing = selectedId !== null && editingId === selectedId
  const pageToDeleteNumber = pages.find((page) => page.id === pageToDelete)?.page_number

  // Per-page ratings (undefined before loading, null if there is nothing to rate),
  // then the document rating calculated across lines on all pages.
  const pageRatings: Record<string, Rating | null | undefined> = {}
  const allLines: TranscriptionLineData[] = []
  let ratedCount = 0
  for (const page of pages) {
    const transcription = texts[page.id]
    if (!transcription) {
      pageRatings[page.id] = transcription
      continue
    }
    const pageLines = linesOf(transcription)
    pageRatings[page.id] = pageRating(pageLines)
    if (pageRatings[page.id] !== null) ratedCount = ratedCount + 1
    for (const line of pageLines) allLines.push(line)
  }
  const documentRating = pageRating(allLines)

  // Hover takes priority over the open dialog, followed by the search result.
  let activeIndex: number | null = focused?.index ?? null
  if (openedIndex !== null) activeIndex = openedIndex
  if (hovered !== null) activeIndex = hovered.index
  let activeLine: TranscriptionLineData | null = null
  let hasBoxes = false
  for (const line of lines) {
    if (line.index === activeIndex) activeLine = line
    if (line.bbox !== null) hasBoxes = true
  }

  // Keep the number of submitted pages in the button label during transcription.
  const buttonCount = documentJob ? documentJob.pageIds.length : remainingIds.length
  // Document transcription progress measured by completed pages.
  let doneCount = 0
  if (documentJob) {
    for (const pageId of documentJob.pageIds) {
      if (!needsWork(texts[pageId])) doneCount = doneCount + 1
    }
  }

  const imageSrc = selectedId ? pageImageUrl(documentId, selectedId) : ''
  const imageInfoSrc = selectedId ? pageImageInfoUrl(selectedId) : ''
  const owner = isDocumentOwner(document)
  const canEdit = canEditDocument(document)
  // Seules les lignes détectées par le modèle (transcription complète) se corrigent.
  const canEditText =
    canEdit && !!shownText?.complete && lines.length > 0 && !isPending && documentJob === null
  const hoverLine = (from: 'text' | 'image', index: number | null) => {
    if (index === null || !selectedId) setHover(null)
    else setHover({ pageId: selectedId, index, from })
  }
  const openLine = (index: number) => {
    if (selectedId) setOpened({ pageId: selectedId, index })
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

  return (
    <DocumentsFrame>
      <main className="flex h-full min-h-0 flex-col overflow-hidden px-5 py-6 max-[899px]:overflow-y-auto sm:px-8 lg:px-10">
        {document === undefined ? (
          <p className="m-0 font-sans text-[1rem] text-[#6b5a45]">{t('common.loading')}</p>
        ) : document === null ? (
          <p className="m-0 font-sans text-[1rem] text-[#6b5a45]">{t('documents.missing')}</p>
        ) : (
          <>
            <div className="flex w-full min-w-0 flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <h1 className="m-0 min-w-0 font-serif text-[clamp(1.45rem,3vw,1.85rem)] leading-tight font-semibold break-words text-[#2a1d10]">
                    {document.name}
                  </h1>
                  {documentRating && (
                    <DocumentRating
                      rating={documentRating}
                      rated={ratedCount}
                      total={pages.length}
                    />
                  )}
                </div>
                {document.description && (
                  <div className="relative mt-2 min-w-0">
                    <p
                      ref={descriptionRef}
                      className={`mb-0 max-w-full font-sans text-[0.98rem] leading-7 break-words whitespace-pre-wrap text-[#6b5a45] ${descriptionOpen ? '' : 'line-clamp-2'} ${!descriptionOpen && descriptionOverflows ? 'pr-7' : ''}`}
                    >
                      {document.description}
                    </p>
                    {descriptionOverflows && (
                      <button
                        type="button"
                        className={`grid size-6 cursor-pointer place-items-center rounded-full bg-[#f4ede0] text-[#2a1d10] ${descriptionOpen ? 'mt-1' : 'absolute right-0 bottom-0'}`}
                        aria-expanded={descriptionOpen}
                        aria-label={t(
                          descriptionOpen
                            ? 'documents.collapseDescription'
                            : 'documents.expandDescription',
                        )}
                        onClick={() => setDescriptionOpen((open) => !open)}
                      >
                        <svg
                          className={`size-4 ${descriptionOpen ? 'rotate-180' : ''}`}
                          viewBox="0 0 20 20"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.25"
                          aria-hidden="true"
                        >
                          <path
                            d="M5 7.5 L10 12.5 L15 7.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </button>
                    )}
                  </div>
                )}
              </div>
              <div className="flex w-full shrink-0 flex-wrap items-center gap-1.5 max-sm:gap-1 sm:w-auto sm:justify-end">
                <DocumentActions
                  id={documentId}
                  showView={false}
                  showRemove={owner}
                  onRemove={() => {
                    setDeleteError(false)
                    void deleteDocument(documentId)
                      .then(() => navigate('/app/documents'))
                      .catch(() => setDeleteError(true))
                  }}
                />
                {owner && (
                  <div className="group relative shrink-0">
                    <button
                      type="button"
                      className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-[#e8dcc8] bg-[#fffdf8] text-[#7a4d22] hover:border-[#d9c19a]"
                      onClick={() => setIsShareOpen(true)}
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
                    onClick={() => {
                      void exportPdf()
                    }}
                    disabled={isExporting || pages.length === 0}
                    aria-busy={isExporting}
                    aria-label={
                      isExporting ? t('documents.exportingPdf') : t('documents.exportPdf')
                    }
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
                {canEdit && (remainingIds.length > 0 || documentJob) && (
                  <button
                    type="button"
                    className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#8a5a2b] hover:bg-[#6e4520] px-3 max-sm:px-2.5 font-sans text-[0.75rem] font-bold whitespace-nowrap text-white disabled:cursor-not-allowed disabled:opacity-70"
                    disabled={documentJob !== null || pendingIds.length > 0}
                    onClick={() => {
                      void transcribeRemaining()
                    }}
                  >
                    <span className="max-sm:hidden">
                      {t('documents.transcribeRemaining', { count: buttonCount })}
                    </span>
                    <span className="sm:hidden">
                      {t('documents.transcribeRemainingShort', { count: buttonCount })}
                    </span>
                  </button>
                )}
                {canEdit && (
                  <button
                    type="button"
                    className="inline-flex h-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[#dfcfb2] bg-[#fffdf8] px-3 max-sm:px-2.5 font-sans text-[0.75rem] font-bold whitespace-nowrap text-[#7a4d22] hover:bg-[#8a5a2b] hover:text-white"
                    onClick={() => setIsOpen(true)}
                  >
                    {t('documents.upload')}
                  </button>
                )}
              </div>
            </div>
            {documentJob && (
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
                      {t('documents.progress.count', {
                        done: doneCount,
                        total: documentJob.pageIds.length,
                      })}
                    </span>
                  </div>
                  <div
                    className="mt-1 h-1 overflow-hidden rounded-full bg-[#f1e9da]"
                    role="progressbar"
                    aria-label={t('documents.progress.label')}
                    aria-valuemin={0}
                    aria-valuemax={documentJob.pageIds.length}
                    aria-valuenow={doneCount}
                  >
                    <div
                      className="h-full min-w-1 rounded-full bg-gradient-to-r from-[#b98a52] to-[#8a5a2b] transition-[width] duration-700 ease-out"
                      style={{
                        width: `${documentJob.pageIds.length ? (doneCount / documentJob.pageIds.length) * 100 : 0}%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            )}
            {documentJobError && (
              <p className="mt-4 mb-0 text-[0.9rem] text-[#dc2626]" role="alert">
                {t(
                  documentJobError === 'notFound'
                    ? 'errors.transcriptionJobNotFound'
                    : 'errors.documentTranscriptionFailed',
                )}
              </p>
            )}
            {exportError && (
              <p className="mt-4 mb-0 text-[0.9rem] text-[#dc2626]" role="alert">
                {t('errors.exportPdfFailed')}
              </p>
            )}
            {deletePageError && (
              <p className="mt-4 mb-0 text-[0.9rem] text-[#dc2626]" role="alert">
                {t('errors.deletePageFailed')}
              </p>
            )}
            {deleteError && (
              <p className="mt-4 mb-0 text-[0.9rem] text-[#dc2626]" role="alert">
                {t('errors.deleteFailed')}
              </p>
            )}
            <div className="mt-6 grid min-h-0 flex-1 grid-cols-1 items-stretch gap-4 overflow-hidden max-[899px]:flex-none max-[899px]:overflow-visible min-[900px]:grid-cols-[10.5rem_minmax(0,1fr)_minmax(0,1.45fr)]">
              <section className={`${panelClass} p-3 max-[899px]:max-h-60`}>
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
                      const rating = pageRatings[page.id]
                      return (
                        <li key={page.id}>
                          <button
                            type="button"
                            className={`flex w-full cursor-pointer items-center gap-2 rounded-xl px-2 py-1.5 text-left font-sans text-[0.8rem] ${selected ? 'bg-[#f1e9da] font-semibold text-[#2a1d10] shadow-[inset_0_0_0_1px_#e8dcc8]' : 'text-[#4a3b2a] hover:bg-[#faf5ec]'}`}
                            aria-pressed={selected}
                            onClick={() => {
                              setSelectedId(page.id)
                              setFocus(null)
                              if (page.id !== editingId) cancelEditing()
                            }}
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
                              {rating !== undefined && (
                                <span className="inline-flex items-center gap-1.5 text-[0.7rem] font-normal text-[#6b5a45]">
                                  <span
                                    className="size-2 shrink-0 rounded-full"
                                    style={{
                                      backgroundColor: rating
                                        ? levelColors[rating.level].stroke
                                        : '#dccdb3',
                                    }}
                                    aria-hidden="true"
                                  />
                                  {rating
                                    ? t('documents.confidence', {
                                        value: confidencePercent(rating.average),
                                      })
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
              <section
                className={`${panelClass} p-3 max-[899px]:h-[65dvh] max-[899px]:min-h-[22rem]`}
              >
                {shownText && lines.length > 0 && <PageRating lines={lines} />}
                <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-xl bg-[#fffdf8]">
                  {selectedId && (
                    <PageImage
                      key={selectedId}
                      tileSource={imageInfoSrc}
                      alt={t('documents.image', {
                        n: pages.find((page) => page.id === selectedId)?.page_number ?? '',
                      })}
                      zoomInLabel={t('documents.zoomIn')}
                      zoomOutLabel={t('documents.zoomOut')}
                      resetZoomLabel={t('documents.resetZoom')}
                      size={imageSize}
                      lines={lines}
                      activeIndex={activeIndex}
                      onHover={(index) => hoverLine('image', index)}
                      onOpen={openLine}
                    />
                  )}
                </div>
                {canEdit && selectedId && (
                  <div className="mt-3 flex shrink-0 flex-wrap items-center justify-center gap-2">
                    {(needsWork(shownText) || isPending) && (
                      <button
                        type="button"
                        className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-full bg-[#8a5a2b] hover:bg-[#6e4520] px-4 font-sans text-[0.8rem] font-bold text-white disabled:cursor-not-allowed disabled:opacity-60"
                        onClick={() => {
                          void transcribe()
                        }}
                        disabled={!selectedId || isPending || documentJob !== null}
                      >
                        {isPending && (
                          <span
                            className="size-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white"
                            aria-hidden="true"
                          />
                        )}
                        {isPending ? t('documents.transcribing') : t('documents.transcribe')}
                      </button>
                    )}
                    <button
                      type="button"
                      className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[#f3d0d0] bg-[#fffdf8] px-4 font-sans text-[0.8rem] font-bold text-[#dc2626] hover:border-[#dc2626] disabled:cursor-not-allowed disabled:opacity-60"
                      onClick={() => {
                        setDeletePageError(false)
                        setPageToDelete(selectedId)
                      }}
                      disabled={isDeletingPage || isSavingEdit || documentJob !== null}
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
                  </div>
                )}
              </section>
              <section className={`${panelClass} relative p-5 max-[899px]:min-h-[20rem]`}>
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <h2 className="m-0 font-sans text-[0.72rem] font-semibold tracking-[0.08em] text-[#6b5a45] uppercase">
                    {t('documents.transcription')}
                  </h2>
                  <div className="flex flex-wrap items-center gap-3">
                    {!isEditing && shownText?.entities && shownText.text !== '' && (
                      <EntitiesToggle
                        checked={showEntities}
                        onChange={(next) => {
                          setShowEntities(next)
                          localStorage.setItem(SHOW_ENTITIES_KEY, String(next))
                        }}
                      />
                    )}
                    {canEditText && !isEditing && (
                      <button
                        type="button"
                        className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[#dfcfb2] bg-[#fffdf8] px-3 font-sans text-[0.75rem] font-bold text-[#7a4d22] hover:border-[#d9c19a]"
                        onClick={startEditing}
                      >
                        <svg
                          viewBox="0 0 24 24"
                          width="14"
                          height="14"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M4 20h4L19 9l-4-4L4 16v4z" />
                          <path d="M13.5 6.5l4 4" />
                        </svg>
                        {t('documents.editTranscription.action')}
                      </button>
                    )}
                  </div>
                </div>
                {!isEditing && entityInfo && entityInfo.pageId === selectedId && (
                  <aside className="absolute right-5 bottom-5 left-5 z-30 max-h-[45%] overflow-y-auto rounded-xl border border-[#e8dcc8] bg-[#fcf8f0] p-3 text-sm text-[#4a3b2a] shadow-[0_14px_35px_rgba(42,29,16,0.2)]">
                    <button
                      type="button"
                      className="absolute top-2 right-2 cursor-pointer rounded-md px-2 py-0.5 text-[#6b5a45] hover:bg-[#efe6d6]"
                      aria-label={t('documents.entities.closeSummary')}
                      onClick={() => setEntityInfo(null)}
                    >
                      ×
                    </button>
                    <p className="m-0 pr-7 text-xs font-semibold tracking-wide text-[#6b5a45] uppercase">
                      {t(`documents.entities.${entityInfo.entity.label}`)} · Wikipedia
                    </p>
                    {entityInfo.loading ? (
                      <p className="mt-2 mb-0">{t('documents.entities.summaryLoading')}</p>
                    ) : entityInfo.failed ? (
                      <p className="mt-2 mb-0 text-[#b91c1c]">
                        {t('documents.entities.summaryFailed')}
                      </p>
                    ) : !entityInfo.result?.found ? (
                      <p className="mt-2 mb-0">{t('documents.entities.summaryMissing')}</p>
                    ) : (
                      <div className="mt-2 flex gap-3">
                        {entityInfo.result.thumbnail_url && (
                          <img
                            className="size-16 shrink-0 rounded-lg object-cover"
                            src={entityInfo.result.thumbnail_url}
                            alt=""
                          />
                        )}
                        <div className="min-w-0">
                          <h3 className="m-0 pr-5 text-sm font-bold text-[#33251a]">
                            {entityInfo.result.title ?? entityInfo.entity.text}
                          </h3>
                          {entityInfo.result.summary && (
                            <p className="mt-1 mb-0 leading-5">{entityInfo.result.summary}</p>
                          )}
                          {entityInfo.result.url && (
                            <a
                              className="mt-2 inline-block font-semibold text-[#8a5a2b] hover:underline"
                              href={entityInfo.result.url}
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
                )}
                {hasBoxes && !isEditing && (
                  <div className="mt-3">
                    <LineSource
                      src={imageSrc}
                      size={imageSize}
                      line={activeLine}
                      number={activeLine ? layout?.numbers[activeLine.index] : undefined}
                    />
                  </div>
                )}
                {isEditing && selectedId ? (
                  <TranscriptionEditor
                    key={selectedId}
                    lines={lines}
                    saving={isSavingEdit}
                    error={editError}
                    onSave={(updates) => {
                      void saveTranscription(selectedId, updates)
                    }}
                    onCancel={cancelEditing}
                  />
                ) : (
                  <div className="mt-4 min-h-0 flex-1 overflow-y-auto font-sans text-[0.98rem] leading-7 break-words whitespace-pre-wrap text-[#33251a]">
                    {failed ? (
                      <p className="m-0 text-[#6b5a45]" role="alert">
                        {t(
                          selectedId !== null && lostJobIds.includes(selectedId)
                            ? 'errors.transcriptionJobNotFound'
                            : 'errors.transcriptionFailed',
                        )}
                      </p>
                    ) : waiting ? (
                      <p className="m-0 text-[#6b5a45]">{t('documents.transcribing')}</p>
                    ) : shownText && shownText.text !== '' && layout ? (
                      <PageTranscript
                        layout={layout}
                        activeIndex={activeIndex}
                        revealActive={hovered?.from === 'image'}
                        focusedIndex={focused?.index ?? null}
                        onHover={(index) => hoverLine('text', index)}
                        onOpen={openLine}
                        onEntityInspect={inspectEntity}
                        entities={lineEntities}
                      />
                    ) : shownText && shownText.text !== '' ? (
                      <ol className="m-0 grid list-none gap-0.5 p-0">
                        {lines.map((line) => (
                          <TranscriptionLine
                            key={line.index}
                            line={line}
                            active={line.index === activeIndex}
                            reveal={
                              hovered?.from === 'image' ||
                              (focused !== null && line.index === focused.index)
                            }
                            onHover={(index) => hoverLine('text', index)}
                            onOpen={openLine}
                            onEntityInspect={inspectEntity}
                            entities={lineEntities[line.index] ?? []}
                          />
                        ))}
                      </ol>
                    ) : shownText === undefined && selectedId ? (
                      <p className="m-0 text-[#6b5a45]">{t('common.loading')}</p>
                    ) : (
                      <p className="m-0 text-[#a8957b]">{t('documents.transcriptionEmpty')}</p>
                    )}
                  </div>
                )}
              </section>
            </div>
          </>
        )}
      </main>

      {openedIndex !== null && (
        <LineDialog
          src={imageSrc}
          size={imageSize}
          lines={layout ? layout.ordered : lines}
          index={openedIndex}
          numbers={layout?.numbers}
          total={layout?.rowCount}
          onNavigate={openLine}
          onClose={() => setOpened(null)}
        />
      )}

      {isOpen && (
        <div
          className="fixed inset-0 z-40 grid place-items-center bg-[rgba(42,29,16,0.35)] p-4"
          onMouseDown={closeDialog}
        >
          <form
            className="w-[min(440px,100%)] rounded-2xl bg-[#fffdf8] p-5 shadow-[0_24px_50px_rgba(42,29,16,0.16)] sm:p-6"
            onMouseDown={(event) => event.stopPropagation()}
            onSubmit={handleSubmit}
          >
            <h2 className="m-0 font-serif text-[1.15rem] font-semibold text-[#2a1d10]">
              {t('documents.upload')}
            </h2>
            <p className="mt-1 mb-0 font-sans text-[0.9rem] leading-6 text-[#6b5a45]">
              {t('documents.dropHint')}
            </p>
            <input
              ref={fileInput}
              className="sr-only"
              type="file"
              accept=".zip,.pdf,.jpg,.jpeg,.png,application/zip,application/pdf,image/jpeg,image/png"
              onChange={(event) => takeFile(event.target.files?.[0] ?? null)}
            />
            <button
              type="button"
              className={`mt-5 flex min-h-40 w-full cursor-pointer items-center justify-center rounded-2xl border border-dashed px-4 text-center font-sans text-[0.95rem] break-all ${isOver ? 'border-[#8a5a2b] bg-[#f8f0e0] text-[#5e3b18]' : 'border-[#dccdb3] bg-[#fcf8f0] text-[#6b5a45]'}`}
              onClick={() => fileInput.current?.click()}
              onDragOver={(event) => {
                event.preventDefault()
                setIsOver(true)
              }}
              onDragLeave={() => setIsOver(false)}
              onDrop={onDrop}
            >
              {file ? file.name : t('documents.drop')}
            </button>
            {formError && (
              <p className="mt-3 mb-0 text-[0.9rem] text-[#dc2626]" role="alert">
                {formError}
              </p>
            )}
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                className="inline-flex h-11 cursor-pointer items-center justify-center rounded-full border border-[#dfcfb2] bg-[#fffdf8] px-4 font-sans text-[0.9rem] font-bold text-[#7a4d22]"
                onClick={closeDialog}
                disabled={isSaving}
              >
                {t('documents.cancel')}
              </button>
              <button
                type="submit"
                className="inline-flex h-11 cursor-pointer items-center justify-center rounded-full bg-[#8a5a2b] hover:bg-[#6e4520] px-4 font-sans text-[0.9rem] font-bold text-white disabled:cursor-not-allowed disabled:opacity-60"
                disabled={isSaving}
              >
                {isSaving ? t('documents.uploading') : t('documents.upload')}
              </button>
            </div>
          </form>
        </div>
      )}

      {pageToDelete !== null && (
        <ConfirmDialog
          title={t('documents.confirmDeleteImage')}
          message={t('documents.confirmDeleteImageHint', { n: pageToDeleteNumber ?? '' })}
          confirmLabel={t('documents.deleteImage')}
          busy={isDeletingPage}
          onConfirm={() => {
            void confirmDeletePage()
          }}
          onClose={() => {
            if (!isDeletingPage) setPageToDelete(null)
          }}
        />
      )}

      {isShareOpen && <ShareDialog documentId={documentId} onClose={() => setIsShareOpen(false)} />}
    </DocumentsFrame>
  )
}
