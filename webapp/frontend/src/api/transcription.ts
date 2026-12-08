// Transcription d'une page : le texte déjà enregistré est lu tout de suite.
// Sinon un job est lancé, puis relu en long polling jusqu'au résultat. Les jobs
// restent sur le serveur : après un rechargement, getActiveJobs permet de les suivre.

import { ApiError, ensureCsrf, request } from './client'

const POLL_INTERVAL_MS = 10000
const POLL_TIMEOUT_MS = 3 * 60 * 10000
// Une page prend quelques dizaines de secondes sur CPU ; marge large par page.
const PAGE_TIMEOUT_MS = 2 * 60 * 1000
const PENDING_STATUSES = new Set([
  'created',
  'queued',
  'in_progress',
  'pending',
  'processing',
  'running',
])
const DONE_STATUSES = new Set(['completed', 'done', 'success'])

type TranscriptionJob = {
  job_id?: string
  status?: string
}

// Rectangle en pixels de l'image d'origine : [gauche, haut, droite, bas].
export type BBox = [number, number, number, number]

export type TranscriptionWord = {
  text: string
  // Moyenne des probabilités des caractères du mot, entre 0 et 1.
  confidence: number
}

export type TranscriptionLine = {
  index: number
  text: string
  bbox: BBox | null
  // Entre 0 et 1, null si le modèle ne l'a pas fournie.
  confidence: number | null
  // 'user_change' : texte corrigé à la main, la confiance du modèle ne s'applique plus.
  confidence_source?: 'model' | 'user_change'
  // Vide si le modèle n'a pas fourni le détail par mot.
  words: TranscriptionWord[]
}

export type EntityLabel = 'person' | 'date' | 'location'

export type RecognizedEntity = {
  text: string
  label: EntityLabel
  // Positions dans le texte complet de la page.
  start: number
  end: number
  score: number | null
}

export type EntitySummary = {
  query: string
  found: boolean
  title: string | null
  summary: string | null
  url: string | null
  thumbnail_url: string | null
  source: 'Wikipedia'
}

export type PageTranscription = {
  text: string
  lines: TranscriptionLine[]
  imageSize: [number, number] | null
  // Faux pour une ancienne transcription (texte seul) : elle reste à refaire.
  complete: boolean
  // Entités trouvées avec la transcription, null si elles restent à chercher.
  entities: RecognizedEntity[] | null
}

export async function getEntitySummary(
  entity: Pick<RecognizedEntity, 'text' | 'label'>,
  language: 'en' | 'fr',
  signal?: AbortSignal,
): Promise<EntitySummary> {
  if (entity.label === 'date') {
    throw new ApiError(400, 'Dates do not have an encyclopedia summary')
  }
  const params = new URLSearchParams({
    query: entity.text,
    label: entity.label,
    language,
  })
  return request<EntitySummary>(`/transcriptions/entities/summary?${params}`, { signal })
}

// Réponse du backend (schéma PageTranscriptionRead).
type PageTranscriptionResponse = {
  // null pour une ancienne transcription (texte seul).
  lines?: TranscriptionLine[] | null
  image_width?: number | null
  image_height?: number | null
  // null tant que les entités n'ont pas été cherchées.
  entities?: RecognizedEntity[] | null
}

function readText(payload: unknown): string | null {
  if (typeof payload === 'string') return payload
  if (!payload || typeof payload !== 'object') return null
  const record = payload as { text?: unknown; transcription?: unknown }
  if (typeof record.text === 'string') return record.text
  if (typeof record.transcription === 'string') return record.transcription
  if (record.transcription && typeof record.transcription === 'object') {
    const nested = (record.transcription as { text?: unknown }).text
    if (typeof nested === 'string') return nested
  }
  return null
}

// Le texte lu par readText, plus les lignes et la taille de l'image si elles existent.
function readTranscription(payload: unknown): PageTranscription | null {
  const text = readText(payload)
  if (text === null) return null

  const response = payload as PageTranscriptionResponse
  const entities = Array.isArray(response.entities) ? response.entities : null
  if (!response.lines) {
    return { text, lines: [], imageSize: null, complete: false, entities }
  }
  let imageSize: [number, number] | null = null
  if (response.image_width && response.image_height) {
    imageSize = [response.image_width, response.image_height]
  }
  return { text, lines: response.lines, imageSize, complete: true, entities }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'))
      return
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(new DOMException('Aborted', 'AbortError'))
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

// null : pas encore de transcription. Une chaîne vide reste une transcription.
export async function getPageTranscription(
  documentId: string,
  pageId: string,
  signal?: AbortSignal,
): Promise<PageTranscription | null> {
  try {
    const payload = await request<unknown>(
      `/documents/${documentId}/pages/${pageId}/transcription`,
      { signal },
    )
    return readTranscription(payload)
  } catch (error) {
    if (signal?.aborted) throw error
    if (error instanceof ApiError && error.status === 404) return null
    throw error
  }
}

// Nouveau texte d'une ligne détectée, repérée par son index.
export type TranscriptionLineUpdate = {
  index: number
  text: string
}

// Corrige le texte de lignes déjà détectées. Le backend reconstruit le texte de la page ;
// si quelque chose a changé, les entités sont recherchées à nouveau (entities: null).
// Route : PATCH /documents/{id}/pages/{pageId}/transcription  { lines: [{ index, text }] }
export async function updatePageTranscription(
  documentId: string,
  pageId: string,
  lines: TranscriptionLineUpdate[],
  signal?: AbortSignal,
): Promise<PageTranscription> {
  const payload = await request<unknown>(`/documents/${documentId}/pages/${pageId}/transcription`, {
    method: 'PATCH',
    body: JSON.stringify({ lines }),
    signal,
  })
  const transcription = readTranscription(payload)
  if (transcription === null) throw new ApiError(0, 'Transcription')
  return transcription
}

// Job encore en attente ou en cours sur le serveur (page_id null : tout le document).
export type ActiveTranscriptionJob = {
  job_id: string
  status: string
  page_id: string | null
}

// Les jobs du document qui ne sont pas terminés, pour les suivre après un rechargement.
export async function getActiveJobs(
  documentId: string,
  signal?: AbortSignal,
): Promise<ActiveTranscriptionJob[]> {
  try {
    return await request<ActiveTranscriptionJob[]>(`/transcriptions/document/${documentId}/jobs`, {
      signal,
    })
  } catch (error) {
    if (signal?.aborted) throw error
    if (error instanceof ApiError && (error.status === 403 || error.status === 404)) return []
    throw error
  }
}

async function startJob(path: string, signal?: AbortSignal): Promise<string> {
  const job = await request<TranscriptionJob>(path, { method: 'POST', signal })
  if (!job.job_id) throw new ApiError(0, 'Transcription')
  return job.job_id
}

// Lance la transcription d'une page et renvoie l'identifiant du job.
export function startPageTranscription(
  documentId: string,
  pageId: string,
  signal?: AbortSignal,
): Promise<string> {
  return startJob(`/transcriptions/document/${documentId}/pages/${pageId}`, signal)
}

// Lance la transcription des pages restantes du document et renvoie l'identifiant du job.
export function startDocumentTranscription(
  documentId: string,
  signal?: AbortSignal,
): Promise<string> {
  return startJob(`/transcriptions/document/${documentId}`, signal)
}

// Attend que le job de la page se termine, puis renvoie le texte enregistré pour la page.
export async function waitForPageTranscription(
  documentId: string,
  pageId: string,
  jobId: string,
  signal?: AbortSignal,
): Promise<PageTranscription> {
  const started = Date.now()
  while (!signal?.aborted) {
    const current = await request<TranscriptionJob>(`/transcriptions/jobs/${jobId}`, {
      signal,
      headers: { 'X-CSRF-Token': await ensureCsrf() },
    })
    const status = (current.status ?? '').toLowerCase()

    if (DONE_STATUSES.has(status)) {
      const text = await getPageTranscription(documentId, pageId, signal)
      if (text !== null) return text
    } else if (status && !PENDING_STATUSES.has(status)) {
      throw new ApiError(0, 'Transcription failed')
    }

    if (Date.now() - started > POLL_TIMEOUT_MS) throw new ApiError(0, 'Transcription timed out')
    await sleep(POLL_INTERVAL_MS, signal)
  }

  throw new DOMException('Aborted', 'AbortError')
}

// Attend que le job du document se termine.
// onTick est appelé à chaque relecture du job, pour relire les pages déjà terminées.
export async function waitForDocumentTranscription(
  jobId: string,
  pageCount: number,
  signal?: AbortSignal,
  onTick?: () => void,
): Promise<void> {
  const timeout = POLL_TIMEOUT_MS + pageCount * PAGE_TIMEOUT_MS
  const started = Date.now()
  while (!signal?.aborted) {
    const current = await request<TranscriptionJob>(`/transcriptions/jobs/${jobId}`, {
      signal,
      headers: { 'X-CSRF-Token': await ensureCsrf() },
    })
    const status = (current.status ?? '').toLowerCase()

    if (DONE_STATUSES.has(status)) return
    if (status && !PENDING_STATUSES.has(status)) throw new ApiError(0, 'Transcription failed')
    if (Date.now() - started > timeout) throw new ApiError(0, 'Transcription timed out')
    if (onTick) onTick()
    await sleep(POLL_INTERVAL_MS, signal)
  }

  throw new DOMException('Aborted', 'AbortError')
}

// Lance la transcription de la page et attend le texte enregistré.
export async function transcribePage(
  documentId: string,
  pageId: string,
  signal?: AbortSignal,
): Promise<PageTranscription> {
  const jobId = await startPageTranscription(documentId, pageId, signal)
  return waitForPageTranscription(documentId, pageId, jobId, signal)
}

// Transcrit toutes les pages qui n'ont pas encore de transcription complète.
export async function transcribeDocument(
  documentId: string,
  pageCount: number,
  signal?: AbortSignal,
  onTick?: () => void,
): Promise<void> {
  const jobId = await startDocumentTranscription(documentId, signal)
  return waitForDocumentTranscription(jobId, pageCount, signal, onTick)
}

// Une page du document dont la transcription contient le terme cherché.
export type DocumentSearchHit = {
  page_id: string
  page_number: number
  text_excerpt: string
}

// Le backend exige au moins 3 caractères (GET /documents/{id}/search?term=...).
export const SEARCH_MIN_LENGTH = 3

export async function searchDocument(
  documentId: string,
  query: string,
  signal?: AbortSignal,
): Promise<DocumentSearchHit[]> {
  const trimmed = query.trim()
  if (trimmed.length < SEARCH_MIN_LENGTH) return []
  return request<DocumentSearchHit[]>(
    `/documents/${encodeURIComponent(documentId)}/search?term=${encodeURIComponent(trimmed)}`,
    { signal },
  )
}
