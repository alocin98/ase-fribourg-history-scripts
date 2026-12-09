# Webapp smoke tests

The API suite covers health, account sessions, document creation and deletion,
ZIP upload, image retrieval, and transcription job completion. The Chromium
suite signs up, signs out and back in, and uploads, browses and transcribes a
manuscript through the UI.

## Run locally

Install Node.js 24 or newer and start Docker with the Compose plugin. From the
repository root, install the test and frontend dependencies once:

```sh
npm ci --prefix testing
npm ci --prefix webapp/frontend
(cd testing && npx playwright install chromium)
```

```sh
make test-api
make test-e2e
make test-smoke
```

Each target starts an isolated API, PostgreSQL and SeaweedFS stack and removes
its containers and data when it exits. Browser tests also start Vite on port
15173. Set `APP_URL=http://127.0.0.1:15174` if that port is occupied. Linux
hosts may need `npx playwright install --with-deps chromium` from `testing/`.

The backend applies real migrations and runs real transcription jobs. A local
HTTP stub supplies a fixed transcription and entity response so smoke tests can
run without model weights or a GPU.

GitHub Actions runs both suites for pull requests targeting `main`. Browser
failure traces and screenshots are saved in `testing/test-results/` locally and
uploaded with the Playwright report in CI.
