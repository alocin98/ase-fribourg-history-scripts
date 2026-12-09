import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  getActiveJobs,
  getPageTranscription,
  TranscriptionJobNotFoundError,
  waitForDocumentTranscription,
  updatePageTranscription,
  waitForPageTranscription,
} from './transcription'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const line = { index: 1, text: 'John visited London.', bbox: null, confidence: 0.9, words: [] }
const london = { text: 'London', label: 'location', start: 13, end: 19, score: 0.93 }

describe('getPageTranscription', () => {
  const fetchMock = vi.fn<typeof fetch>()

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    fetchMock.mockReset()
    vi.unstubAllGlobals()
  })

  it('reads the entities stored with the transcription', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ text: line.text, lines: [line], entities: [london] }),
    )

    const transcription = await getPageTranscription('doc', 'page')

    expect(transcription).toMatchObject({ complete: true, entities: [london] })
  })

  it('keeps entities null while they have not been recognized yet', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ text: line.text, lines: [line], entities: null }))

    const transcription = await getPageTranscription('doc', 'page')

    expect(transcription).toMatchObject({ complete: true, entities: null })
  })
})

describe('resuming a transcription after a reload', () => {
  const fetchMock = vi.fn<typeof fetch>()

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    fetchMock.mockReset()
    vi.unstubAllGlobals()
  })

  it('lists the jobs still running for the document', async () => {
    const jobs = [
      { job_id: 'job-1', status: 'in_progress', page_id: 'page' },
      { job_id: 'job-2', status: 'queued', page_id: null },
    ]
    fetchMock.mockResolvedValue(jsonResponse(jobs))

    expect(await getActiveJobs('doc')).toEqual(jobs)
    expect(String(fetchMock.mock.calls[0][0])).toContain('/transcriptions/document/doc/jobs')
  })

  it('treats a document it cannot read as having no running jobs', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ detail: 'Document not found' }, 404))

    expect(await getActiveJobs('doc')).toEqual([])
  })

  it('follows an existing job until the page transcription is saved', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input)
      if (url.endsWith('/csrf-token')) return jsonResponse({ csrf_token: 'token' })
      if (url.endsWith('/transcriptions/jobs/job-1')) {
        return jsonResponse({ job_id: 'job-1', status: 'completed' })
      }
      if (url.endsWith('/documents/doc/pages/page/transcription')) {
        return jsonResponse({ text: line.text, lines: [line], entities: [london] })
      }
      return jsonResponse({ detail: 'unexpected ' + url }, 500)
    })

    const transcription = await waitForPageTranscription('doc', 'page', 'job-1')

    expect(transcription).toMatchObject({ text: line.text, complete: true })
    // Follow the existing job without launching a new one.
    const posts = fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')
    expect(posts).toEqual([])
  })

  function jobNotFound() {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input)
      if (url.endsWith('/csrf-token')) return jsonResponse({ csrf_token: 'token' })
      return jsonResponse({ detail: 'Transcription job not found' }, 404)
    })
  }

  it('stops following a page job that no longer exists', async () => {
    jobNotFound()

    await expect(waitForPageTranscription('doc', 'page', 'job-1')).rejects.toBeInstanceOf(
      TranscriptionJobNotFoundError,
    )
    const jobReads = fetchMock.mock.calls.filter(([url]) => String(url).includes('/jobs/job-1'))
    expect(jobReads).toHaveLength(1)
  })

  it('stops following a document job that no longer exists', async () => {
    jobNotFound()

    await expect(waitForDocumentTranscription('job-1', 3)).rejects.toBeInstanceOf(
      TranscriptionJobNotFoundError,
    )
  })
})

describe('updatePageTranscription', () => {
  const fetchMock = vi.fn<typeof fetch>()

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    fetchMock.mockReset()
    vi.unstubAllGlobals()
  })

  it('sends only the changed lines and reads the rebuilt transcription', async () => {
    const corrected = {
      ...line,
      text: 'John visited Paris.',
      confidence: null,
      confidence_source: 'user_change',
    }
    fetchMock.mockImplementation(async (input) => {
      const url = String(input)
      if (url.endsWith('/csrf-token')) return jsonResponse({ csrf_token: 'token' })
      if (url.endsWith('/documents/doc/pages/page/transcription')) {
        return jsonResponse({ text: corrected.text, lines: [corrected], entities: null })
      }
      return jsonResponse({ detail: 'unexpected ' + url }, 500)
    })

    const transcription = await updatePageTranscription('doc', 'page', [
      { index: 1, text: 'John visited Paris.' },
    ])

    const patch = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH')
    expect(patch).toBeDefined()
    expect(JSON.parse(String(patch?.[1]?.body))).toEqual({
      lines: [{ index: 1, text: 'John visited Paris.' }],
    })
    expect(transcription).toMatchObject({
      text: 'John visited Paris.',
      complete: true,
      // Les entités sont recherchées à nouveau après une correction.
      entities: null,
    })
    expect(transcription.lines[0].confidence_source).toBe('user_change')
  })

  it('reports a page without detected lines', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input)
      if (url.endsWith('/csrf-token')) return jsonResponse({ csrf_token: 'token' })
      return jsonResponse({ detail: 'This page has no detected lines to update' }, 409)
    })

    await expect(
      updatePageTranscription('doc', 'page', [{ index: 1, text: 'x' }]),
    ).rejects.toMatchObject({ status: 409 })
  })
})
