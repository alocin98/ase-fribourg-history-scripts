import type { DocumentPage } from '../../../api/documents'
import type {
  PageTranscription,
  TranscriptionLine as TranscriptionLineData,
} from '../../../api/transcription'
import { linesOf, pageRating, type Rating } from '../transcriptionLines'

// Minimum delay between page refreshes during document transcription.
export const REFRESH_INTERVAL_MS = 3000
// Refresh pages during document transcription to update the progress bar.
export const PROGRESS_REFRESH_MS = 4000

// undefined: not loaded yet, null: no transcription, object: saved transcription.
export type PageTexts = Record<string, PageTranscription | null>

export function withId(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids : [...ids, id]
}

export function without(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((current) => current !== id) : ids
}

export function abortAll(controllers: Map<string, AbortController>) {
  for (const controller of controllers.values()) controller.abort()
  controllers.clear()
}

// A page still needs processing if its transcription is missing, is text-only,
// or is missing entity detection results.
export function needsWork(transcription: PageTranscription | null | undefined): boolean {
  if (transcription === undefined) return false
  return transcription === null || !transcription.complete || transcription.entities === null
}

export type PageRatings = Record<string, Rating | null | undefined>

// Per-page ratings (undefined before loading, null if there is nothing to rate),
// then the document rating calculated across lines on all pages.
export function rateDocument(pages: DocumentPage[], texts: PageTexts) {
  const pageRatings: PageRatings = {}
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
  return { pageRatings, ratedCount, documentRating: pageRating(allLines) }
}
