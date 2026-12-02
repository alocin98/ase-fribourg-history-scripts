import { readFile } from 'node:fs/promises'
import { afterEach, describe, expect, it } from 'vitest'

import { SAMPLE_TRANSCRIPTION, SAMPLE_ZIP, newUser } from '../shared/env'
import { ApiClient } from './client'

// Smoke tests for the main user flow against a running backend:
// health → register → login → create document → upload ZIP → browse pages → clean up.

let account: ReturnType<typeof newUser> | undefined

async function signUpAndLogIn(api: ApiClient) {
  const user = newUser()
  const created = await api.json('/users/', 'POST', user)
  expect(created.status).toBe(201)
  account = user
  const login = await api.json('/login', 'POST', {
    email: user.email,
    password: user.password,
  })
  expect(login.status).toBe(200)
  return user
}

afterEach(async () => {
  if (!account) return
  const { email, password } = account
  account = undefined
  const cleanup = new ApiClient()
  expect((await cleanup.json('/login', 'POST', { email, password })).status).toBe(200)
  expect((await cleanup.request('/users/me', { method: 'DELETE' })).status).toBe(204)
})

describe('API smoke', () => {
  it('reports a healthy API and database', async () => {
    const client = new ApiClient()
    const response = await client.request('/utils/health-check')

    expect(response.status).toBe(200)
    expect(await response.json()).toBe(true)
  })

  it('registers, logs in, reads the current user and logs out', async () => {
    const client = new ApiClient()
    const user = await signUpAndLogIn(client)

    const me = await client.request('/users/me')
    expect(me.status).toBe(200)
    expect(await me.json()).toMatchObject({
      email: user.email,
      name: user.name,
    })

    const logout = await client.request('/logout', { method: 'POST' })
    expect(logout.status).toBe(204)
    expect((await client.request('/users/me')).status).toBe(401)
  })

  it('creates a document, uploads, serves and transcribes manuscript pages', async () => {
    const client = new ApiClient()
    await signUpAndLogIn(client)

    const created = await client.json('/documents/', 'POST', {
      name: 'Smoke document',
      description: 'Created by the API smoke test',
    })
    expect(created.status).toBe(201)
    const { id } = (await created.json()) as { id: string }

    const body = new FormData()
    body.append('file', new Blob([await readFile(SAMPLE_ZIP)]), 'sample-document.zip')
    const upload = await client.request(`/documents/${id}`, {
      method: 'POST',
      body,
    })
    expect(upload.status).toBe(201)

    const documents = await client.request('/documents/me')
    expect(documents.status).toBe(200)
    expect((await documents.json()).user_documents).toContainEqual(
      expect.objectContaining({ id, name: 'Smoke document' }),
    )

    const pageList = await client.request(`/documents/${id}/pages`)
    expect(pageList.status).toBe(200)
    const pages = (await pageList.json()) as {
      id: string
      page_number: number
      mime_type: string
    }[]
    expect(pages.map((page) => page.page_number)).toEqual([1, 2])
    expect(pages[0].mime_type).toBe('image/png')

    const image = await client.request(`/documents/${id}/pages/${pages[0].id}`)
    expect(image.status).toBe(200)
    expect(image.headers.get('content-type')).toBe('image/png')

    const pagePath = `/documents/${id}/pages/${pages[0].id}`
    const job = await client.request(`/transcriptions/document/${id}/pages/${pages[0].id}`, {
      method: 'POST',
    })
    expect(job.status).toBe(202)
    const { job_id } = await job.json()
    await expect
      .poll(
        async () => {
          const status = await client.request(`/transcriptions/jobs/${job_id}`)
          expect(status.status).toBe(200)
          return (await status.json()).status
        },
        { timeout: 10_000 },
      )
      .toBe('completed')

    const transcript = await client.request(`${pagePath}/transcription`)
    expect(transcript.status).toBe(200)
    expect(await transcript.json()).toMatchObject({
      text: SAMPLE_TRANSCRIPTION,
      entities: [],
    })

    const removed = await client.request(`/documents/${id}`, {
      method: 'DELETE',
    })
    expect(removed.status).toBe(204)
    expect(await (await client.request('/documents/me')).json()).toEqual({
      user_documents: [],
      shared_document: [],
    })
  })
})
