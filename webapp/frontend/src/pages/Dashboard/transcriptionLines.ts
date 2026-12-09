import type { PageTranscription, TranscriptionLine } from '../../api/transcription'

export type ConfidenceLevel = 'high' | 'medium' | 'low' | 'unknown'

// Line confidence is the mean of the probabilities PP-OCRv6 assigns to its
// chosen characters, rounded to a whole percentage.
export function confidencePercent(confidence: number): number {
  return Math.round(Math.min(1, Math.max(0, confidence)) * 100)
}

// Color thresholds for the displayed percentage are green ≥ 90, orange 70–89, and red < 70.
export const CONFIDENCE_BANDS = { high: 90, medium: 70 }

export function confidenceLevel(confidence: number | null): ConfidenceLevel {
  if (confidence === null) return 'unknown'
  const percent = confidencePercent(confidence)
  if (percent >= CONFIDENCE_BANDS.high) return 'high'
  if (percent >= CONFIDENCE_BANDS.medium) return 'medium'
  return 'low'
}

// Share colors between each transcript line and its image box.
export const levelColors: Record<ConfidenceLevel, { chip: string; stroke: string }> = {
  high: {
    chip: 'bg-confidence-high-bg text-confidence-high-text',
    stroke: 'var(--color-confidence-high)',
  },
  medium: {
    chip: 'bg-confidence-medium-bg text-confidence-medium-text',
    stroke: 'var(--color-confidence-medium)',
  },
  low: {
    chip: 'bg-confidence-low-bg text-confidence-low-text',
    stroke: 'var(--color-confidence-low)',
  },
  unknown: {
    chip: 'bg-confidence-unknown-bg text-confidence-unknown',
    stroke: 'var(--color-confidence-unknown)',
  },
}

// Display model lines when available. For older text-only transcriptions,
// split the text into lines without boxes or confidence scores.
export function linesOf(transcription: PageTranscription): TranscriptionLine[] {
  if (transcription.complete) return transcription.lines
  if (transcription.text === '') return []

  const lines: TranscriptionLine[] = []
  const rows = transcription.text.split('\n')
  for (let i = 0; i < rows.length; i++) {
    lines.push({ index: i + 1, text: rows[i], bbox: null, confidence: null, words: [] })
  }
  return lines
}

// A page or document rating averages confidence across all lines, uses the
// same color thresholds as individual lines, and counts lines in each band.
export type Rating = {
  level: ConfidenceLevel
  average: number
  counts: Record<ConfidenceLevel, number>
}

export function pageRating(lines: TranscriptionLine[]): Rating | null {
  const average = averageConfidence(lines)
  if (average === null) return null

  const counts = { high: 0, medium: 0, low: 0, unknown: 0 }
  for (const line of lines) {
    const level = confidenceLevel(line.confidence)
    counts[level] = counts[level] + 1
  }
  return { level: confidenceLevel(average), average, counts }
}

// Average line confidence over lines that have a confidence score.
export function averageConfidence(lines: TranscriptionLine[]): number | null {
  let sum = 0
  let count = 0
  for (const line of lines) {
    if (line.confidence !== null) {
      sum = sum + line.confidence
      count = count + 1
    }
  }
  if (count === 0) return null
  return sum / count
}
