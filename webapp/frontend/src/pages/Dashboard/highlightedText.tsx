import type { EntityLabel } from '../../api/transcription'
import type { LineEntity } from './entities'

const entityColors = {
  person: 'bg-[#efdde3] decoration-[#8e3b5f]',
  date: 'bg-[#f6e3b4] decoration-[#a16207]',
  location: 'bg-[#d9e8de] decoration-[#2f6b4f]',
}

// Texte d'une ligne avec ses entités surlignées ; un clic ou le survol ouvre le résumé.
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
        className={`rounded-sm px-0.5 text-inherit underline decoration-2 underline-offset-2 ${entity.label === 'date' ? '' : 'cursor-help'} ${entityColors[entity.label]}`}
        title={label(entity.label)}
        onMouseEnter={() => {
          if (entity.label !== 'date') inspect?.(entity)
        }}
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
