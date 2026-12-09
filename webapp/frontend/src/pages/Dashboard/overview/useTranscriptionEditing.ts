import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ApiError } from '../../../api/client'
import {
  updatePageTranscription,
  type PageTranscription,
  type TranscriptionLineUpdate,
} from '../../../api/transcription'

// State of the transcription correction: the page being edited, saving and errors.
export function useTranscriptionEditing(
  documentId: string,
  onSaved: (pageId: string, updated: PageTranscription) => void,
) {
  const { t } = useTranslation()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const start = (pageId: string) => {
    setEditingId(pageId)
    setError(null)
  }

  const cancel = () => {
    setEditingId(null)
    setError(null)
  }

  const save = async (pageId: string, updates: TranscriptionLineUpdate[]) => {
    setIsSaving(true)
    setError(null)
    try {
      const updated = await updatePageTranscription(documentId, pageId, updates)
      setEditingId(null)
      onSaved(pageId, updated)
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 409) {
        setError(t('documents.editTranscription.noLines'))
      } else if (caught instanceof ApiError && caught.status === 403) {
        setError(t('documents.editTranscription.forbidden'))
      } else {
        setError(t('errors.updateTranscriptionFailed'))
      }
    } finally {
      setIsSaving(false)
    }
  }

  return { editingId, setEditingId, isSaving, error, start, cancel, save }
}
