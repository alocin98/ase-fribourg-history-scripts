import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import type { TranscriptionLine, TranscriptionLineUpdate } from '../../api/transcription'

type Props = {
  lines: TranscriptionLine[]
  saving: boolean
  // Error message already translated, or null if there is none.
  error: string | null
  // Receives only the lines whose text changed.
  onSave: (updates: TranscriptionLineUpdate[]) => void
  onCancel: () => void
}

// Transcription correction form: one field per detected line.
// Only the modified lines are sent to the backend.
export default function TranscriptionEditor({ lines, saving, error, onSave, onCancel }: Props) {
  const { t } = useTranslation()
  const formId = useId()
  const [drafts, setDrafts] = useState<Record<number, string>>(() => {
    const initial: Record<number, string> = {}
    for (const line of lines) initial[line.index] = line.text
    return initial
  })

  const changes: TranscriptionLineUpdate[] = []
  for (const line of lines) {
    const draft = drafts[line.index] ?? line.text
    if (draft !== line.text) changes.push({ index: line.index, text: draft })
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving) return
    if (changes.length === 0) {
      onCancel()
      return
    }
    onSave(changes)
  }

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      aria-label={t('documents.editTranscription.title')}
      onSubmit={submit}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !saving) {
          event.preventDefault()
          onCancel()
        }
      }}
    >
      <p className="mt-3 mb-0 shrink-0 font-sans text-[0.8rem] leading-5 text-ink-subtle">
        {t('documents.editTranscription.hint')}
      </p>
      <ol className="mt-3 mb-0 grid min-h-0 flex-1 list-none content-start gap-1.5 overflow-y-auto p-0 pr-1">
        {lines.map((line) => {
          const inputId = `${formId}-line-${line.index}`
          const value = drafts[line.index] ?? line.text
          const changed = value !== line.text
          return (
            <li
              key={line.index}
              className="grid grid-cols-[1.75rem_minmax(0,1fr)] items-start gap-2"
            >
              <label
                htmlFor={inputId}
                className="pt-2 text-right font-sans text-[0.72rem] text-ink-pale tabular-nums"
              >
                <span className="sr-only">
                  {t('documents.editTranscription.lineLabel', { n: line.index })}
                </span>
                <span aria-hidden="true">{line.index}</span>
              </label>
              <textarea
                id={inputId}
                rows={1}
                value={value}
                disabled={saving}
                spellCheck={false}
                className={`field-sizing-content min-h-9 w-full resize-none rounded-lg border px-2.5 py-1.5 font-sans text-[0.95rem] leading-6 text-ink-soft outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 disabled:opacity-60 ${changed ? 'border-edited bg-edited-bg' : 'border-line bg-card'}`}
                onChange={(event) => {
                  const next = event.target.value
                  setDrafts((current) => ({ ...current, [line.index]: next }))
                }}
                onKeyDown={(event) => {
                  // A detected line stays a single line: Enter saves instead of adding a line break.
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    event.currentTarget.form?.requestSubmit()
                  }
                }}
              />
            </li>
          )
        })}
      </ol>
      {error && (
        <p className="mt-3 mb-0 shrink-0 text-[0.85rem] text-danger" role="alert">
          {error}
        </p>
      )}
      <div className="mt-4 flex shrink-0 flex-wrap items-center justify-end gap-2">
        <span className="mr-auto font-sans text-[0.75rem] text-ink-subtle" aria-live="polite">
          {t('documents.editTranscription.changed', { count: changes.length })}
        </span>
        <button
          type="button"
          className="inline-flex h-9 cursor-pointer items-center justify-center rounded-full border border-line-strong bg-card px-4 font-sans text-[0.8rem] font-bold text-accent-strong disabled:cursor-not-allowed disabled:opacity-60"
          disabled={saving}
          onClick={onCancel}
        >
          {t('documents.cancel')}
        </button>
        <button
          type="submit"
          className="inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-full bg-accent px-4 font-sans text-[0.8rem] font-bold text-white hover:bg-accent-deep disabled:cursor-not-allowed disabled:opacity-60"
          disabled={saving || changes.length === 0}
          aria-busy={saving}
        >
          {saving && (
            <span
              className="size-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white"
              aria-hidden="true"
            />
          )}
          {saving ? t('documents.editTranscription.saving') : t('documents.save')}
        </button>
      </div>
    </form>
  )
}
