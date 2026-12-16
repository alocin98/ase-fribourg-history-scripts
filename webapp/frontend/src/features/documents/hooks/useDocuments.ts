import { useEffect, useState } from 'react'

import { useAuth } from '@/lib/auth-context'
import { DOCUMENTS_CHANGED_EVENT, listDocumentCollections } from '../api/documents'
import type { StoredDocument } from '../types'

export type DocumentsLists = {
  owned: StoredDocument[] | null
  shared: StoredDocument[] | null
}

export function useDocuments(): DocumentsLists {
  const { user } = useAuth()
  const [owned, setOwned] = useState<StoredDocument[] | null>(null)
  const [shared, setShared] = useState<StoredDocument[] | null>(null)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    const refresh = () => setRevision((value) => value + 1)
    window.addEventListener(DOCUMENTS_CHANGED_EVENT, refresh)
    return () => window.removeEventListener(DOCUMENTS_CHANGED_EVENT, refresh)
  }, [])

  useEffect(() => {
    if (!user) return
    let cancelled = false
    listDocumentCollections()
      .then(({ owned: ownedItems, shared: sharedItems }) => {
        if (cancelled) return
        setOwned(ownedItems)
        setShared(sharedItems)
      })
      .catch(() => {
        if (cancelled) return
        setOwned([])
        setShared([])
      })
    return () => {
      cancelled = true
    }
  }, [user, revision])

  return { owned, shared }
}
