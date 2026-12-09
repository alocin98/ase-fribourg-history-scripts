from datetime import UTC, datetime, timedelta
from hashlib import sha256

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Request,
    Response,
    Security,
    status,
)
from fastapi.concurrency import run_in_threadpool
from sqlalchemy import case, delete, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.auth import get_current_session
from app.api.dependencies.csrf import csrf_header
from app.api.schemas.user import CSRFTokenResponse, UserLogin, UserRead
from app.core.config import settings
from app.core.security import create_csrf_token, verify_password
from app.infrastructure.database.session import get_db
from app.models.sessions import AuthSession, LoginThrottle
from app.repositories.sessions import SessionRepository
from app.repositories.user import UserRepository

router = APIRouter(tags=["auth"])


LOGIN_WINDOW = timedelta(minutes=15)


async def _check_login_limit(session: AsyncSession, ip: str, email: str) -> None:
    now = datetime.now(UTC)
    for identity, limit in ((f"ip:{ip}", 50), (f"email:{email.casefold()}", 10)):
        key = sha256(identity.encode()).hexdigest()
        attempt = insert(LoginThrottle).values(
            key=key, attempts=1, expires_at=now + LOGIN_WINDOW
        )
        expired = LoginThrottle.expires_at <= now
        attempt = attempt.on_conflict_do_update(
            index_elements=[LoginThrottle.key],
            set_={
                "attempts": case((expired, 1), else_=LoginThrottle.attempts + 1),
                "expires_at": case(
                    (expired, attempt.excluded.expires_at),
                    else_=LoginThrottle.expires_at,
                ),
            },
            where=or_(expired, LoginThrottle.attempts < limit),
        ).returning(LoginThrottle.attempts)
        allowed = await session.scalar(attempt) is not None
        if not allowed:
            break

    expired_keys = (
        select(LoginThrottle.key)
        .where(LoginThrottle.expires_at <= now)
        .limit(100)
        .with_for_update(skip_locked=True)
    )
    await session.execute(
        delete(LoginThrottle).where(LoginThrottle.key.in_(expired_keys))
    )
    await session.commit()
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many login attempts. Try again later.",
        )


async def _authenticate(email: str, password: str, session: AsyncSession):
    repository = UserRepository(session)
    user = await repository.get_by_email(email)

    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    # Argon2 is deliberately slow: run it in a thread, not on the event loop.
    valid, updated_hash = await run_in_threadpool(
        verify_password,
        password,
        user.password_hash,
    )

    if not valid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    if updated_hash is not None:
        user.password_hash = updated_hash
        await session.commit()

    return user


@router.post(
    "/login",
    response_model=UserRead,
    dependencies=[Security(csrf_header)],
    name="login",
    description="Authenticate a user and create a new session.",
    status_code=status.HTTP_200_OK,
)
async def login(
    data: UserLogin,
    request: Request,
    response: Response,
    session: AsyncSession = Depends(get_db),
):
    ip = request.client.host if request.client else "unknown"
    await _check_login_limit(session, ip, data.email)
    user = await _authenticate(data.email, data.password, session)

    session_repository = SessionRepository(session)
    # Revoke expired sessions for the user before creating a new one to avoid having an infinite number of sessions for a user in the database.
    await session_repository.revoke_expired()
    _, token = await session_repository.create(user.id)

    response.set_cookie(
        key=settings.SESSION_COOKIE_NAME,
        value=token,
        httponly=True,
        secure=settings.SESSION_COOKIE_SECURE,
        samesite=settings.SESSION_COOKIE_SAMESITE,
        max_age=settings.SESSION_EXPIRE_MINUTES * 60,
    )
    return user


@router.post(
    "/logout",
    dependencies=[Security(csrf_header)],
    name="logout",
    description="Revoke the current session and log out the user.",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def logout(
    response: Response,
    auth_session: AuthSession = Depends(get_current_session),
    session: AsyncSession = Depends(get_db),
):
    await SessionRepository(session).revoke(auth_session)
    response.delete_cookie(key=settings.SESSION_COOKIE_NAME)


@router.get(
    "/csrf-token",
    response_model=CSRFTokenResponse,
    name="csrf_token",
    description="Generate a new CSRF token. This token should be included in the headers of subsequent requests to protect against CSRF attacks. (The token is also set as a cookie.)",
    status_code=status.HTTP_200_OK,
)
async def csrf_token(response: Response):
    token = create_csrf_token()
    response.set_cookie(
        key=settings.CSRF_COOKIE_NAME,
        value=token,
        httponly=False,
        secure=settings.SESSION_COOKIE_SECURE,
        samesite=settings.SESSION_COOKIE_SAMESITE,
        max_age=settings.SESSION_EXPIRE_MINUTES * 60,
    )
    return {"csrf_token": token}
