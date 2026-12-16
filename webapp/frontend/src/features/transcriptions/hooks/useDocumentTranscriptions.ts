import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ApiError } from '@/lib/api-client'
import {
  getActiveJobs,
  getPageTranscription,
  transcribeDocument,
  transcribePage,
  TranscriptionJobNotFoundError,
  updatePageTranscription,
  waitForDocumentTranscription,
  waitForPageTranscription,
} from '../api/transcription'
import type { PageTranscription, TranscriptionLine, TranscriptionLineUpdate } from '../types'
import { pageLayout } from '../utils/pageLayout'
import { linesOf, pageRating, type Rating } from '../utils/transcriptionLines'

// Minimum delay between page refreshes during document transcription.
const REFRESH_INTERVAL_MS = 3000
// Refresh pages during document transcription to update the progress bar.
const PROGRESS_REFRESH_MS = 4000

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

// A page still needs processing if its transcription is missing, is text-only,
// or is missing entity detection results.
function needsWork(transcription: PageTranscription | null | undefined): boolean {
  if (transcription === undefined) return false
  return transcription === null || !transcription.complete || transcription.entities === null
}

type UseDocumentTranscriptionsOptions = {
  documentId: string
  pageIds: string[]
  selectedPageId: string | null
}

export function useDocumentTranscriptions({
  documentId,
  pageIds,
  selectedPageId,
}: UseDocumentTranscriptionsOptions) {
  const { t } = useTranslation()
  // undefined : pas encore lue, null : aucune transcription, objet : transcription enregistrée.
  const [texts, setTexts] = useState<Record<string, PageTranscription | null>>({})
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
  const resumedJobsRef = useRef(false)
  // Page dont la transcription est en cours de correction.
  const [editingId, setEditingId] = useState<string | null>(null)
  const [isSavingEdit, setIsSavingEdit] = useState(false)
  const [editError, setEditError] = useState<string | null>(null)

  // Keep the latest tracking callbacks available to async effects.
  const followers = useRef<{
    page: (pageId: string, wait: (signal: AbortSignal) => Promise<PageTranscription>) => void
    document: (
      ids: string[],
      wait: (signal: AbortSignal, onTick: () => void) => Promise<void>,
    ) => void
  } | null>(null)

  useEffect(() => {
    const pageAborts = pollAborts.current
    return () => {
      abortAll(pageAborts)
      documentAbort.current?.abort()
    }
  }, [])

  // Resume tracking in-progress transcriptions after a reload once pages are loaded.
  useEffect(() => {
    if (resumedJobsRef.current || pageIds.length === 0) return
    resumedJobsRef.current = true
    let cancelled = false
    getActiveJobs(documentId)
      .catch(() => [])
      .then((jobs) => {
        if (cancelled) return
        for (const job of jobs) {
          const pageId = job.page_id
          if (pageId === null) {
            followers.current?.document(pageIds, (signal, onTick) =>
              waitForDocumentTranscription(job.job_id, pageIds.length, signal, onTick),
            )
          } else if (pageIds.includes(pageId)) {
            followers.current?.page(pageId, (signal) =>
              waitForPageTranscription(documentId, pageId, job.job_id, signal),
            )
          }
        }
      })
    return () => {
      cancelled = true
    }
  }, [documentId, pageIds])

  // Show the saved transcription when returning to an image.
  useEffect(() => {
    if (!selectedPageId) return
    const pageId = selectedPageId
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
  }, [documentId, selectedPageId])

  // Load all page transcriptions to calculate their ratings in the image list.
  useEffect(() => {
    let cancelled = false
    for (const pageId of pageIds) {
      getPageTranscription(documentId, pageId)
        .then((transcription) => {
          if (cancelled) return
          setTexts((current) =>
            current[pageId] ? current : { ...current, [pageId]: transcription },
          )
        })
        .catch(() => {})
    }
    return () => {
      cancelled = true
    }
  }, [documentId, pageIds])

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

  // Refresh pages one at a time and replace their transcriptions when available.
  const refreshPages = async (ids: string[], signal: AbortSignal) => {
    for (const pageId of ids) {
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

  // Track a newly started or resumed document job.
  // Refresh pages as the job completes them.
  const followDocumentJob = async (
    ids: string[],
    wait: (signal: AbortSignal, onTick: () => void) => Promise<void>,
  ) => {
    documentAbort.current?.abort()
    const controller = new AbortController()
    documentAbort.current = controller
    setDocumentJob({ pageIds: ids })
    setDocumentJobError(null)
    let lastRefresh = 0
    try {
      await wait(controller.signal, () => {
        // Add completed pages as the job progresses without refreshing on every poll.
        if (Date.now() - lastRefresh < REFRESH_INTERVAL_MS) return
        lastRefresh = Date.now()
        void refreshPages(ids, controller.signal)
      })
    } catch (error) {
      if (controller.signal.aborted) return
      setDocumentJobError(error instanceof TranscriptionJobNotFoundError ? 'notFound' : 'failed')
    }
    await refreshPages(ids, controller.signal)
    if (documentAbort.current === controller) setDocumentJob(null)
  }

  useLayoutEffect(() => {
    followers.current = {
      page: (pageId, wait) => void followPageJob(pageId, wait),
      document: (ids, wait) => void followDocumentJob(ids, wait),
    }
  })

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

  // Pages that still need a complete transcription.
  const remainingIds: string[] = []
  for (const pageId of pageIds) {
    if (needsWork(texts[pageId])) remainingIds.push(pageId)
  }

  const transcribeCurrentPage = async () => {
    if (!selectedPageId || pendingIds.includes(selectedPageId)) return
    const pageId = selectedPageId
    await followPageJob(pageId, (signal) => transcribePage(documentId, pageId, signal))
  }

  const transcribeRemaining = async () => {
    if (documentJob || remainingIds.length === 0) return
    const ids = remainingIds
    await followDocumentJob(ids, (signal, onTick) =>
      transcribeDocument(documentId, ids.length, signal, onTick),
    )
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
    if (!selectedPageId) return
    setEditingId(selectedPageId)
    setEditError(null)
  }

  const cancelEditing = () => {
    setEditingId(null)
    setEditError(null)
  }

  const forgetPage = (pageId: string) => {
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
  }

  const shownText = selectedPageId ? texts[selectedPageId] : undefined
  const isPending = selectedPageId !== null && pendingIds.includes(selectedPageId)
  const waiting = isPending && !shownText
  const failed = selectedPageId !== null && failedIds.includes(selectedPageId) && !shownText
  const lostJob = selectedPageId !== null && lostJobIds.includes(selectedPageId)
  const imageSize = shownText ? shownText.imageSize : null
  const lines = shownText ? linesOf(shownText) : []
  // Reconstruct the page layout from line boxes. Use null when there are no boxes.
  const layout = useMemo(() => (shownText ? pageLayout(linesOf(shownText)) : null), [shownText])

  // Per-page ratings (undefined before loading, null if there is nothing to rate),
  // then the document rating calculated across lines on all pages.
  const pageRatings: Record<string, Rating | null | undefined> = {}
  const allLines: TranscriptionLine[] = []
  let ratedCount = 0
  for (const pageId of pageIds) {
    const transcription = texts[pageId]
    if (!transcription) {
      pageRatings[pageId] = transcription
      continue
    }
    const pageLines = linesOf(transcription)
    pageRatings[pageId] = pageRating(pageLines)
    if (pageRatings[pageId] !== null) ratedCount = ratedCount + 1
    for (const line of pageLines) allLines.push(line)
  }
  const documentRating = pageRating(allLines)

  // Keep the number of submitted pages in the button label during transcription.
  const buttonCount = documentJob ? documentJob.pageIds.length : remainingIds.length
  // Document transcription progress measured by completed pages.
  let doneCount = 0
  if (documentJob) {
    for (const pageId of documentJob.pageIds) {
      if (!needsWork(texts[pageId])) doneCount = doneCount + 1
    }
  }

  return {
    shownText,
    lines,
    layout,
    imageSize,
    isPending,
    waiting,
    failed,
    lostJob,
    selectedNeedsWork: needsWork(shownText),
    pendingIds,
    remainingIds,
    documentJob,
    documentJobError,
    doneCount,
    buttonCount,
    pageRatings,
    ratedCount,
    documentRating,
    editingId,
    isEditing: selectedPageId !== null && editingId === selectedPageId,
    isSavingEdit,
    editError,
    transcribeCurrentPage,
    transcribeRemaining,
    startEditing,
    cancelEditing,
    saveTranscription,
    forgetPage,
  }
}
