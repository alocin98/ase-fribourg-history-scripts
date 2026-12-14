from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from app.core.security import get_password_hash
from app.services.users import InvalidCurrentPasswordError, UserService

PASSWORD = "current-password"


@pytest.fixture
def user():
    return SimpleNamespace(
        email="person@example.com", password_hash=get_password_hash(PASSWORD)
    )


@pytest.fixture
def repository():
    return SimpleNamespace(
        get_by_email=AsyncMock(return_value=None),
        update=AsyncMock(),
        commit=AsyncMock(),
        refresh=AsyncMock(),
    )


@pytest.mark.parametrize(
    "changes",
    [{"password": "new-password"}, {"email": "other@example.com"}],
)
@pytest.mark.parametrize("current_password", [None, "wrong-password"])
async def test_credentials_change_needs_current_password(
    user, repository, changes, current_password
):
    with pytest.raises(InvalidCurrentPasswordError):
        await UserService(repository).update(
            user, current_password=current_password, **changes
        )

    repository.update.assert_not_called()


async def test_password_change_with_current_password(user, repository):
    await UserService(repository).update(
        user, password="new-password", current_password=PASSWORD
    )

    repository.update.assert_awaited_once()
    assert repository.update.await_args.kwargs["password_hash"] is not None


@pytest.mark.parametrize(
    "changes",
    [{"name": "New name"}, {"email": "person@example.com", "name": "New name"}],
)
async def test_profile_change_without_current_password(user, repository, changes):
    await UserService(repository).update(user, **changes)

    repository.update.assert_awaited_once()
