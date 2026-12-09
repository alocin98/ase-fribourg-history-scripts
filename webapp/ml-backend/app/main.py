"""Inference API for handwriting OCR and named-entity recognition."""

import io
import os
import secrets
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError
from pydantic import BaseModel, Field

from .pipeline import EntityRecognizer, Pipeline

pipeline: Pipeline | None = None
entity_recognizer: EntityRecognizer | None = None

# Largest accepted upload, in bytes (50 MB by default).
DEFAULT_MAX_UPLOAD_SIZE = 50 * 1024 * 1024


def max_upload_size() -> int:
    return int(os.environ.get("MAX_UPLOAD_SIZE") or DEFAULT_MAX_UPLOAD_SIZE)


def require_token(authorization: str | None = Header(default=None)) -> None:
    """Require `Authorization: Bearer <ML_API_TOKEN>` when ML_API_TOKEN is set.

    The service has no users: the token is shared with the web backend only.
    An empty ML_API_TOKEN keeps the API open, for local development.
    """
    token = os.environ.get("ML_API_TOKEN", "")
    if not token:
        return
    if authorization is None or not secrets.compare_digest(
        authorization.encode(), f"Bearer {token}".encode()
    ):
        raise HTTPException(status_code=401, detail="Invalid or missing API token")


class EntityRequest(BaseModel):
    text: str = Field(min_length=1, max_length=100_000)
    threshold: float = Field(default=0.5, ge=0, le=1)


class Word(BaseModel):
    text: str
    # Mean probability of the word's characters, between 0 and 1.
    confidence: float


class Line(BaseModel):
    # 1-based position in reading order.
    index: int
    text: str
    # [left, top, right, bottom] in pixels of the uploaded image.
    bbox: tuple[int, int, int, int]
    # Mean probability of the line's characters (spaces included), between 0 and 1.
    confidence: float | None
    words: list[Word]


class PredictResponse(BaseModel):
    """Transcription of one page: the contract between the backend and this service."""

    # All lines joined with spaces, so entity recognition sees the full context.
    text: str
    lines: list[Line]
    # Number of line fragments found by segmentation, including empty ones.
    n_fragments: int
    # (width, height) of the image the line boxes refer to.
    image_size: tuple[int, int]
    # Names of the segmentation and recognition models used.
    models: dict[str, str]


class ErrorResponse(BaseModel):
    detail: str


class Entity(BaseModel):
    text: str
    label: Literal["person", "date", "location"]
    start: int
    end: int
    score: float | None


class EntityResponse(BaseModel):
    entities: list[Entity]


@asynccontextmanager
async def lifespan(app: FastAPI):
    global pipeline
    pipeline = Pipeline()
    yield


app = FastAPI(title="Handwriting OCR (Kraken BLLA + PP-OCRv6)", lifespan=lifespan)


@app.post(
    "/predict",
    response_model=PredictResponse,
    dependencies=[Depends(require_token)],
    responses={
        400: {"model": ErrorResponse, "description": "The file is not an image."},
        401: {"model": ErrorResponse, "description": "Invalid or missing API token."},
        413: {"model": ErrorResponse, "description": "The image is too large."},
        422: {
            "model": ErrorResponse,
            "description": "No text line was found on the page (or invalid request).",
        },
    },
)
def predict(
    file: UploadFile = File(..., description="Handwritten page (JPG/PNG)"),
):
    """Segment the page into lines and transcribe each line."""
    limit = max_upload_size()
    content = file.file.read(limit + 1)
    if len(content) > limit:
        raise HTTPException(status_code=413, detail="The uploaded file is too large.")
    try:
        image = ImageOps.exif_transpose(Image.open(io.BytesIO(content))).convert(
            "RGB"
        )
    except Image.DecompressionBombError:
        raise HTTPException(
            status_code=413, detail="The image has too many pixels."
        ) from None
    except (UnidentifiedImageError, OSError):
        raise HTTPException(
            status_code=400, detail="The uploaded file is not a readable image."
        ) from None

    result = pipeline(image)
    if not result["lines"]:
        raise HTTPException(status_code=422, detail="BLLA found no text line.")
    return result


@app.post(
    "/entities", response_model=EntityResponse, dependencies=[Depends(require_token)]
)
def entities(request: EntityRequest):
    """Find people, dates, and locations in already-transcribed text."""
    global entity_recognizer
    if entity_recognizer is None:
        entity_recognizer = EntityRecognizer()
    return {"entities": entity_recognizer(request.text, request.threshold)}
