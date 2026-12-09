import type { RecognizedEntity, TranscriptionLine } from '../../api/transcription'

export type LineEntity = RecognizedEntity & { start: number; end: number }

// Converts offsets in the complete page text to offsets inside each displayed line.
export function entitiesByLine(
  fullText: string,
  lines: TranscriptionLine[],
  entities: RecognizedEntity[],
): Record<number, LineEntity[]> {
  const result: Record<number, LineEntity[]> = {}
  let cursor = 0

  for (const line of lines) {
    const lineStart = fullText.indexOf(line.text, cursor)
    if (lineStart < 0) {
      result[line.index] = []
      continue
    }
    const lineEnd = lineStart + line.text.length
    result[line.index] = entities
      .filter((entity) => entity.start < lineEnd && entity.end > lineStart)
      .map((entity) => ({
        ...entity,
        // An entity may cross an OCR line break. Keep its full text for the
        // Wikipedia query, but clip the highlighted span to this line.
        start: Math.max(entity.start, lineStart) - lineStart,
        end: Math.min(entity.end, lineEnd) - lineStart,
      }))
      .sort((left, right) => left.start - right.start || right.end - left.end)
    cursor = lineEnd
  }

  return result
}
