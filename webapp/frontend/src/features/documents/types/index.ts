export type ShareRole = 'viewer' | 'editor'
export type DocumentAccess = 'owner' | ShareRole

export type StoredDocument = {
  id: string
  name: string
  description: string
  /** Current user's role on this document. Defaults to owner for /documents/me. */
  access?: DocumentAccess
  /** Owner's name, useful for shared documents. */
  owner_name?: string
}

export type DocumentPage = {
  id: string
  page_number: number
  image_url: string
}

export type DocumentShare = {
  document_id: string
  user_id: string
  name: string
  role: ShareRole
  created_at: string
}
