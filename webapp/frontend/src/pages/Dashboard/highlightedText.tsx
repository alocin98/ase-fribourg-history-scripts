import type { EntityLabel } from '../../api/transcription'
import type { LineEntity } from './entities'

const entityColors = {
  person: 'bg-person-bg decoration-person-text',
  date: 'bg-date-bg decoration-date-text',
  location: 'bg-location-bg decoration-location-text',
}

// Highlight entities in the line text. Only a click opens the summary.
export function highlightedText(
  text: string,
  entities: LineEntity[],
  label: (kind: EntityLabel) => string,
  inspect?: (entity: LineEntity) => void,
) {
  const parts = []
  let cursor = 0
  for (const entity of entities) {
    if (entity.start < cursor || entity.end <= entity.start || entity.end > text.length) continue
    if (entity.start > cursor) parts.push(text.slice(cursor, entity.start))
    parts.push(
      <mark
        key={`${entity.start}-${entity.end}-${entity.label}`}
        className={`rounded-sm px-0.5 text-inherit underline decoration-2 underline-offset-2 ${entity.label === 'date' ? '' : 'cursor-pointer'} ${entityColors[entity.label]}`}
        title={label(entity.label)}
        onClick={(event) => {
          if (entity.label === 'date') return
          event.stopPropagation()
          inspect?.(entity)
        }}
      >
        {text.slice(entity.start, entity.end)}
      </mark>,
    )
    cursor = entity.end
  }
  if (cursor < text.length) parts.push(text.slice(cursor))
  return parts
}
