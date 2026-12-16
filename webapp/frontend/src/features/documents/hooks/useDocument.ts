import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'

import { paths } from '@/config/paths'
import {
  deleteDocument,
  deletePage,
  exportDocumentPdf,
  getDocument,
  listPages,
} from '../api/documents'
import type { DocumentPage, StoredDocument } from '../types'
import { canEditDocument, isDocumentOwner } from '../utils/permissions'

type UseDocumentOptions = {
  documentId: string
  onPageDeleted?: (pageId: string) => void
}

export function useDocument({ documentId, onPageDeleted }: UseDocumentOptions) {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  // undefined while loading, null if the document was not found.
  const [document, setDocument] = useState<StoredDocument | null | undefined>(undefined)
  const [pages, setPages] = useState<DocumentPage[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // Line highlighted from search results in both the image and the transcript.
  const [focus, setFocus] = useState<{ pageId: string; index: number } | null>(null)
  const [deleteError, setDeleteError] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [exportError, setExportError] = useState(false)
  const [pageToDelete, setPageToDelete] = useState<string | null>(null)
  const [isDeletingPage, setIsDeletingPage] = useState(false)
  const [deletePageError, setDeletePageError] = useState(false)

  useEffect(() => {
    let cancelled = false
    getDocument(documentId)
      .then(async (found) => {
        if (cancelled) return
        setDocument(found)
        const items = await listPages(found.id)
        if (cancelled) return
        setPages(items)
        const pageFromUrl = new URLSearchParams(window.location.search).get('page')
        const initial =
          pageFromUrl && items.some((page) => page.id === pageFromUrl)
            ? pageFromUrl
            : (items[0]?.id ?? null)
        setSelectedId(initial)
      })
      .catch(() => {
        if (!cancelled) setDocument((current) => (current === undefined ? null : current))
      })
    return () => {
      cancelled = true
    }
  }, [documentId])

  // Open the page and line requested by search (?page=&line=).
  useEffect(() => {
    const pageId = searchParams.get('page')
    const lineRaw = searchParams.get('line')
    if (!pageId || pages.length === 0) return
    if (!pages.some((page) => page.id === pageId)) return
    setSelectedId(pageId)
    if (lineRaw === null || lineRaw === '') return
    const index = Number(lineRaw)
    if (Number.isFinite(index)) setFocus({ pageId, index })
  }, [searchParams, pages])

  const removeDocument = () => {
    setDeleteError(false)
    void deleteDocument(documentId)
      .then(() => navigate(paths.app.documents.getHref()))
      .catch(() => setDeleteError(true))
  }

  const exportPdf = async () => {
    if (!document || isExporting || pages.length === 0) return
    setIsExporting(true)
    setExportError(false)
    try {
      await exportDocumentPdf(documentId, document.name)
    } catch {
      setExportError(true)
    } finally {
      setIsExporting(false)
    }
  }

  const handlePagesUploaded = (items: DocumentPage[]) => {
    setPages(items)
    setSelectedId(items[0]?.id ?? null)
  }

  const requestDeletePage = (pageId: string) => {
    setDeletePageError(false)
    setPageToDelete(pageId)
  }

  const cancelDeletePage = () => {
    if (!isDeletingPage) setPageToDelete(null)
  }

  // Supprime l'image confirmée, puis sélectionne celle qui prend sa place dans la liste.
  const confirmDeletePage = async () => {
    if (!pageToDelete || isDeletingPage) return
    const pageId = pageToDelete
    const position = pages.findIndex((page) => page.id === pageId)
    setIsDeletingPage(true)
    setDeletePageError(false)
    try {
      await deletePage(documentId, pageId)
    } catch {
      setDeletePageError(true)
      setIsDeletingPage(false)
      setPageToDelete(null)
      return
    }

    setFocus(null)
    onPageDeleted?.(pageId)

    const items = await listPages(documentId).catch(() =>
      pages.filter((page) => page.id !== pageId),
    )
    setPages(items)
    setSelectedId((current) => {
      if (current !== pageId && items.some((page) => page.id === current)) return current
      return items[Math.min(Math.max(position, 0), items.length - 1)]?.id ?? null
    })
    setIsDeletingPage(false)
    setPageToDelete(null)
  }

  const selectPage = (pageId: string) => {
    setSelectedId(pageId)
    setFocus(null)
  }

  return {
    document,
    pages,
    selectedId,
    selectedPageNumber: pages.find((page) => page.id === selectedId)?.page_number,
    focused: focus !== null && focus.pageId === selectedId ? focus : null,
    owner: isDocumentOwner(document),
    canEdit: canEditDocument(document),
    deleteError,
    isExporting,
    exportError,
    pageToDelete,
    pageToDeleteNumber: pages.find((page) => page.id === pageToDelete)?.page_number,
    isDeletingPage,
    deletePageError,
    selectPage,
    removeDocument,
    exportPdf,
    handlePagesUploaded,
    requestDeletePage,
    cancelDeletePage,
    confirmDeletePage,
  }
}
