# Manuscript AI

## Summary

The goal of this project is to transcribe scanned historical documents and provide useful information to the reader. The project can be run locally or live at: [https://manuscript-ai.coffee-journal.com/app](https://manuscript-ai.coffee-journal.com) (ML Transcription is very slow in online version)

## Installation and Startup

**Prerequisites**

To run the project, you need:

* git
* docker desktop
* nodejs + npm (For the frontend)
* python 3.12
* GNU Make

**Startup**

To run the project locally, you need to run those commands. Note that make install can take some time because the ML Backend needs to download CPU torch, Kraken and the ML Model.

```
make prepare:local
make install
make start
```

**Ports already in use**

`make prepare:local` creates `webapp/backend/.env` and `webapp/ml-backend/.env`
from their `exemple.env` templates. If a port is already taken on your machine
(for example 5432 by a local PostgreSQL), change it there before `make start`:

| Variable | File | Default | Service |
| --- | --- | --- | --- |
| `API_PORT` | `webapp/backend/.env` | 8000 | Backend API |
| `DB_PORT` | `webapp/backend/.env` | 5432 | PostgreSQL |
| `S3_PORT` | `webapp/backend/.env` | 8333 | SeaweedFS (S3 storage) |
| `ADMINER_PORT` | `webapp/backend/.env` | 8080 | Adminer (database UI) |
| `ML_PORT` | `webapp/ml-backend/.env` | 8001 | ML backend |

Only the port on your machine changes; the containers still talk to each other
on their internal ports. If you change `API_PORT`, start the frontend with
`API_PROXY_TARGET=http://127.0.0.1:<API_PORT>` so its dev server can reach the
backend. If you change `ML_PORT`, update `MODEL_BACKEND_URL` in
`webapp/backend/.env` as well.

## Architecture

Manuscript AI has three services: a React/TypeScript frontend, a FastAPI backend
(users, documents, transcription jobs; PostgreSQL and S3 storage), and a FastAPI
ML backend that runs the OCR and entity-recognition models. The backend is
organised in layers (routes → services → repositories → models), checked in CI.

See [Architecture](./documents/architecture.md) for the component diagram, the
backend layers, a request traced end to end and the transcription job lifecycle.

## Structure

The code is organized as follows:

```
|- data: contains the data we need to train our models, plus test pages to upload in the webapp
|- ml-models: code for ml stuff
|- documents: project's documentation
|- webapp: code for frontend and backend stuff
  |
  |- frontend: code for frontend
  |- backend: code for backend
  |- ml-backend: code for the deployed ml backend
```

## ML Models
An overview of the used ML Models can be seen here: [Leaderboard](./ml-models/reports/leaderboard.md)


## Further reading

- [Architecture](./documents/architecture.md): components, backend layers, request flow and job lifecycle
- [Deployment](./documents/deployment.md): environments (production and dev), Coolify setup and how to release
- [Workflow](./documents/workflow.md): branching strategy, commit conventions and the MVP
- [Presentation (28.10.2026)](./documents/presentation%2028.10.26/Manuscript%20AI%20-%20slides.pdf): slides of the MVP presentation
