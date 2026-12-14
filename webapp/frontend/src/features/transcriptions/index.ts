export {
  getActiveJobs,
  getEntitySummary,
  getPageTranscription,
  SEARCH_MIN_LENGTH,
  searchDocument,
  startDocumentTranscription,
  startPageTranscription,
  transcribeDocument,
  transcribePage,
  TranscriptionJobNotFoundError,
  updatePageTranscription,
  waitForDocumentTranscription,
  waitForPageTranscription,
} from './api/transcription'
export { default as ConfidenceInfo } from './components/ConfidenceInfo'
export { default as DocumentRating } from './components/DocumentRating'
export { default as EntitiesToggle } from './components/EntitiesToggle'
export { default as EntitySummaryCard } from './components/EntitySummaryCard'
export { default as LineCrop } from './components/LineCrop'
export { default as LineDialog } from './components/LineDialog'
export { default as LineSource } from './components/LineSource'
export { default as PageImage } from './components/PageImage'
export { default as PageImagePanel } from './components/PageImagePanel'
export { default as PageRating } from './components/PageRating'
export { default as PageRatingBadge } from './components/PageRatingBadge'
export { default as PageTranscript } from './components/PageTranscript'
export { default as TranscriptionEditor } from './components/TranscriptionEditor'
export { default as TranscriptionLine } from './components/TranscriptionLine'
export { default as TranscriptionPanel } from './components/TranscriptionPanel'
export { default as TranscriptionProgress } from './components/TranscriptionProgress'
export { default as TranscriptionSearch } from './components/TranscriptionSearch'
export { useDocumentTranscriptions } from './hooks/useDocumentTranscriptions'
export { useEntitySummary, type EntityInfoState } from './hooks/useEntitySummary'
export type {
  ActiveTranscriptionJob,
  BBox,
  DocumentSearchHit,
  EntityLabel,
  EntitySummary,
  PageTranscription,
  RecognizedEntity,
  TranscriptionLine as TranscriptionLineData,
  TranscriptionLineUpdate,
  TranscriptionWord,
} from './types'
export { entitiesByLine, type LineEntity } from './utils/entities'
export { highlightedText } from './utils/highlightedText'
export {
  pageLayout,
  type LayoutColumn,
  type LayoutFragment,
  type LayoutRow,
  type PageLayout,
} from './utils/pageLayout'
export {
  averageConfidence,
  CONFIDENCE_BANDS,
  confidenceLevel,
  confidencePercent,
  levelColors,
  linesOf,
  pageRating,
  type ConfidenceLevel,
  type Rating,
} from './utils/transcriptionLines'
