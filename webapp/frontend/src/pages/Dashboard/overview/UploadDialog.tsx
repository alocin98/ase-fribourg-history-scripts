import { useRef, useState, type DragEvent, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { ApiError } from '../../../api/client'
import { listPages, uploadDocument, type DocumentPage } from '../../../api/documents'

const ACCEPTED_EXTENSIONS = ['zip', 'pdf', 'jpg', 'jpeg', 'png']

// Modal to add images (ZIP, PDF, JPG or PNG) to a document, by drag and drop or file picker.
// The parent mounts it on open and unmounts it in `onClose`.
export default function UploadDialog({
  documentId,
  onClose,
  onUploaded,
}: {
  documentId: string
  onClose: () => void
  onUploaded: (pages: DocumentPage[]) => void
}) {
  const { t } = useTranslation()
  const fileInput = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [isOver, setIsOver] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const takeFile = (next: File | null) => {
    setFile(next)
    setError(null)
  }

  const onDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault()
    setIsOver(false)
    takeFile(event.dataTransfer.files?.[0] ?? null)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const extension = file?.name.toLowerCase().split('.').pop()
    if (!file || !ACCEPTED_EXTENSIONS.includes(extension ?? '')) {
      setError(t('errors.uploadFileOnly'))
      return
    }
    setIsSaving(true)
    setError(null)
    try {
      await uploadDocument(documentId, file)
      onUploaded(await listPages(documentId))
      onClose()
    } catch (caught) {
      const invalid = caught instanceof ApiError && (caught.status === 400 || caught.status === 413)
      setError(t(invalid ? 'errors.invalidUpload' : 'errors.server'))
      setIsSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-ink/35 p-4" onMouseDown={onClose}>
      <form
        className="w-[min(440px,100%)] rounded-2xl bg-card p-5 shadow-[0_24px_50px_rgba(42,29,16,0.16)] sm:p-6"
        onMouseDown={(event) => event.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <h2 className="m-0 font-serif text-[1.15rem] font-semibold text-ink">
          {t('documents.upload')}
        </h2>
        <p className="mt-1 mb-0 font-sans text-[0.9rem] leading-6 text-ink-subtle">
          {t('documents.dropHint')}
        </p>
        <input
          ref={fileInput}
          className="sr-only"
          type="file"
          accept=".zip,.pdf,.jpg,.jpeg,.png,application/zip,application/pdf,image/jpeg,image/png"
          onChange={(event) => takeFile(event.target.files?.[0] ?? null)}
        />
        <button
          type="button"
          className={`mt-5 flex min-h-40 w-full cursor-pointer items-center justify-center rounded-2xl border border-dashed px-4 text-center font-sans text-[0.95rem] break-all ${isOver ? 'border-accent bg-surface-drop text-accent-dark' : 'border-line-muted bg-surface-soft text-ink-subtle'}`}
          onClick={() => fileInput.current?.click()}
          onDragOver={(event) => {
            event.preventDefault()
            setIsOver(true)
          }}
          onDragLeave={() => setIsOver(false)}
          onDrop={onDrop}
        >
          {file ? file.name : t('documents.drop')}
        </button>
        {error && (
          <p className="mt-3 mb-0 text-[0.9rem] text-danger" role="alert">
            {error}
          </p>
        )}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            className="inline-flex h-11 cursor-pointer items-center justify-center rounded-full border border-line-strong bg-card px-4 font-sans text-[0.9rem] font-bold text-accent-strong"
            onClick={onClose}
            disabled={isSaving}
          >
            {t('documents.cancel')}
          </button>
          <button
            type="submit"
            className="inline-flex h-11 cursor-pointer items-center justify-center rounded-full bg-accent px-4 font-sans text-[0.9rem] font-bold text-white hover:bg-accent-deep disabled:cursor-not-allowed disabled:opacity-60"
            disabled={isSaving}
          >
            {isSaving ? t('documents.uploading') : t('documents.upload')}
          </button>
        </div>
      </form>
    </div>
  )
}
