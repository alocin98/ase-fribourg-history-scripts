import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { getEntitySummary } from '../api/transcription'
import type { EntitySummary, RecognizedEntity } from '../types'

export type EntityInfoState = {
  pageId: string
  entity: RecognizedEntity
  loading: boolean
  failed: boolean
  result: EntitySummary | null
}

export function useEntitySummary() {
  const { i18n } = useTranslation()
  const [entityInfo, setEntityInfo] = useState<EntityInfoState | null>(null)
  const cacheRef = useRef(new Map<string, EntitySummary>())
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    const cache = cacheRef.current
    return () => {
      abortRef.current?.abort()
      cache.clear()
    }
  }, [])

  const inspect = (entity: RecognizedEntity, pageId: string | null) => {
    if (entity.label === 'date' || !pageId) return
    const language = i18n.resolvedLanguage?.startsWith('fr') ? 'fr' : 'en'
    const cacheKey = `${language}:${entity.label}:${entity.text.trim().toLocaleLowerCase()}`
    const cached = cacheRef.current.get(cacheKey)
    abortRef.current?.abort()
    if (cached) {
      setEntityInfo({ pageId, entity, loading: false, failed: false, result: cached })
      return
    }

    const controller = new AbortController()
    abortRef.current = controller
    setEntityInfo({ pageId, entity, loading: true, failed: false, result: null })
    void getEntitySummary(entity, language, controller.signal)
      .then((result) => {
        if (result.found) cacheRef.current.set(cacheKey, result)
        setEntityInfo({ pageId, entity, loading: false, failed: false, result })
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setEntityInfo({ pageId, entity, loading: false, failed: true, result: null })
        }
      })
  }

  const clear = (pageId?: string) => {
    if (pageId === undefined) {
      setEntityInfo(null)
    } else {
      setEntityInfo((current) => (current?.pageId === pageId ? null : current))
    }
  }

  return { entityInfo, inspect, clear }
}
