from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest

from app.services.transcriptions import (
    MAX_ACTIVE_JOBS_PER_USER,
    JobAlreadyRunningError,
    TooManyJobsError,
    TranscriptionService,
)


def service(*, running=False, active=0):
    repository = SimpleNamespace(
        has_active_job=AsyncMock(return_value=running),
        count_active_jobs_for_owner=AsyncMock(return_value=active),
        create_document_transcription_job=AsyncMock(return_value="document job"),
        create_page_transcription_job=AsyncMock(return_value="page job"),
        commit=AsyncMock(),
    )
    return TranscriptionService(SimpleNamespace(), repository), repository


async def test_document_job_is_created_when_nothing_runs():
    transcriptions, _ = service()

    job = await transcriptions.create_document_job(
        document_id=uuid4(), owner_id=uuid4()
    )

    assert job == "document job"


async def test_second_job_for_same_document_is_refused():
    transcriptions, repository = service(running=True)

    with pytest.raises(JobAlreadyRunningError):
        await transcriptions.create_document_job(document_id=uuid4(), owner_id=uuid4())

    repository.create_document_transcription_job.assert_not_called()


async def test_page_job_checks_the_page():
    transcriptions, repository = service()
    document_id, page_id = uuid4(), uuid4()

    await transcriptions.create_page_job(
        document_id=document_id, page_id=page_id, owner_id=uuid4()
    )

    repository.has_active_job.assert_awaited_once_with(document_id, page_id)


async def test_too_many_jobs_per_user_are_refused():
    transcriptions, repository = service(active=MAX_ACTIVE_JOBS_PER_USER)

    with pytest.raises(TooManyJobsError):
        await transcriptions.create_page_job(
            document_id=uuid4(), page_id=uuid4(), owner_id=uuid4()
        )

    repository.create_page_transcription_job.assert_not_called()
