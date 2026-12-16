# Manuscript AI

## Summary

The goal of this project is to transcribe scanned historical documents and provide useful information to the reader. The project can be run locally or live at: [https://manuscript-ai.coffee-journal.com/app](https://manuscript-ai.coffee-journal.com) (ML Transcription is very slow in online version)

## Installation and Startup

**Prerequisites**

To run the project, you need:

* git
* docker desktop
* nodejs 22 or newer + npm (For the frontend)
* GNU Make

Python 3.12 is only needed for the ML experiments and the code-quality tools, not to run the app.

**Startup**

To run the project locally, you need to run those three commands. Note that make install can take some time because the ML Backend needs to download CPU torch, Kraken and the ML Model.

```
make prepare:local
make install
make start
```

The app then runs at http://localhost:5173. Ports 5173, 8000, 8001, 8080, 8333 and 5432 must be free.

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

## Important topics to point out

**Microservice Architecture**
Looking at the [Architecture](./documents/architecture.md), we tried to split the code into services that make sense. We ended up having a frontend with 2 seperated backends: One for the document handling and one for ML Jobs. Both are built with the same architecture in mind but by splitting the concirns to those two services, we could increment much cleaner. The Team was a bit split into ML experts and Software experts so both now have their own space in the repo and can develop independently.

**IIIF Implementation**
When zooming in and moving around a document, the IIIF viewer requests a lot of small image tiles at different zoom levels. We started by using Pillow for the image processing but quickly realised that we were doing a lot of unnecessary work by loading and transforming the image for each request. Looking at our [IIIF Implementation](./webapp/backend/app/api/dependencies/iiif.py), one can see that we switched to pyvips. With the help of random-access loading, we can crop the requested region before resizing and encoding it. This makes serving tiles much more efficient, especially when working with large scans of historic documents.

**Transcription Jobs**
When a user wants to transcribe a document, we never really know how many pages we have to process and how long it will take. To avoid long waiting times and timeouts, we decided to run the transcription in the background by implementing jobs and long-polling instead of long-running HTTP Requests. The user gets a job ID right away when starting a new transcription job. Looking at our [Transcription Worker](./webapp/backend/app/workers/transcription.py), one can see how we process each page through the ML backend. We start with line segmentation and handwriting recognition and then use the resulting text for entity recognition. What we really like about this approach is that we can easily add more processing steps in the future while the user can continue working with the webapp. We also skip pages that have already been processed and make sure that one failing page does not stop the transcription of the remaining document.

**Transcription Model**
Looking at the [Leaderboard](./ml-models/reports/leaderboard.md), one can see that we were putting effort into trying to find a good model that fits our needs for transcribing historic documents. We started with a TrOCR Model but the performance was not what we wanted. It had a character error rate of 67.8% on historic manuscripts. We did a lot of research to find better models and ended up finding two really good ones: Churro 3B and PP-OCRv6 medium. With the help of those models we could push the character error rate down to only 15.8% at a speed of 6.4s per page.


## ML Models

[ML experiments](./ml-models/readme.md) · [Leaderboard](./ml-models/reports/leaderboard.md)


## Further reading

- [Architecture](./documents/architecture.md): components, backend layers, request flow and job lifecycle
- [Deployment](./documents/deployment.md): environments (production and dev), Coolify setup and how to release
- [Workflow](./documents/workflow.md): branching strategy, commit conventions and the MVP
- [Presentation (28.10.2026)](./documents/presentation%2028.10.26/Manuscript%20AI%20-%20slides.pdf): slides of the MVP presentation
- [Final presentation](./documents/final%20presentation/presentation_finale.html): slides of the final presentation (open in a browser), with the [demo video](./documents/final%20presentation/ASE%20Demo%20video.mp4)
