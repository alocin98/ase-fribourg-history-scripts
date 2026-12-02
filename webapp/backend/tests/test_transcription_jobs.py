from contextlib import asynccontextmanager
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from fastapi import HTTPException

from app import main
from app.api.routes.transcriptions import (
    get_transcription_job_status,
    list_active_transcription_jobs,
)
from app.models.documents import DocumentAccessRole
from app.models.transcriptions import TranscriptionJobStatus
from app.services.transcriptions import TranscriptionService


def document_service(exists=True, role=DocumentAccessRole.VIEWER):
    return SimpleNamespace(
        document_exists=AsyncMock(return_value=exists),
        get_access_role=AsyncMock(return_value=role),
    )


async def test_active_jobs_lists_page_and_document_jobs():
    document_id = uuid4()
    page_job = SimpleNamespace(id=uuid4(), status="in_progress", page_id=uuid4())
    document_job = SimpleNamespace(id=uuid4(), status="queued", page_id=None)
    transcription_service = SimpleNamespace(
        get_active_document_jobs=AsyncMock(return_value=[page_job, document_job])
    )

    jobs = await list_active_transcription_jobs(
        document_id,
        document_service(),
        transcription_service,
        SimpleNamespace(id=uuid4()),
    )

    assert [(job.job_id, job.status, job.page_id) for job in jobs] == [
        (page_job.id, "in_progress", page_job.page_id),
        (document_job.id, "queued", None),
    ]
    transcription_service.get_active_document_jobs.assert_awaited_once_with(document_id)


@pytest.mark.parametrize(
    ("exists", "role", "status_code"),
    [(False, None, 404), (True, None, 403)],
)
async def test_active_jobs_require_access_to_the_document(exists, role, status_code):
    transcription_service = SimpleNamespace(get_active_document_jobs=AsyncMock())

    with pytest.raises(HTTPException) as error:
        await list_active_transcription_jobs(
            uuid4(),
            document_service(exists, role),
            transcription_service,
            SimpleNamespace(id=uuid4()),
        )

    assert error.value.status_code == status_code
    transcription_service.get_active_document_jobs.assert_not_awaited()


def job_status_services(owner_id):
    """A job of a document owned by owner_id; nobody else has access to it."""
    job = SimpleNamespace(
        id=uuid4(), document_id=uuid4(), status=TranscriptionJobStatus.IN_PROGRESS
    )

    async def get_access_role(document_id, user_id):
        return DocumentAccessRole.OWNER if user_id == owner_id else None

    documents = SimpleNamespace(get_access_role=AsyncMock(side_effect=get_access_role))
    transcriptions = SimpleNamespace(get_job=AsyncMock(return_value=job))
    return job, documents, transcriptions


async def test_job_status_is_visible_to_the_owner():
    owner_id = uuid4()
    job, documents, transcriptions = job_status_services(owner_id)

    response = await get_transcription_job_status(
        job.id, documents, transcriptions, SimpleNamespace(id=owner_id)
    )

    assert response.job_id == job.id
    assert response.status == TranscriptionJobStatus.IN_PROGRESS


async def test_job_status_is_hidden_from_other_users():
    job, documents, transcriptions = job_status_services(owner_id=uuid4())

    with pytest.raises(HTTPException) as error:
        await get_transcription_job_status(
            job.id, documents, transcriptions, SimpleNamespace(id=uuid4())
        )

    # Same answer as for a job that does not exist.
    assert error.value.status_code == 404


async def test_job_status_of_unknown_job_is_not_found():
    documents = SimpleNamespace(get_access_role=AsyncMock())
    transcriptions = SimpleNamespace(get_job=AsyncMock(return_value=None))

    with pytest.raises(HTTPException) as error:
        await get_transcription_job_status(
            uuid4(), documents, transcriptions, SimpleNamespace(id=uuid4())
        )

    assert error.value.status_code == 404
    documents.get_access_role.assert_not_awaited()


async def test_fail_unfinished_jobs_commits():
    repository = SimpleNamespace(
        fail_unfinished_transcription_jobs=AsyncMock(return_value=2),
        commit=AsyncMock(),
    )
    service = TranscriptionService(
        document_repository=SimpleNamespace(), repository=repository
    )

    assert await service.fail_unfinished_jobs() == 2
    repository.commit.assert_awaited_once()


@asynccontextmanager
async def fake_session_factory():
    yield SimpleNamespace()


async def test_startup_fails_jobs_interrupted_by_a_restart(monkeypatch):
    service = SimpleNamespace(fail_unfinished_jobs=AsyncMock(return_value=1))
    monkeypatch.setattr(main, "session_factory", fake_session_factory)
    monkeypatch.setattr(main, "get_service", lambda session: service)

    async with main.lifespan(main.app):
        pass

    service.fail_unfinished_jobs.assert_awaited_once()


async def test_startup_continues_when_the_cleanup_fails(monkeypatch):
    service = SimpleNamespace(
        fail_unfinished_jobs=AsyncMock(side_effect=OSError("database unreachable"))
    )
    monkeypatch.setattr(main, "session_factory", fake_session_factory)
    monkeypatch.setattr(main, "get_service", lambda session: service)

    async with main.lifespan(main.app):
        pass
