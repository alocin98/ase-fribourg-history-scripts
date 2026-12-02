from typing import Literal
from uuid import UUID

from pydantic import BaseModel

from app.models.transcriptions import TranscriptionJobStatus


class TranscriptionResponse(BaseModel):
    job_id: UUID
    status: TranscriptionJobStatus


class ActiveTranscriptionJob(BaseModel):
    job_id: UUID
    status: TranscriptionJobStatus
    # None for a job that transcribes the whole document.
    page_id: UUID | None


class TranscriptionWord(BaseModel):
    text: str
    # Mean probability of the word's characters, between 0 and 1.
    confidence: float


class TranscriptionLine(BaseModel):
    index: int
    text: str
    # [left, top, right, bottom] in pixels of the image as seen by the model.
    bbox: tuple[int, int, int, int] | None = None
    # Mean probability of the line's characters, between 0 and 1.
    confidence: float | None = None
    words: list[TranscriptionWord] = []


class RecognizedEntity(BaseModel):
    text: str
    label: Literal["person", "date", "location"]
    # Positions in the full text of the transcription.
    start: int
    end: int
    score: float | None


class PageTranscriptionRead(BaseModel):
    page_id: UUID
    text: str | None
    # None for old transcriptions (text only), which must be redone.
    lines: list[TranscriptionLine] | None
    # Size of the image as seen by the model, None for old transcriptions.
    image_width: int | None
    image_height: int | None
    # None until entities have been searched for (or if that failed).
    entities: list[RecognizedEntity] | None


class EntitySummaryResponse(BaseModel):
    query: str
    found: bool
    title: str | None = None
    summary: str | None = None
    url: str | None = None
    thumbnail_url: str | None = None
    source: Literal["Wikipedia"] = "Wikipedia"
