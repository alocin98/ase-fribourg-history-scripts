import type { StoredDocument } from '../types'

export function isDocumentOwner(document: StoredDocument | null | undefined): boolean {
  return (document?.access ?? 'owner') === 'owner'
}

export function canEditDocument(document: StoredDocument | null | undefined): boolean {
  const access = document?.access ?? 'owner'
  return access === 'owner' || access === 'editor'
}
