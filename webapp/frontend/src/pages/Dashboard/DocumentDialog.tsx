import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { createDocument } from '../../api/documents'
import type { ErrorKey } from '../../i18n'

const fieldClass =
  'mt-2 w-full rounded-xl border border-line-muted bg-surface-soft px-3.5 py-3 font-sans text-base font-normal text-ink outline-none placeholder:text-ink-pale focus:border-accent focus:bg-card focus:shadow-[0_0_0_3px_rgba(138,90,43,0.12)]'

// Native modal for creating a document.
// The parent mounts it on open and unmounts it in `onClose`. Escape and backdrop clicks close it.
export default function DocumentDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [error, setError] = useState<ErrorKey | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const nextTitle = title.trim()
    const nextDescription = description.trim()
    if (!nextTitle || !nextDescription) {
      setError('errors.requiredFields')
      return
    }
    setIsSaving(true)
    setError(null)
    try {
      const created = await createDocument(nextTitle, nextDescription)
      navigate(`/app/documents/${created.id}/overview`)
    } catch {
      setError('errors.server')
      setIsSaving(false)
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="document-dialog-title"
      className="m-auto w-[calc(100%-2rem)] max-w-xl rounded-2xl border border-line bg-card p-6 text-left whitespace-normal text-ink shadow-[0_24px_60px_rgba(42,29,16,0.18)] backdrop:bg-ink/40 sm:p-8"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close()
      }}
    >
      <h2
        id="document-dialog-title"
        className="m-0 font-serif text-[1.4rem] leading-tight font-semibold text-ink"
      >
        {t('documents.create')}
      </h2>
      <p className="mt-2 mb-0 font-sans text-[0.95rem] leading-6 text-ink-subtle">
        {t('documents.createHint')}
      </p>
      <form className="mt-6" onSubmit={handleSubmit}>
        <label className="block font-sans text-[0.85rem] font-semibold text-ink-soft">
          {t('documents.name')}
          <input
            className={fieldClass}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            autoFocus
          />
        </label>
        <label className="mt-5 block font-sans text-[0.85rem] font-semibold text-ink-soft">
          {t('documents.description')}
          <textarea
            className={`${fieldClass} min-h-32 resize-y`}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        {error && (
          <p className="mt-4 mb-0 text-[0.9rem] text-danger" role="alert">
            {t(error)}
          </p>
        )}
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            className="inline-flex h-11 cursor-pointer items-center justify-center rounded-full border border-line-strong bg-card px-5 font-sans text-[0.95rem] font-bold text-accent-strong"
            onClick={() => dialogRef.current?.close()}
          >
            {t('documents.cancel')}
          </button>
          <button
            type="submit"
            className="inline-flex h-11 cursor-pointer items-center justify-center rounded-full bg-accent hover:bg-accent-deep px-5 font-sans text-[0.95rem] font-bold text-white disabled:cursor-not-allowed disabled:opacity-60"
            disabled={isSaving}
          >
            {t('documents.save')}
          </button>
        </div>
      </form>
    </dialog>
  )
}
