import { API_URL } from './env'

// Fails fast with a clear message when API_URL does not point at our backend
// (stack not started, or another service occupying the port).
export default async function preflight() {
  const url = `${API_URL}/utils/health-check`
  let detail: string
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5_000) })
    if (response.ok && (await response.json()) === true) return
    detail = `got HTTP ${response.status}`
  } catch (error) {
    detail = error instanceof Error ? error.message : String(error)
  }
  const error = new Error(
    `Backend not reachable at ${url} (${detail}).\n` +
      'Run `make test-api` from the repo root ' +
      'or set API_URL to the running backend.',
  )
  throw error
}
