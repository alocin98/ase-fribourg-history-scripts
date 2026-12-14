// Centralized application route definitions.
export const paths = {
  home: {
    path: '/',
    getHref: () => '/',
  },
  auth: {
    login: {
      path: '/login',
      getHref: () => '/login',
    },
    register: {
      path: '/register',
      getHref: () => '/register',
    },
  },
  app: {
    root: {
      path: '/app',
      getHref: () => '/app',
    },
    documents: {
      path: '/app/documents',
      getHref: () => '/app/documents',
    },
    documentOverview: {
      path: '/app/documents/:documentId/overview',
      getHref: (documentId: string, params?: { page?: string; line?: number }) => {
        const base = `/app/documents/${encodeURIComponent(documentId)}/overview`
        if (!params?.page && params?.line === undefined) return base
        const search = new URLSearchParams()
        if (params.page) search.set('page', params.page)
        if (params.line !== undefined) search.set('line', String(params.line))
        return `${base}?${search.toString()}`
      },
    },
  },
} as const
