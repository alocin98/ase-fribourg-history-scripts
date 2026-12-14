import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { deletePage } from './documents'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('deletePage', () => {
  const fetchMock = vi.fn<typeof fetch>()

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    fetchMock.mockReset()
    vi.unstubAllGlobals()
  })

  function answerDelete(status: number) {
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.endsWith('/csrf-token')) return jsonResponse({ csrf_token: 'token' })
      if (init?.method === 'DELETE' && url.endsWith('/documents/doc/pages/page')) {
        return status === 204
          ? new Response(null, { status: 204 })
          : jsonResponse({ detail: 'error' }, status)
      }
      return jsonResponse({ detail: 'unexpected ' + url }, 500)
    })
  }

  it('deletes the page with a CSRF token', async () => {
    answerDelete(204)

    await deletePage('doc', 'page')

    const call = fetchMock.mock.calls.find(([, init]) => init?.method === 'DELETE')
    expect(call).toBeDefined()
    expect(new Headers(call?.[1]?.headers).get('X-CSRF-Token')).toBe('token')
  })

  it('treats a page that is already gone as deleted', async () => {
    answerDelete(404)

    await expect(deletePage('doc', 'page')).resolves.toBeUndefined()
  })

  it('reports other errors', async () => {
    answerDelete(403)

    await expect(deletePage('doc', 'page')).rejects.toMatchObject({ status: 403 })
  })
})
