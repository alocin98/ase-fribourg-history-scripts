from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, model_validator


class TranscriptionResponse(BaseModel):
    job_id: UUID
    status: str


class ActiveTranscriptionJob(BaseModel):
    job_id: UUID
    status: str
    # None pour un job qui transcrit tout le document.
    page_id: UUID | None


class TranscriptionWord(BaseModel):
    text: str
    # Moyenne des probabilités des caractères du mot, entre 0 et 1.
    confidence: float


class TranscriptionLine(BaseModel):
    index: int
    text: str
    # [gauche, haut, droite, bas] en pixels de l'image vue par le modèle.
    bbox: tuple[int, int, int, int] | None = None
    # Moyenne des probabilités des caractères de la ligne, entre 0 et 1.
    confidence: float | None = None
    confidence_source: Literal["model", "user_change"] = "model"
    words: list[TranscriptionWord] = []


class TranscriptionLineUpdate(BaseModel):
    index: int = Field(ge=0)
    text: str


class PageTranscriptionUpdate(BaseModel):
    lines: list[TranscriptionLineUpdate] = Field(min_length=1)

    @model_validator(mode="after")
    def line_indexes_are_unique(self) -> "PageTranscriptionUpdate":
        indexes = [line.index for line in self.lines]
        if len(indexes) != len(set(indexes)):
            raise ValueError("A line index can only be updated once")
        return self


class RecognizedEntity(BaseModel):
    text: str
    label: Literal["person", "date", "location"]
    # Positions dans le texte complet de la transcription.
    start: int
    end: int
    score: float | None


class PageTranscriptionRead(BaseModel):
    page_id: UUID
    text: str | None
    # None pour les anciennes transcriptions (texte seul), à refaire.
    lines: list[TranscriptionLine] | None
    # Taille de l'image vue par le modèle, None pour les anciennes transcriptions.
    image_width: int | None
    image_height: int | None
    # None tant que les entités n'ont pas été cherchées (ou si cela a échoué).
    entities: list[RecognizedEntity] | None


class EntitySummaryResponse(BaseModel):
    query: str
    found: bool
    title: str | None = None
    summary: str | None = None
    url: str | None = None
    thumbnail_url: str | None = None
    source: Literal["Wikipedia"] = "Wikipedia"
