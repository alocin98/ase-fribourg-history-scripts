import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  getEntitySummary,
  type EntitySummary,
  type RecognizedEntity,
} from '../../../api/transcription'

export type EntityInfoState = {
  pageId: string
  entity: RecognizedEntity
  loading: boolean
  failed: boolean
  result: EntitySummary | null
}

// Loads the Wikipedia summary of a clicked entity, with a cache per language.
export function useEntityInfo() {
  const { i18n } = useTranslation()
  const [entityInfo, setEntityInfo] = useState<EntityInfoState | null>(null)
  const cache = useRef(new Map<string, EntitySummary>())
  const abort = useRef<AbortController | null>(null)

  useEffect(() => {
    const pending = abort
    return () => pending.current?.abort()
  }, [])

  const inspect = (pageId: string, entity: RecognizedEntity) => {
    if (entity.label === 'date') return
    const language = i18n.resolvedLanguage?.startsWith('fr') ? 'fr' : 'en'
    const cacheKey = `${language}:${entity.label}:${entity.text.trim().toLocaleLowerCase()}`
    const cached = cache.current.get(cacheKey)
    abort.current?.abort()
    if (cached) {
      setEntityInfo({ pageId, entity, loading: false, failed: false, result: cached })
      return
    }

    const controller = new AbortController()
    abort.current = controller
    setEntityInfo({ pageId, entity, loading: true, failed: false, result: null })
    void getEntitySummary(entity, language, controller.signal)
      .then((result) => {
        if (result.found) cache.current.set(cacheKey, result)
        setEntityInfo({ pageId, entity, loading: false, failed: false, result })
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setEntityInfo({ pageId, entity, loading: false, failed: true, result: null })
        }
      })
  }

  return { entityInfo, setEntityInfo, inspect }
}
