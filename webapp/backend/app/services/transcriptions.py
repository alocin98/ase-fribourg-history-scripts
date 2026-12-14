from dataclasses import dataclass
from uuid import UUID

from app.models.documents import Page
from app.models.transcriptions import (
    PageTranscription,
    TranscriptionEntities,
    TranscriptionJob,
)
from app.repositories.documents import DocumentRepository
from app.repositories.transcriptions import TranscriptionRepository

# Each job can keep the ML backend busy for minutes: limit how many one user runs.
MAX_ACTIVE_JOBS_PER_USER = 5


class JobAlreadyRunningError(Exception):
    """The same document (or page) is already being transcribed."""


class TooManyJobsError(Exception):
    """The user already has MAX_ACTIVE_JOBS_PER_USER unfinished jobs."""


class TranscriptionLinesUnavailableError(Exception):
    pass


class InvalidTranscriptionLineError(Exception):
    pass


@dataclass
class PageResult:
    """What the worker produced for a page, ready to be saved."""

    page_id: UUID
    # Transcription already in the database (None if the page had none).
    transcription_id: UUID | None
    # New transcription (page_id, text, lines, image_width, image_height),
    # None if the one in the database is already complete.
    transcription: dict[str, object] | None
    # Entities found in the text, None if recognition failed.
    entities: list[dict] | None


class TranscriptionService:
    def __init__(
        self,
        document_repository: DocumentRepository,
        repository: TranscriptionRepository,
    ):
        self.document_repository = document_repository
        self.repository = repository

    async def _check_can_start(
        self, *, document_id: UUID, page_id: UUID | None, owner_id: UUID
    ) -> None:
        if await self.repository.has_active_job(document_id, page_id):
            raise JobAlreadyRunningError
        active = await self.repository.count_active_jobs_for_owner(owner_id)
        if active >= MAX_ACTIVE_JOBS_PER_USER:
            raise TooManyJobsError

    async def create_document_job(
        self, *, document_id: UUID, owner_id: UUID
    ) -> TranscriptionJob:
        await self._check_can_start(
            document_id=document_id, page_id=None, owner_id=owner_id
        )
        job = await self.repository.create_document_transcription_job(
            document_id=document_id,
            owner_id=owner_id,
        )
        await self.repository.commit()
        return job

    async def create_page_job(
        self, *, document_id: UUID, page_id: UUID, owner_id: UUID
    ) -> TranscriptionJob:
        await self._check_can_start(
            document_id=document_id, page_id=page_id, owner_id=owner_id
        )
        job = await self.repository.create_page_transcription_job(
            document_id=document_id,
            page_id=page_id,
            owner_id=owner_id,
        )
        await self.repository.commit()
        return job

    async def get_job(self, job_id: UUID) -> TranscriptionJob | None:
        return await self.repository.get_transcription_job_by_id(job_id=job_id)

    async def get_owned_page_transcription(
        self, *, document_id: UUID, page_id: UUID, user_id: UUID
    ) -> PageTranscription | None:
        return await self.repository.get_owned_page_transcription(
            document_id=document_id,
            page_id=page_id,
            user_id=user_id,
        )

    async def get_active_document_jobs(
        self, document_id: UUID
    ) -> list[TranscriptionJob]:
        return await self.repository.get_active_transcription_jobs(document_id)

    async def fail_unfinished_jobs(self) -> int:
        """Mark as failed the jobs that no worker will ever finish."""
        count = await self.repository.fail_unfinished_transcription_jobs()
        await self.repository.commit()
        return count

    async def get_worker_job(self, job_id: UUID) -> TranscriptionJob | None:
        return await self.repository.get_transcription_job_by_id(job_id)

    async def get_page_transcription_with_entities(
        self, page_id: UUID
    ) -> tuple[PageTranscription, TranscriptionEntities | None] | None:
        return await self.repository.get_page_transcription_with_entities(page_id)

    async def get_document_pages(
        self, *, document_id: UUID, user_id: UUID
    ) -> list[tuple[Page, PageTranscription | None, TranscriptionEntities | None]]:
        return await self.repository.get_document_pages_with_transcriptions(
            document_id=document_id,
            user_id=user_id,
        )

    async def get_document_pages_for_worker(
        self, document_id: UUID
    ) -> list[tuple[Page, PageTranscription | None, TranscriptionEntities | None]]:
        return await self.repository.get_document_pages_for_worker(document_id)

    async def get_page_for_worker(
        self, page_id: UUID
    ) -> tuple[Page, PageTranscription | None, TranscriptionEntities | None] | None:
        return await self.repository.get_page_with_transcription(page_id)

    async def start_job(self, job_id: UUID) -> TranscriptionJob | None:
        job = await self.repository.start_transcription_job(job_id)
        await self.repository.commit()
        return job

    async def fail_job(self, job_id: UUID) -> TranscriptionJob | None:
        job = await self.repository.fail_transcription_job(job_id)
        await self.repository.commit()
        return job

    async def complete_job(self, job_id: UUID) -> TranscriptionJob | None:
        job = await self.repository.complete_transcription_job(job_id)
        await self.repository.commit()
        return job

    async def save_page_transcription(
        self,
        *,
        page_id: UUID,
        text: str,
        lines: list[dict],
        image_width: int | None,
        image_height: int | None,
    ) -> None:
        await self.repository.save_page_transcription(
            page_id=page_id,
            text=text,
            lines=lines,
            image_width=image_width,
            image_height=image_height,
        )
        await self.repository.commit()

    async def update_page_lines(
        self,
        *,
        page_id: UUID,
        line_updates: list[dict[str, int | str]],
    ) -> tuple[PageTranscription, bool] | None:
        transcription = await self.repository.get_page_transcription_by_page_id(page_id)
        if transcription is None:
            return None
        if not transcription.lines:
            raise TranscriptionLinesUnavailableError

        updated_lines = [dict(line) for line in transcription.lines]
        lines_by_index = {line["index"]: line for line in updated_lines}
        requested_indexes = {line["index"] for line in line_updates}
        if not requested_indexes.issubset(lines_by_index):
            raise InvalidTranscriptionLineError

        changed = False
        for update in line_updates:
            line = lines_by_index[update["index"]]
            if line["text"] == update["text"]:
                continue
            line["text"] = update["text"]
            line["confidence"] = None
            line["confidence_source"] = "user_change"
            line["words"] = []
            changed = True

        if changed:
            transcription.lines = updated_lines
            transcription.text = "\n".join(str(line["text"]) for line in updated_lines)
            await self.repository.delete_transcription_entities([transcription.id])
            await self.repository.commit()

        return transcription, changed

    async def save_page_entities_if_text_matches(
        self,
        *,
        transcription_id: UUID,
        text: str | None,
        entities: list[dict],
    ) -> bool:
        saved = await self.repository.save_page_entities_if_text_matches(
            transcription_id=transcription_id,
            text=text,
            entities=entities,
        )
        if saved:
            await self.repository.commit()
        return saved

    async def save_page_results(self, results: list[PageResult]) -> None:
        """Save the transcriptions and their entities in a single transaction."""
        saved_ids = await self.repository.save_page_transcriptions(
            [result.transcription for result in results if result.transcription]
        )

        entity_rows = []
        stale_ids = []
        for result in results:
            transcription_id = saved_ids.get(result.page_id, result.transcription_id)
            if transcription_id is None:
                continue
            if result.entities is not None:
                entity_rows.append(
                    {"transcription_id": transcription_id, "entities": result.entities}
                )
            elif result.transcription is not None:
                # Text redone but entity recognition failed: the old entities no
                # longer match the text, so remove them and the page is redone.
                stale_ids.append(transcription_id)

        await self.repository.delete_transcription_entities(stale_ids)
        await self.repository.save_transcription_entities(entity_rows)
        await self.repository.commit()
