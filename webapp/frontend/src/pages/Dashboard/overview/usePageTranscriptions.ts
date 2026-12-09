import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

import type { DocumentPage } from '../../../api/documents'
import {
  getActiveJobs,
  getPageTranscription,
  transcribeDocument,
  transcribePage,
  TranscriptionJobNotFoundError,
  waitForDocumentTranscription,
  waitForPageTranscription,
  type ActiveTranscriptionJob,
  type PageTranscription,
} from '../../../api/transcription'
import {
  abortAll,
  needsWork,
  PROGRESS_REFRESH_MS,
  REFRESH_INTERVAL_MS,
  withId,
  without,
  type PageTexts,
} from './pageState'

type WaitForPage = (signal: AbortSignal) => Promise<PageTranscription>
type WaitForDocument = (signal: AbortSignal, onTick: () => void) => Promise<void>

// Loads the transcriptions of a document's pages and tracks the transcription jobs
// started from this page, or resumed after a reload.
export function usePageTranscriptions(
  documentId: string,
  pages: DocumentPage[],
  selectedId: string | null,
) {
  const [texts, setTexts] = useState<PageTexts>({})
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
    page: (pageId: string, wait: WaitForPage) => void
    document: (pageIds: string[], wait: WaitForDocument) => void
  } | null>(null)

  // Stop tracking every job when the page is left.
  useEffect(() => {
    const pageAborts = pollAborts.current
    const documentAborts = documentAbort
    return () => {
      abortAll(pageAborts)
      documentAborts.current?.abort()
    }
  }, [])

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

  const setText = (pageId: string, transcription: PageTranscription) => {
    setTexts((current) => ({ ...current, [pageId]: transcription }))
  }

  // Track a newly started or resumed page job until its text is available.
  // Show the page as in progress in the meantime.
  const followPageJob = async (pageId: string, wait: WaitForPage) => {
    pollAborts.current.get(pageId)?.abort()
    const controller = new AbortController()
    pollAborts.current.set(pageId, controller)
    setPendingIds((current) => withId(current, pageId))
    setFailedIds((current) => without(current, pageId))
    setLostJobIds((current) => without(current, pageId))
    try {
      const text = await wait(controller.signal)
      if (controller.signal.aborted) return
      setText(pageId, text)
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
  const refreshPages = async (pageIds: string[], signal: AbortSignal) => {
    for (const pageId of pageIds) {
      try {
        const transcription = await getPageTranscription(documentId, pageId, signal)
        if (signal.aborted) return
        if (transcription !== null) setText(pageId, transcription)
      } catch {
        // Skip to the next page if this one is temporarily unreadable.
      }
    }
  }

  // Track a newly started or resumed document job.
  // Refresh pages as the job completes them.
  const followDocumentJob = async (pageIds: string[], wait: WaitForDocument) => {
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

  // Resume tracking in-progress transcriptions after a reload.
  const resumeJobs = useCallback(
    (jobs: ActiveTranscriptionJob[], loadedPages: DocumentPage[]) => {
      for (const job of jobs) {
        const pageId = job.page_id
        if (pageId === null) {
          const pageIds = loadedPages.map((page) => page.id)
          followers.current?.document(pageIds, (signal, onTick) =>
            waitForDocumentTranscription(job.job_id, pageIds.length, signal, onTick),
          )
        } else if (loadedPages.some((page) => page.id === pageId)) {
          followers.current?.page(pageId, (signal) =>
            waitForPageTranscription(documentId, pageId, job.job_id, signal),
          )
        }
      }
    },
    [documentId],
  )

  // While the document is being transcribed, re-read unfinished pages regularly so the
  // progress bar moves live (the job itself is only polled every 10 s).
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
  const remainingIds = pages.filter((page) => needsWork(texts[page.id])).map((page) => page.id)

  // Document transcription progress measured by completed pages.
  const doneCount = documentJob
    ? documentJob.pageIds.filter((pageId) => !needsWork(texts[pageId])).length
    : 0

  const transcribeSelected = async () => {
    if (!selectedId || pendingIds.includes(selectedId)) return
    const pageId = selectedId
    await followPageJob(pageId, (signal) => transcribePage(documentId, pageId, signal))
  }

  const transcribeRemaining = async () => {
    if (documentJob || remainingIds.length === 0) return
    const pageIds = remainingIds
    await followDocumentJob(pageIds, (signal, onTick) =>
      transcribeDocument(documentId, pageIds.length, signal, onTick),
    )
  }

  // After a correction, a job looks for the page's entities again:
  // follow it like a transcription to show the result as soon as it is ready.
  const followEntityRecognition = async (pageId: string) => {
    const jobs = await getActiveJobs(documentId).catch(() => [])
    const job = jobs.find((current) => current.page_id === pageId)
    if (job) {
      await followPageJob(pageId, (signal) =>
        waitForPageTranscription(documentId, pageId, job.job_id, signal),
      )
      return
    }
    // Job already finished (or not found): simply read the transcription again.
    const transcription = await getPageTranscription(documentId, pageId).catch(() => null)
    if (transcription !== null) setText(pageId, transcription)
  }

  // The page no longer exists: stop tracking it and forget its transcription.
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
  }

  return {
    texts,
    setText,
    pendingIds,
    failedIds,
    lostJobIds,
    documentJob,
    documentJobError,
    remainingIds,
    doneCount,
    resumeJobs,
    transcribeSelected,
    transcribeRemaining,
    followEntityRecognition,
    forgetPage,
  }
}
