import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import type { TranscriptionLine, TranscriptionLineUpdate } from '../../api/transcription'

type Props = {
  lines: TranscriptionLine[]
  saving: boolean
  // Message d'erreur déjà traduit, null s'il n'y en a pas.
  error: string | null
  // Reçoit seulement les lignes dont le texte a changé.
  onSave: (updates: TranscriptionLineUpdate[]) => void
  onCancel: () => void
}

// Formulaire de correction de la transcription : un champ par ligne détectée.
// Seules les lignes modifiées sont envoyées au backend.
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
      <p className="mt-3 mb-0 shrink-0 font-sans text-[0.8rem] leading-5 text-[#6b5a45]">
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
                className="pt-2 text-right font-sans text-[0.72rem] text-[#a8957b] tabular-nums"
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
                className={`field-sizing-content min-h-9 w-full resize-none rounded-lg border px-2.5 py-1.5 font-sans text-[0.95rem] leading-6 text-[#33251a] outline-none focus:border-[#8a5a2b] focus:ring-2 focus:ring-[#8a5a2b]/20 disabled:opacity-60 ${changed ? 'border-[#d9a441] bg-[#fffbeb]' : 'border-[#e8dcc8] bg-[#fffdf8]'}`}
                onChange={(event) => {
                  const next = event.target.value
                  setDrafts((current) => ({ ...current, [line.index]: next }))
                }}
                onKeyDown={(event) => {
                  // Une ligne détectée reste une seule ligne : Entrée enregistre au lieu d'ajouter un saut.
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
        <p className="mt-3 mb-0 shrink-0 text-[0.85rem] text-[#dc2626]" role="alert">
          {error}
        </p>
      )}
      <div className="mt-4 flex shrink-0 flex-wrap items-center justify-end gap-2">
        <span className="mr-auto font-sans text-[0.75rem] text-[#6b5a45]" aria-live="polite">
          {t('documents.editTranscription.changed', { count: changes.length })}
        </span>
        <button
          type="button"
          className="inline-flex h-9 cursor-pointer items-center justify-center rounded-full border border-[#dfcfb2] bg-[#fffdf8] px-4 font-sans text-[0.8rem] font-bold text-[#7a4d22] disabled:cursor-not-allowed disabled:opacity-60"
          disabled={saving}
          onClick={onCancel}
        >
          {t('documents.cancel')}
        </button>
        <button
          type="submit"
          className="inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-full bg-[#8a5a2b] px-4 font-sans text-[0.8rem] font-bold text-white hover:bg-[#6e4520] disabled:cursor-not-allowed disabled:opacity-60"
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
