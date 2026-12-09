# Frontend: Manuscript AI

User interface of the ASE project, in `webapp/frontend`. All frontend commands are run from this folder.

Stack: React, TypeScript, Vite and Tailwind CSS v4. Routing uses React Router. All visible text goes through i18next (English by default, French available). Tests use Vitest and Testing Library.

## Getting started

```bash
npm install
npm run dev
```

The app is served at [http://localhost:5173/](http://localhost:5173/). The backend must answer on port 8000 (`webapp/backend` via Docker Compose), otherwise API calls fail.

Before pushing, check the code:

```bash
npm run lint
npm run typecheck
npm test
npm run format:check   # npm run format to fix it
npm run build
```

## Pages

- `/` (`WelcomePage.tsx`): landing page
- `/login` (`auth/LoginPage.tsx`): sign in
- `/register` (`auth/RegisterPage.tsx`): create an account
- `/app/documents` (`Dashboard/DocumentsPage.tsx`): my documents and Shared with me
- `/app/documents/:id/overview` (`Dashboard/DocumentOverviewPage.tsx`): images (IIIF), transcription, export, sharing (its parts are in `Dashboard/overview/`)

Unknown routes redirect to `/`. Without a session, `/app/*` redirects to `/login`. With an open session, `/login` and `/register` redirect to `/app/documents`.

Signed-in pages share the `DocumentsFrame` header: logo, My documents, language switcher and sign out. On a document page, it also shows the transcription search.

## Transcription

- Transcribe one page or all remaining pages of a document, with a live progress bar
- Jobs still running are resumed after a page reload
- Confidence per line, per page and per document
- Correct the text of detected lines, then entities are detected again
- Named entities (person, place, date) highlighted in the text, with a Wikipedia summary on click
- API routes used:
  - `GET` / `PATCH /api/documents/{id}/pages/{pageId}/transcription`
  - `POST /api/transcriptions/document/{id}` and `/api/transcriptions/document/{id}/pages/{pageId}`
  - `GET /api/transcriptions/document/{id}/jobs` and `/api/transcriptions/jobs/{jobId}`
  - `GET /api/transcriptions/entities/summary`

## PDF export

- Icon button on the document page, with an instant tooltip
- States: loading, error, disabled when there are no images
- API route used: `GET /api/documents/{id}/export`

## Document sharing

- Owner only: share icon and dialog (username, viewer or editor role)
- Access list: change role or remove access
- Shared with me section on `/app/documents`
- Permissions in the UI:
  - viewer: read only (no upload, no transcription)
  - editor: upload and transcription
  - owner: everything, plus sharing and deletion
- API routes used:
  - `GET /api/documents/me` (own and shared documents)
  - `GET` / `POST /api/documents/{id}/shares`
  - `PATCH` / `DELETE /api/documents/{id}/shares/{userId}`

## Transcription search

- Search field in the header of a document page, from three characters
- Searches the transcriptions of the open document
- Results: page number and text excerpt, with the match highlighted
- A click opens the matching page (`/app/documents/{id}/overview?page=...`); a `&line=...` parameter also highlights a line in the text and on the image
- API route used: `GET /api/documents/{id}/search?term=...`

## IIIF display

- OpenSeadragon viewer on the document page
- Tiles are requested on the same origin (`/api`), so the session cookie is sent (this avoids 401 errors locally through the Vite proxy)

## Session

Auth matches the backend: HTTP-only `ase_session` cookie, and CSRF token `ase_csrf` sent in the `X-CSRF-Token` header. The frontend stores neither JWT nor session in `localStorage`. It only keeps display preferences there: language (`ase_lang`), document list view (`ase_documents_display`) and entity highlighting (`ase_show_entities`).

In development, Vite proxies `/api` to `http://127.0.0.1:8000` (with `changeOrigin` and `xfwd` for proxy headers). Set `API_PROXY_TARGET` to use another backend URL.

## File layout

```
src/
  main.tsx                 entry point (router, i18n, styles)
  App.tsx                  routes and auth guards
  index.css                Tailwind and global styles
  api/                     typed calls to the backend, one file per domain
    client.ts              fetch wrapper, CSRF token, ApiError
    auth.ts
    documents.ts
    transcription.ts       transcriptions, jobs, entities, search
  auth/
    AuthProvider.tsx       session state shared by the whole app
  components/              generic UI reused across pages
    Brand.tsx
    ConfirmDialog.tsx
    DustLayer.tsx
    HeaderMenu.tsx
    LanguageSwitcher.tsx
  i18n/                    i18next setup and locales (en.json, fr.json)
  pages/
    WelcomePage.tsx
    auth/                  LoginPage, RegisterPage, page transition
    Dashboard/
      DocumentsFrame.tsx   signed-in shell (logo, search, menu)
      DocumentsPage.tsx    list of my documents and shared documents
      DocumentDialog.tsx   create a document
      DocumentActions.tsx  view and delete buttons of a document
      ShareDialog.tsx      share a document with other users
      TranscriptionSearch.tsx
      DocumentOverviewPage.tsx   document page, built from overview/
      overview/            pieces of the document page
        DocumentHeader.tsx         title, rating, description and actions
        DocumentDescription.tsx    two-line description that can expand
        TooltipIconButton.tsx      round icon button with a tooltip
        icons.tsx                  SVG icons of the page
        TranscriptionProgress.tsx  progress bar of a document transcription
        PageList.tsx               left column: image thumbnails
        PageViewer.tsx             middle column: image and page actions
        TranscriptionPanel.tsx     right column: transcript or editor
        EntitySummaryCard.tsx      Wikipedia summary of an entity
        UploadDialog.tsx           add images (ZIP, PDF, JPG, PNG)
        usePageTranscriptions.ts   load transcriptions, follow jobs
        useTranscriptionEditing.ts correction state and saving
        useEntityInfo.ts           entity summaries with a cache
        pageState.ts               pure helpers and document rating
        styles.ts                  shared panel classes
      PageImage.tsx        OpenSeadragon (IIIF) viewer with zoom buttons
      PageImageOverlay.tsx line boxes and confidence bars over the image
      PageTranscript.tsx   transcript rebuilt from the page layout
      TranscriptionLine.tsx, TranscriptionEditor.tsx, LineDialog.tsx,
      LineSource.tsx, LineCrop.tsx, PageRating.tsx, DocumentRating.tsx,
      ConfidenceInfo.tsx, EntitiesToggle.tsx, highlightedText.tsx
      pageLayout.ts, transcriptionLines.ts, entities.ts   pure logic (tested)
  test/
    setup.ts               Vitest and Testing Library setup
```

Tests (`*.test.ts`, `*.test.tsx`) sit next to the file they cover.

## Code organization

These rules keep files short and easy to review:

- Keep files under about 400 lines. When a page grows, move each visual block into its own component and each group of related state into a custom hook.
- A page only wires things together. `DocumentOverviewPage.tsx` holds the selection and dialog state, and passes data and callbacks to the components in `overview/`. Data loading and job tracking live in hooks (`use*.ts`).
- One folder per complex page. Pieces used by a single page go in a subfolder named after it (like `Dashboard/overview/`). Components reused by several pages go in `src/components/`.
- Pure logic in `.ts` files. Calculations without React (layout, ratings, entity offsets) live in plain functions, which are easy to unit test.
- Colors come from the theme. The app colors are named once in `src/index.css` (`--color-ink`, `--color-card`, `--color-line`...). Use these names in classes (`text-ink`, `bg-card`, `border-line`), never a hex value.
- Backend calls only through `src/api/`. Components never call `fetch` directly.
- All visible text goes through i18next. Add each new key to both `en.json` and `fr.json`.
- Comments are written in English.

## Docker

The image builds the app and serves the static files with nginx (port 80).

```bash
docker build -t ase-frontend .
docker run -p 3000:80 ase-frontend
```

In production, the app calls the API on `/api`, on the same domain: the reverse proxy routes these requests to the backend.
