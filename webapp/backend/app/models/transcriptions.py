from datetime import datetime
from enum import StrEnum
from uuid import UUID, uuid4

from sqlalchemy import Enum, ForeignKey, Index, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PostgreSQLUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.infrastructure.database.base import Base


class TranscriptionJobStatus(StrEnum):
    QUEUED = "queued"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    FAILED = "failed"


# A job in one of these states has not finished yet.
ACTIVE_JOB_STATUSES = (
    TranscriptionJobStatus.QUEUED,
    TranscriptionJobStatus.IN_PROGRESS,
)


class TranscriptionJob(Base):
    __tablename__ = "transcription_jobs"
    __table_args__ = (
        Index("ix_transcription_jobs_owner_created", "owner_id", "created_at"),
        Index("ix_transcription_jobs_document_created", "document_id", "created_at"),
        Index("ix_transcription_jobs_page_id", "page_id"),
        Index("ix_transcription_jobs_status_created", "status", "created_at"),
    )

    id: Mapped[UUID] = mapped_column(
        PostgreSQLUUID(as_uuid=True), primary_key=True, default=uuid4
    )
    document_id: Mapped[UUID] = mapped_column(
        PostgreSQLUUID(as_uuid=True),
        ForeignKey("documents.id", ondelete="CASCADE"),
    )
    page_id: Mapped[UUID | None] = mapped_column(
        PostgreSQLUUID(as_uuid=True),
        ForeignKey("pages.id", ondelete="CASCADE"),
        nullable=True,
    )
    owner_id: Mapped[UUID] = mapped_column(
        PostgreSQLUUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
    )
    # Stored as VARCHAR(20) (native_enum=False), so the column type is unchanged.
    status: Mapped[TranscriptionJobStatus] = mapped_column(
        Enum(
            TranscriptionJobStatus,
            name="transcription_job_status",
            native_enum=False,
            length=20,
            values_callable=lambda statuses: [status.value for status in statuses],
        ),
        default=TranscriptionJobStatus.QUEUED,
    )
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    started_at: Mapped[datetime | None]
    finished_at: Mapped[datetime | None]


class PageTranscription(Base):
    __tablename__ = "page_transcriptions"

    id: Mapped[UUID] = mapped_column(
        PostgreSQLUUID(as_uuid=True), primary_key=True, default=uuid4
    )
    page_id: Mapped[UUID] = mapped_column(
        PostgreSQLUUID(as_uuid=True),
        ForeignKey("pages.id", ondelete="CASCADE"),
        unique=True,
    )
    text: Mapped[str | None]
    # Lines from the model (text, box, confidence, words). None for old
    # transcriptions that only stored the text.
    lines: Mapped[list[dict] | None] = mapped_column(JSONB)
    # Size of the image as seen by the model: the line boxes refer to it.
    image_width: Mapped[int | None]
    image_height: Mapped[int | None]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        server_default=func.now(), onupdate=func.now()
    )


class TranscriptionEntities(Base):
    """Named entities (persons, dates, locations) found in a transcription."""

    __tablename__ = "entities"

    id: Mapped[UUID] = mapped_column(
        PostgreSQLUUID(as_uuid=True), primary_key=True, default=uuid4
    )
    transcription_id: Mapped[UUID] = mapped_column(
        PostgreSQLUUID(as_uuid=True),
        ForeignKey("page_transcriptions.id", ondelete="CASCADE"),
        unique=True,
    )
    # List of {text, label, start, end, score}; start/end are positions in the
    # full text of the transcription.
    entities: Mapped[list[dict]] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        server_default=func.now(), onupdate=func.now()
    )
