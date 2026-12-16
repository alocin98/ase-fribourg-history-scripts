from fastapi import APIRouter, Depends, HTTPException, Response, Security, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.auth import get_current_session_and_user, get_current_user
from app.api.dependencies.csrf import csrf_header
from app.api.dependencies.injection import DocumentServiceDep, UserServiceDep
from app.api.schemas.user import UserCreate, UserRead, UserUpdate
from app.core.config import settings
from app.infrastructure.database.session import get_db
from app.infrastructure.storage.s3 import delete_prefix
from app.models.sessions import AuthSession
from app.models.user import User
from app.repositories.sessions import SessionRepository
from app.services.users import (
    InvalidCurrentPasswordError,
    UserAlreadyExistsError,
    changes_credentials,
)

router = APIRouter(prefix="/users", tags=["users"])


@router.post(
    "/",
    response_model=UserRead,
    dependencies=[Security(csrf_header)],
    name="Create User",
    description="Create a new user in the system (E.g. signup). This endpoint is typically used for user registration.",
    status_code=status.HTTP_201_CREATED,
)
async def create_user(
    data: UserCreate,
    user_service: UserServiceDep,
):
    try:
        return await user_service.create(
            email=data.email,
            name=data.name,
            password=data.password,
        )
    except (IntegrityError, UserAlreadyExistsError) as e:
        await user_service.session.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user with this email already exists",
        ) from e


@router.patch(
    "/me",
    response_model=UserRead,
    dependencies=[Security(csrf_header)],
    name="Update Current User",
    description="Update the current user's information. Changing the email or the password requires `current_password` and signs out the user's other sessions.",
    status_code=status.HTTP_200_OK,
)
async def update_current_user(
    data: UserUpdate,
    user_service: UserServiceDep,
    auth: tuple[AuthSession, User] = Depends(get_current_session_and_user),
    session: AsyncSession = Depends(get_db),
):
    auth_session, current_user = auth
    credentials_changed = changes_credentials(
        current_user, email=data.email, password=data.password
    )
    try:
        user = await user_service.update(
            current_user,
            email=data.email,
            name=data.name,
            password=data.password,
            current_password=data.current_password,
        )
    except InvalidCurrentPasswordError as e:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Current password is missing or incorrect",
        ) from e
    except (IntegrityError, UserAlreadyExistsError) as e:
        await session.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="User update violates a database constraint",
        ) from e

    if credentials_changed:
        # A session opened by someone else (stolen cookie, shared computer) must
        # not survive a password or email change.
        await SessionRepository(session).revoke_other_sessions(
            current_user.id, auth_session.id
        )
    return user


@router.get(
    "/me",
    response_model=UserRead,
    dependencies=[Security(csrf_header)],
    name="Read Current User",
    description="Read the current user's information.",
    status_code=status.HTTP_200_OK,
)
async def read_current_user(
    user_service: UserServiceDep,
    current_user: User = Depends(get_current_user),
):
    user = await user_service.get(current_user.id)

    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )

    return user


@router.delete(
    "/me",
    dependencies=[Security(csrf_header)],
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_current_user(
    response: Response,
    document_service: DocumentServiceDep,
    user_service: UserServiceDep,
    current_user: User = Depends(get_current_user),
) -> None:
    stored = await document_service.delete_all_for_owner(current_user.id)
    for document_id in stored:
        await delete_prefix(f"{document_id}/")
    await user_service.delete(current_user)
    response.delete_cookie(key=settings.SESSION_COOKIE_NAME)
