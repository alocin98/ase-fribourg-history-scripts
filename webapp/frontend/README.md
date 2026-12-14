# Frontend — Manuscript AI

ASE project UI, in `webapp/frontend`. The app is started from here. There is no `frontend` folder at the repository root.

Stack: React, TypeScript, Vite, and Tailwind CSS v4. Routing uses React Router. All page copy goes through i18next (English by default, French available).

## Pages

- `/` — `src/app/routes/landing.tsx`: landing page
- `/login` — `src/app/routes/auth/login.tsx`: sign in
- `/register` — `src/app/routes/auth/register.tsx`: create an account
- `/app/documents` — `src/app/routes/app/documents.tsx`: my documents and **Shared with me**
- `/app/documents/:documentId/overview` — `src/app/routes/app/document-overview.tsx`: images (IIIF), transcription, export, sharing

Unknown routes redirect to `/`. Without a session, `/app/*` redirects to `/login`. With an open session, `/login` and `/register` redirect to `/app/documents`.

The signed-in shell (`src/components/layouts/DashboardLayout.tsx`) shows the logo, an optional centered header slot (transcription search on the document page), **My documents**, language switcher, and sign out. There is no sidebar and no profile page.

## Recent frontend features

Frontend-only work (no backend changes) on branch `export-and-share-document-frontend`.

### PDF export

- Icon button on the document page (instant tooltip)
- Expected call: `GET /api/documents/{id}/export` to download the PDF
- States: loading, error, disabled when there are no images

### Document sharing

- Owner only: share icon and dialog (username, viewer or editor role)
- Access list: change role or remove access
- **Shared with me** section on `/app/documents`
- UI permissions:
  - **viewer**: read only (no upload, no transcription)
  - **editor**: upload and transcription
  - **owner**: everything, plus sharing and deletion
- Expected routes:
  - `GET /api/documents/shared`
  - `GET` / `POST /api/documents/{id}/shares`
  - `PATCH` / `DELETE /api/documents/{id}/shares/{shareId}`

### Transcription search

- Centered search field in the navigation bar
- Results: document, page, line, with the match highlighted
- Click opens `/app/documents/{id}/overview?page=...&line=...` and highlights the line (text and image)
- Expected route: `GET /api/transcriptions/search?q=...`

### IIIF display

- OpenSeadragon viewer on the document page
- Tiles go through the same origin (`/api`) so the session cookie is sent (avoids 401 locally through the Vite proxy)

## Session

Auth matches the backend: HTTP-only `ase_session` cookie, and CSRF token `ase_csrf` sent in the `X-CSRF-Token` header. The frontend stores neither JWT nor session in `localStorage`. Only the chosen language is kept there, under `ase_lang`.

In development, Vite proxies `/api` to `http://127.0.0.1:8000` (with `changeOrigin` and `xfwd` for proxy headers).

## Architecture & file layout

The frontend follows the [Bulletproof React](https://github.com/alan2207/bulletproof-react) feature-based architecture with unidirectional imports (`shared -> features -> app`), enforced by Oxlint in `.oxlintrc.json`:

```text
src/
  main.tsx
  index.css
  app/
    index.tsx
    provider.tsx
    router.tsx
    routes/
      landing.tsx
      auth/
        login.tsx
        register.tsx
      app/
        documents.tsx
        document-overview.tsx
  assets/
  components/
    layouts/
      DashboardLayout.tsx
      HeaderMenu.tsx
    ui/
      Brand.tsx
      ConfirmDialog.tsx
      DustLayer.tsx
      LanguageSwitcher.tsx
  config/
    env.ts
    paths.ts
  features/
    auth/            # AuthLayout, AuthMotionLayout, LoginForm, RegisterForm, useAuthTransition
    documents/       # Documents API, DocumentsList, DocumentDialog, DocumentActions, DocumentDescription, PageList, ShareDialog, UploadDocumentDialog, useDocuments
    transcriptions/  # Transcription API, PageImage, PageTranscript, TranscriptionLine, TranscriptionEditor, LineCrop/LineSource/LineDialog, ratings, entities, TranscriptionSearch
  lib/
    api-client.ts
    auth-api.ts
    auth-context.ts
    auth-provider.tsx
    i18n/
  testing/
    setup.ts
  types/
    api.ts
```

## Getting started

```bash
npm install
npm run dev
```

The app is served at [http://localhost:5173/](http://localhost:5173/). The backend must answer on port 8000 (`webapp/backend` via Docker Compose), otherwise API calls fail.

```bash
npm run typecheck
npm run build
```

## Docker

The image builds the app and serves it with nginx (port 80).

```bash
docker build -t ase-frontend .
docker run -p 3000:80 ase-frontend
```

The app calls the API on `/api`, on the same domain.
