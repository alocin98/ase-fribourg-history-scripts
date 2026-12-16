// Bounding box in original image pixels, ordered [left, top, right, bottom].
export type BBox = [number, number, number, number]

export type TranscriptionWord = {
  text: string
  // Mean probability of the word's characters, between 0 and 1.
  confidence: number
}

export type TranscriptionLine = {
  index: number
  text: string
  bbox: BBox | null
  // Between 0 and 1, or null if the model omitted it.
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
  // Offsets within the full page text.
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
  // False for old text-only transcriptions, which need to be redone.
  complete: boolean
  // Entities found in the transcription, or null if detection is still needed.
  entities: RecognizedEntity[] | null
}

// Nouveau texte d'une ligne détectée, repérée par son index.
export type TranscriptionLineUpdate = {
  index: number
  text: string
}

// Job encore en attente ou en cours sur le serveur (page_id null : tout le document).
export type ActiveTranscriptionJob = {
  job_id: string
  status: string
  page_id: string | null
}

// A document page whose transcription contains the search term.
export type DocumentSearchHit = {
  page_id: string
  page_number: number
  text_excerpt: string
}
