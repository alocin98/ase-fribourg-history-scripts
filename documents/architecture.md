# Architecture

Manuscript AI transcribes scanned historical manuscripts. It has three services
that are built and deployed separately: a React frontend, a FastAPI backend, and a
FastAPI ML backend that runs the OCR and entity-recognition models.

## Components

```mermaid
flowchart LR
    browser["Browser<br/>React + TypeScript<br/>(webapp/frontend)"]
    api["Backend API<br/>FastAPI<br/>(webapp/backend)"]
    db[("PostgreSQL<br/>users, documents,<br/>pages, jobs, transcriptions")]
    s3[("SeaweedFS (S3)<br/>uploaded files,<br/>page images")]
    ml["ML backend<br/>FastAPI<br/>(webapp/ml-backend)"]

    browser -- "/api (session cookie + CSRF header)" --> api
    api -- "SQLAlchemy (async)" --> db
    api -- "S3 API" --> s3
    api -- "POST /predict, POST /entities" --> ml
```

| Component | Responsibility | Local port |
| --- | --- | --- |
| Frontend (`webapp/frontend`) | UI: upload, browse pages, read and search transcriptions. Feature-based architecture (Bulletproof React); `src/lib/api-client.ts` and feature `api/` modules are the only code that calls the backend. | Vite dev server; proxies `/api` to the backend |
| Backend (`webapp/backend`) | Users, sessions, documents, pages, sharing, transcription jobs. The only service that talks to the database and storage. | `API_PORT` (8000) |
| PostgreSQL | Persistent data. Schema managed with Alembic (`webapp/backend/alembic`). | `DB_PORT` (5432) |
| SeaweedFS | S3-compatible object storage for uploads and page images. | `S3_PORT` (8333) |
| ML backend (`webapp/ml-backend`) | Stateless inference: Kraken BLLA line segmentation + PP-OCRv6 recognition (`/predict`), GLiNER named entities (`/entities`). | `ML_PORT` (8001) |

The ML backend holds no state and knows nothing about users or documents, so it
can be scaled or replaced (e.g. by another model) on its own. The backend only
knows its URL (`MODEL_BACKEND_URL`). The response of `/predict` is described by
the `PredictResponse` model in `webapp/ml-backend/app/main.py` and appears in the
ML backend's OpenAPI documentation (`/docs`).

## Backend layers

The backend is organised in layers. A module may import from the layers below it,
never from the layers above it:

```text
app.main            application setup, middleware, router
app.api             HTTP: routes, request/response schemas, FastAPI dependencies
app.workers         background transcription jobs
app.services        use cases and business rules
app.repositories    database queries
app.models          SQLAlchemy tables
app.infrastructure  database engine/session, S3 storage client
app.core            settings, security helpers, CSRF middleware
```

CI checks these rules with [import-linter](https://import-linter.readthedocs.io/)
(contract in `webapp/backend/pyproject.toml`, run with `make lint-imports`).
There is one known exception: the transcription worker uses the line and entity
schemas from `app.api.schemas.transcriptions` to validate the ML backend's output.

The same domain name appears in several packages, one file per layer. For
documents, for example:

| File | Contains |
| --- | --- |
| `api/routes/documents.py` | Endpoints: parse the request, check access, call the service, build the response |
| `api/schemas/documents.py` | Pydantic models of the request and response bodies |
| `services/documents.py` | Use cases (create, upload, share, delete) and their transaction |
| `repositories/documents.py` | SQL queries on documents, pages and shares |
| `models/documents.py` | The `documents`, `pages` and `document_shares` tables |

Routes get services through FastAPI dependencies (`api/dependencies/injection.py`);
each service receives its repositories, and the repositories share one database
session per request. Authentication is also a dependency: `get_current_user`
(`api/dependencies/auth.py`) reads the session cookie, and the CSRF middleware
(`core/middleware.py`) checks the `X-CSRF-Token` header on state-changing requests.

## A request end to end: transcribing a page

1. **Frontend.** The user clicks *Transcribe*. `transcribePage` in
   `src/features/transcriptions/api/transcription.ts` sends
   `POST /api/transcriptions/document/{document_id}/pages/{page_id}` with the
   session cookie and CSRF header.
2. **Route.** `create_page_transcription` (`api/routes/transcriptions.py`) gets
   the current user, checks that they are the owner or an editor of the document
   (`DocumentService`), and asks `TranscriptionService.create_page_job` to create
   a job.
3. **Service → repository → database.** The service inserts a
   `transcription_jobs` row with status `queued` through `TranscriptionRepository`
   and commits.
4. **Queue.** The route schedules `transcribe_page(job_id)` as a FastAPI
   background task (`workers/queue.py`) and answers `202 Accepted` with the job ID.
5. **Worker.** After the response is sent, `workers/transcription.py` marks the
   job `in_progress`, downloads the page image from S3, sends it to the ML
   backend's `/predict`, then sends the text to `/entities`. It saves the lines,
   boxes, confidences and entities through the service and marks the job
   `completed` (or `failed`).
6. **Polling.** Meanwhile the frontend reads
   `GET /api/transcriptions/jobs/{job_id}` every 10 seconds. When the job is
   `completed` it loads
   `GET /api/documents/{document_id}/pages/{page_id}/transcription` and shows the
   lines next to the image.

Transcribing the whole document works the same way, with
`POST /api/transcriptions/document/{document_id}` and one job for all pages that
are not yet done.

## Transcription job lifecycle

```mermaid
stateDiagram-v2
    [*] --> queued: job created by the API
    queued --> in_progress: worker starts
    in_progress --> completed: every page transcribed, entities found
    in_progress --> failed: ML error, storage error or invalid response
    in_progress --> failed: API restarted while the job was running
    completed --> [*]
    failed --> [*]
```

- Statuses are the `TranscriptionJobStatus` enum in `app/models/transcriptions.py`.
- In a document job, a page that fails does not stop the other pages; the job
  ends `failed` and running it again only redoes the unfinished pages.
- Jobs run inside the API process. If the API restarts, its running jobs are
  lost; on startup they are marked `failed` (`lifespan` in `app/main.py`) so the
  UI does not show them as running forever.
- `GET /api/transcriptions/jobs/{job_id}` answers `404` both for an unknown job
  and for a job of a document the user cannot access, so a job ID reveals
  nothing. The frontend then stops polling and tells the user to start the
  transcription again.
- After a page reload, the frontend resumes following unfinished jobs with
  `GET /api/transcriptions/document/{document_id}/jobs`.

## Quality checks

Each service has its own GitHub Actions workflow (`.github/workflows/`). The
format, lint and test checks of the backend, ML backend and frontend can be run
locally with `make check` at the repository root.

| Workflow | Checks |
| --- | --- |
| `backend.yml` | Ruff format and lint, import-linter layers, pytest, Alembic migrations against PostgreSQL (`upgrade`, `check`, `downgrade`/`upgrade`), Docker build |
| `frontend.yml` | Prettier, Oxlint (including unidirectional architecture rules), TypeScript, Vitest, Docker build |
| `ml-backend.yml` | Ruff format and lint, pytest with a fake pipeline (no model download), Docker build |
| `ml-benchmark.yml` | Lint and tests of the benchmark code in `ml-models/benchmark` |

OCR quality is measured separately with the benchmark in `ml-models/benchmark`;
results are in [the leaderboard](../ml-models/reports/leaderboard.md).


## Frontend architecture

The frontend follows the [Bulletproof React](https://github.com/alan2207/bulletproof-react)
feature-based architecture with unidirectional dependency flow:

```text
shared (config, types, lib, components)  ──▶  features/*  ──▶  app (provider, router, routes)
```

```text
src/
├── app/          application setup: provider, router, and route pages composing features
├── assets/       static assets
├── components/   shared, domain-agnostic UI (ui/) and shell layouts (layouts/)
├── config/       environment variables (env.ts) and route path helpers (paths.ts)
├── features/     self-contained domain modules: auth, documents, transcriptions
├── lib/          preconfigured core modules: api-client, session auth, i18n
├── testing/      Vitest / React Testing Library setup
└── types/        shared API entity types
```

Each feature folder (`src/features/<name>/`) encapsulates its own `api/`,
`components/`, `hooks/`, `types/`, and `utils/`, and exposes a single public
entry point (`index.ts`). Features never import from one another or from `app/`;
instead, route pages in `src/app/routes/` compose features together (for example,
`src/app/routes/app/document-overview.tsx` composes `documents` and
`transcriptions` inside `DashboardLayout`).

CI enforces these boundaries with Oxlint (`no-restricted-imports` overrides and
`import/no-cycle` in `webapp/frontend/.oxlintrc.json`, run with `npm run lint`).
