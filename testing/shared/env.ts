import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'

// Base URLs of the running stack. Override them to test against dev or another port.
export const API_URL = process.env.API_URL ?? 'http://localhost:8000/api'
export const APP_URL = process.env.APP_URL ?? 'http://127.0.0.1:15173'

// ZIP with two small PNG pages, accepted by the upload endpoint.
export const SAMPLE_ZIP = fileURLToPath(new URL('../fixtures/sample-document.zip', import.meta.url))

// A fresh account per test so runs never collide and can run in parallel.
export function newUser() {
  const id = randomUUID()
  return {
    name: 'Smoke Tester',
    email: `smoke-${id}@example.com`,
    password: `Smoke-${id}`,
    password_confirmation: `Smoke-${id}`,
  }
}

export const SAMPLE_TRANSCRIPTION = 'Smoke transcription'
