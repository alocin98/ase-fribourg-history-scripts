import { useRef, useState, type DragEvent, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { ApiError } from '@/lib/api-client'
import { listPages, uploadDocument } from '../api/documents'
import type { DocumentPage } from '../types'

type Props = {
  documentId: string
  onUploaded: (pages: DocumentPage[]) => void
  onClose: () => void
}

export default function UploadDocumentDialog({ documentId, onUploaded, onClose }: Props) {
  const { t } = useTranslation()
  const fileInput = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [isOver, setIsOver] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const takeFile = (next: File | null) => {
    setFile(next)
    setFormError(null)
  }

  const onDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault()
    setIsOver(false)
    takeFile(event.dataTransfer.files?.[0] ?? null)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const extension = file?.name.toLowerCase().split('.').pop()
    if (!file || !['zip', 'pdf', 'jpg', 'jpeg', 'png'].includes(extension ?? '')) {
      setFormError(t('errors.uploadFileOnly'))
      return
    }
    setIsSaving(true)
    setFormError(null)
    try {
      await uploadDocument(documentId, file)
      const items = await listPages(documentId)
      onUploaded(items)
      onClose()
    } catch (error) {
      const invalid = error instanceof ApiError && (error.status === 400 || error.status === 413)
      setFormError(t(invalid ? 'errors.invalidUpload' : 'errors.server'))
      setIsSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-40 grid place-items-center bg-[rgba(42,29,16,0.35)] p-4"
      onMouseDown={onClose}
    >
      <form
        className="w-[min(440px,100%)] rounded-2xl bg-[#fffdf8] p-5 shadow-[0_24px_50px_rgba(42,29,16,0.16)] sm:p-6"
        onMouseDown={(event) => event.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <h2 className="m-0 font-serif text-[1.15rem] font-semibold text-[#2a1d10]">
          {t('documents.upload')}
        </h2>
        <p className="mt-1 mb-0 font-sans text-[0.9rem] leading-6 text-[#6b5a45]">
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
          className={`mt-5 flex min-h-40 w-full cursor-pointer items-center justify-center rounded-2xl border border-dashed px-4 text-center font-sans text-[0.95rem] break-all ${isOver ? 'border-[#8a5a2b] bg-[#f8f0e0] text-[#5e3b18]' : 'border-[#dccdb3] bg-[#fcf8f0] text-[#6b5a45]'}`}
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
        {formError && (
          <p className="mt-3 mb-0 text-[0.9rem] text-[#dc2626]" role="alert">
            {formError}
          </p>
        )}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            className="inline-flex h-11 cursor-pointer items-center justify-center rounded-full border border-[#dfcfb2] bg-[#fffdf8] px-4 font-sans text-[0.9rem] font-bold text-[#7a4d22]"
            onClick={onClose}
            disabled={isSaving}
          >
            {t('documents.cancel')}
          </button>
          <button
            type="submit"
            className="inline-flex h-11 cursor-pointer items-center justify-center rounded-full bg-[#8a5a2b] px-4 font-sans text-[0.9rem] font-bold text-white hover:bg-[#6e4520] disabled:cursor-not-allowed disabled:opacity-60"
            disabled={isSaving}
          >
            {isSaving ? t('documents.uploading') : t('documents.upload')}
          </button>
        </div>
      </form>
    </div>
  )
}
