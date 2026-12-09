import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import type {
  PageTranscription,
  RecognizedEntity,
  TranscriptionLine as TranscriptionLineData,
  TranscriptionLineUpdate,
} from '../../../api/transcription'
import EntitiesToggle from '../EntitiesToggle'
import type { LineEntity } from '../entities'
import LineSource from '../LineSource'
import type { PageLayout } from '../pageLayout'
import PageTranscript from '../PageTranscript'
import TranscriptionEditor from '../TranscriptionEditor'
import TranscriptionLine from '../TranscriptionLine'
import { PencilIcon } from './icons'
import { panelClass, panelTitleClass } from './styles'

type Status = 'failed' | 'lostJob' | 'waiting' | 'ready'

// Right column: transcription of the selected page, in read mode or correction mode.
export default function TranscriptionPanel({
  transcription,
  lines,
  layout,
  status,
  pageId,
  imageSrc,
  activeLine,
  activeIndex,
  revealActive,
  focusedIndex,
  entities,
  showEntities,
  onShowEntitiesChange,
  canEditText,
  editing,
  saving,
  editError,
  entityCard,
  onStartEditing,
  onSave,
  onCancelEditing,
  onHover,
  onOpen,
  onEntityInspect,
}: {
  transcription: PageTranscription | null | undefined
  lines: TranscriptionLineData[]
  layout: PageLayout | null
  status: Status
  pageId: string | null
  imageSrc: string
  activeLine: TranscriptionLineData | null
  activeIndex: number | null
  revealActive: boolean
  focusedIndex: number | null
  entities: Record<number, LineEntity[]>
  showEntities: boolean
  onShowEntitiesChange: (next: boolean) => void
  canEditText: boolean
  editing: boolean
  saving: boolean
  editError: string | null
  entityCard: ReactNode
  onStartEditing: () => void
  onSave: (updates: TranscriptionLineUpdate[]) => void
  onCancelEditing: () => void
  onHover: (index: number | null) => void
  onOpen: (index: number) => void
  onEntityInspect: (entity: RecognizedEntity) => void
}) {
  const { t } = useTranslation()
  const hasText = !!transcription && transcription.text !== ''
  const hasBoxes = lines.some((line) => line.bbox !== null)
  const imageSize = transcription ? transcription.imageSize : null

  let body: ReactNode
  if (status === 'failed' || status === 'lostJob') {
    body = (
      <p className="m-0 text-ink-subtle" role="alert">
        {t(status === 'lostJob' ? 'errors.transcriptionJobNotFound' : 'errors.transcriptionFailed')}
      </p>
    )
  } else if (status === 'waiting') {
    body = <p className="m-0 text-ink-subtle">{t('documents.transcribing')}</p>
  } else if (hasText && layout) {
    body = (
      <PageTranscript
        layout={layout}
        activeIndex={activeIndex}
        revealActive={revealActive}
        focusedIndex={focusedIndex}
        onHover={onHover}
        onOpen={onOpen}
        onEntityInspect={onEntityInspect}
        entities={entities}
      />
    )
  } else if (hasText) {
    body = (
      <ol className="m-0 grid list-none gap-0.5 p-0">
        {lines.map((line) => (
          <TranscriptionLine
            key={line.index}
            line={line}
            active={line.index === activeIndex}
            reveal={revealActive || line.index === focusedIndex}
            onHover={onHover}
            onOpen={onOpen}
            onEntityInspect={onEntityInspect}
            entities={entities[line.index] ?? []}
          />
        ))}
      </ol>
    )
  } else if (transcription === undefined && pageId) {
    body = <p className="m-0 text-ink-subtle">{t('common.loading')}</p>
  } else {
    body = <p className="m-0 text-ink-pale">{t('documents.transcriptionEmpty')}</p>
  }

  return (
    <section className={`${panelClass} relative p-5 max-[899px]:min-h-[20rem]`}>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className={panelTitleClass}>{t('documents.transcription')}</h2>
        <div className="flex flex-wrap items-center gap-3">
          {!editing && transcription?.entities && transcription.text !== '' && (
            <EntitiesToggle checked={showEntities} onChange={onShowEntitiesChange} />
          )}
          {canEditText && !editing && (
            <button
              type="button"
              className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-line-strong bg-card px-3 font-sans text-[0.75rem] font-bold text-accent-strong hover:border-line-hover"
              onClick={onStartEditing}
            >
              <PencilIcon />
              {t('documents.editTranscription.action')}
            </button>
          )}
        </div>
      </div>
      {!editing && entityCard}
      {hasBoxes && !editing && (
        <div className="mt-3">
          <LineSource
            src={imageSrc}
            size={imageSize}
            line={activeLine}
            number={activeLine ? layout?.numbers[activeLine.index] : undefined}
          />
        </div>
      )}
      {editing ? (
        <TranscriptionEditor
          key={pageId}
          lines={lines}
          saving={saving}
          error={editError}
          onSave={onSave}
          onCancel={onCancelEditing}
        />
      ) : (
        <div className="mt-4 min-h-0 flex-1 overflow-y-auto font-sans text-[0.98rem] leading-7 break-words whitespace-pre-wrap text-ink-soft">
          {body}
        </div>
      )}
    </section>
  )
}
