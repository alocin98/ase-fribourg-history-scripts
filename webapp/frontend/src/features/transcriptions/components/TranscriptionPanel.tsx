import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { EntityInfoState } from '../hooks/useEntitySummary'
import type {
  PageTranscription,
  RecognizedEntity,
  TranscriptionLine as TranscriptionLineData,
  TranscriptionLineUpdate,
} from '../types'
import { entitiesByLine } from '../utils/entities'
import type { PageLayout } from '../utils/pageLayout'
import EntitiesToggle from './EntitiesToggle'
import EntitySummaryCard from './EntitySummaryCard'
import LineSource from './LineSource'
import PageTranscript from './PageTranscript'
import TranscriptionEditor from './TranscriptionEditor'
import TranscriptionLine from './TranscriptionLine'

const SHOW_ENTITIES_KEY = 'ase_show_entities'

type Props = {
  pageId: string | null
  imageSrc: string
  imageSize: [number, number] | null
  transcription: PageTranscription | null | undefined
  lines: TranscriptionLineData[]
  layout: PageLayout | null
  hasBoxes: boolean
  activeIndex: number | null
  activeLine: TranscriptionLineData | null
  revealFromImage: boolean
  focusedIndex: number | null
  waiting: boolean
  failed: boolean
  lostJob: boolean
  canEditText: boolean
  isEditing: boolean
  isSavingEdit: boolean
  editError: string | null
  entityInfo: EntityInfoState | null
  onHover: (index: number | null) => void
  onOpen: (index: number) => void
  onStartEditing: () => void
  onSaveEditing: (updates: TranscriptionLineUpdate[]) => void
  onCancelEditing: () => void
  onEntityInspect: (entity: RecognizedEntity) => void
  onEntityClose: () => void
}

export default function TranscriptionPanel({
  pageId,
  imageSrc,
  imageSize,
  transcription,
  lines,
  layout,
  hasBoxes,
  activeIndex,
  activeLine,
  revealFromImage,
  focusedIndex,
  waiting,
  failed,
  lostJob,
  canEditText,
  isEditing,
  isSavingEdit,
  editError,
  entityInfo,
  onHover,
  onOpen,
  onStartEditing,
  onSaveEditing,
  onCancelEditing,
  onEntityInspect,
  onEntityClose,
}: Props) {
  const { t } = useTranslation()
  const [showEntities, setShowEntities] = useState(
    () => localStorage.getItem(SHOW_ENTITIES_KEY) === 'true',
  )

  const lineEntities =
    showEntities && transcription?.entities
      ? entitiesByLine(transcription.text, lines, transcription.entities)
      : {}

  return (
    <section className="relative flex min-h-0 flex-col overflow-hidden rounded-[1.25rem] bg-[#fffdf8] p-5 shadow-[0_10px_28px_rgba(42,29,16,0.06)] max-[899px]:min-h-[20rem]">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="m-0 font-sans text-[0.72rem] font-semibold tracking-[0.08em] text-[#6b5a45] uppercase">
          {t('documents.transcription')}
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          {!isEditing && transcription?.entities && transcription.text !== '' && (
            <EntitiesToggle
              checked={showEntities}
              onChange={(next) => {
                setShowEntities(next)
                localStorage.setItem(SHOW_ENTITIES_KEY, String(next))
              }}
            />
          )}
          {canEditText && !isEditing && (
            <button
              type="button"
              className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[#dfcfb2] bg-[#fffdf8] px-3 font-sans text-[0.75rem] font-bold text-[#7a4d22] hover:border-[#d9c19a]"
              onClick={onStartEditing}
            >
              <svg
                viewBox="0 0 24 24"
                width="14"
                height="14"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M4 20h4L19 9l-4-4L4 16v4z" />
                <path d="M13.5 6.5l4 4" />
              </svg>
              {t('documents.editTranscription.action')}
            </button>
          )}
        </div>
      </div>

      {!isEditing && entityInfo && entityInfo.pageId === pageId && (
        <EntitySummaryCard
          entity={entityInfo.entity}
          loading={entityInfo.loading}
          failed={entityInfo.failed}
          result={entityInfo.result}
          onClose={onEntityClose}
        />
      )}

      {hasBoxes && !isEditing && (
        <div className="mt-3">
          <LineSource
            src={imageSrc}
            size={imageSize}
            line={activeLine}
            number={activeLine ? layout?.numbers[activeLine.index] : undefined}
          />
        </div>
      )}

      {isEditing && pageId ? (
        <TranscriptionEditor
          key={pageId}
          lines={lines}
          saving={isSavingEdit}
          error={editError}
          onSave={onSaveEditing}
          onCancel={onCancelEditing}
        />
      ) : (
        <div className="mt-4 min-h-0 flex-1 overflow-y-auto font-sans text-[0.98rem] leading-7 break-words whitespace-pre-wrap text-[#33251a]">
          {failed ? (
            <p className="m-0 text-[#6b5a45]" role="alert">
              {t(lostJob ? 'errors.transcriptionJobNotFound' : 'errors.transcriptionFailed')}
            </p>
          ) : waiting ? (
            <p className="m-0 text-[#6b5a45]">{t('documents.transcribing')}</p>
          ) : transcription && transcription.text !== '' && layout ? (
            <PageTranscript
              layout={layout}
              activeIndex={activeIndex}
              revealActive={revealFromImage}
              focusedIndex={focusedIndex}
              onHover={onHover}
              onOpen={onOpen}
              onEntityInspect={onEntityInspect}
              entities={lineEntities}
            />
          ) : transcription && transcription.text !== '' ? (
            <ol className="m-0 grid list-none gap-0.5 p-0">
              {lines.map((line) => (
                <TranscriptionLine
                  key={line.index}
                  line={line}
                  active={line.index === activeIndex}
                  reveal={revealFromImage || (focusedIndex !== null && line.index === focusedIndex)}
                  onHover={onHover}
                  onOpen={onOpen}
                  onEntityInspect={onEntityInspect}
                  entities={lineEntities[line.index] ?? []}
                />
              ))}
            </ol>
          ) : transcription === undefined && pageId ? (
            <p className="m-0 text-[#6b5a45]">{t('common.loading')}</p>
          ) : (
            <p className="m-0 text-[#a8957b]">{t('documents.transcriptionEmpty')}</p>
          )}
        </div>
      )}
    </section>
  )
}
