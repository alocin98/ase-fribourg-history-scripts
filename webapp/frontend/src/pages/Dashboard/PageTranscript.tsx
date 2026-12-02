import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import type { TranscriptionLine as Line } from '../../api/transcription'
import type { LineEntity } from './entities'
import type { PageLayout } from './pageLayout'
import { highlightedText } from './highlightedText'
import { confidenceLevel, confidencePercent } from './transcriptionLines'

type Props = {
  layout: PageLayout
  activeIndex: number | null
  // Vrai quand la ligne active l'est depuis l'image : on la ramène dans la zone visible.
  revealActive: boolean
  // Ligne choisie dans la recherche, ramenée elle aussi dans la zone visible.
  focusedIndex: number | null
  onHover: (index: number | null) => void
  onOpen: (index: number) => void
  onEntityInspect?: (entity: LineEntity) => void
  entities: Record<number, LineEntity[]>
}

type FragmentProps = {
  line: Line
  gap: number
  first: boolean
  active: boolean
  reveal: boolean
  onHover: (index: number | null) => void
  onOpen: (index: number) => void
  onEntityInspect?: (entity: LineEntity) => void
  entities: LineEntity[]
}

// Une colonne plus étroite que cette part de la page (dates en marge, numéro de page)
// prend la largeur de son texte au lieu d'une part proportionnelle, pour ne pas le couper.
const NARROW_COLUMN = 0.15

// Un fragment de ligne tel que BLLA l'a découpé, relié à son cadre sur l'image.
// C'est du texte en ligne (et non un bouton) pour qu'il se coupe comme le reste du texte.
function Fragment({
  line,
  gap,
  first,
  active,
  reveal,
  onHover,
  onOpen,
  onEntityInspect,
  entities,
}: FragmentProps) {
  const { t } = useTranslation()
  const ref = useRef<HTMLSpanElement>(null)
  const low = confidenceLevel(line.confidence) === 'low'

  useEffect(() => {
    if (active && reveal) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [active, reveal])

  // L'écart vient de l'image, borné : entre deux fragments d'une même ligne, c'est le
  // plus souvent une coupure de la segmentation plutôt qu'un vrai blanc.
  const marginLeft = first ? undefined : `clamp(0.3em, ${(gap * 100).toFixed(2)}%, 2em)`

  return (
    <span
      ref={ref}
      role="button"
      tabIndex={0}
      aria-haspopup="dialog"
      style={{ marginLeft }}
      className={`cursor-pointer rounded-[3px] px-0.5 box-decoration-clone transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#8a5a2b]/40 ${active ? 'bg-[#f0e2c8]' : 'hover:bg-[#f7efe1]'} ${low ? 'underline decoration-[#ef4444]/60 decoration-dotted decoration-[1.5px] underline-offset-[5px]' : ''}`}
      title={
        line.confidence !== null
          ? t('documents.confidence', { value: confidencePercent(line.confidence) })
          : undefined
      }
      onMouseEnter={() => onHover(line.index)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(line.index)}
      onBlur={() => onHover(null)}
      onClick={() => onOpen(line.index)}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        onOpen(line.index)
      }}
    >
      {line.text ? (
        highlightedText(
          line.text,
          entities,
          (kind) => t(`documents.entities.${kind}`),
          onEntityInspect,
        )
      ) : (
        <span className="text-[#a8957b]">—</span>
      )}
    </span>
  )
}

// La transcription disposée comme la page : une colonne par colonne de texte de l'image
// (deux pour une double page), chaque rangée à sa hauteur sur la page, ses fragments
// de gauche à droite. Le numéro d'une ligne s'affiche au survol, au-dessus du texte.
export default function PageTranscript({
  layout,
  activeIndex,
  revealActive,
  focusedIndex,
  onHover,
  onOpen,
  onEntityInspect,
  entities,
}: Props) {
  let total = 0
  for (const column of layout.columns) total = total + column.width
  const tracks = layout.columns.map((column) =>
    column.width < total * NARROW_COLUMN ? 'max-content' : `minmax(0, ${column.width}fr)`,
  )

  return (
    <div
      className="grid font-sans text-[0.98rem] leading-7 text-[#33251a]"
      style={{
        gridTemplateColumns: tracks.join(' '),
        gridTemplateRows: `repeat(${layout.slots}, minmax(1.75rem, auto))`,
      }}
    >
      {layout.columns.map((column, c) => (
        <ol
          key={c}
          className={`m-0 grid list-none p-0 ${c > 0 ? 'ml-4 border-l border-[#efe5d3] pl-4' : ''}`}
          style={{ gridColumn: c + 1, gridRow: '1 / -1', gridTemplateRows: 'subgrid' }}
        >
          {column.rows.map((row) => (
            <li
              key={row.number}
              className="min-w-0 break-words"
              // Le retrait s'applique à toute la rangée : une ligne trop longue se replie
              // sous son début, pas contre le bord de la colonne.
              style={{ gridRow: row.slot + 1, paddingLeft: `${(row.indent * 100).toFixed(2)}%` }}
            >
              {row.fragments.map((fragment, f) => (
                <Fragment
                  key={fragment.line.index}
                  line={fragment.line}
                  gap={fragment.gap}
                  first={f === 0}
                  active={fragment.line.index === activeIndex}
                  reveal={revealActive || fragment.line.index === focusedIndex}
                  onHover={onHover}
                  onOpen={onOpen}
                  onEntityInspect={onEntityInspect}
                  entities={entities[fragment.line.index] ?? []}
                />
              ))}
            </li>
          ))}
        </ol>
      ))}
    </div>
  )
}
