from uuid import UUID

from app.core.security import get_password_hash, verify_password
from app.models.user import User
from app.repositories.user import UserRepository


class UserAlreadyExistsError(Exception):
    pass


class InvalidCurrentPasswordError(Exception):
    pass


def changes_credentials(
    user: User, *, email: str | None = None, password: str | None = None
) -> bool:
    """True if the update changes what is used to log in (email or password)."""
    return password is not None or (email is not None and email != user.email)


class UserService:
    def __init__(
        self,
        repository: UserRepository,
    ):
        self.repository = repository

    async def create(self, *, email: str, name: str, password: str) -> User:
        if await self.repository.get_by_email(email) is not None:
            raise UserAlreadyExistsError

        user = await self.repository.create(
            email=email,
            name=name,
            password=get_password_hash(password),
        )
        await self.repository.commit()
        await self.repository.refresh(user)
        return user

    async def get(self, user_id: UUID) -> User | None:
        return await self.repository.get_by_id(user_id)

    async def get_by_email(self, email: str) -> User | None:
        return await self.repository.get_by_email(email)

    async def update(
        self,
        user: User,
        *,
        email: str | None = None,
        name: str | None = None,
        password: str | None = None,
        current_password: str | None = None,
    ) -> User:
        # Someone using a stolen session must not be able to take over the
        # account: changing the email or the password needs the current password.
        if changes_credentials(user, email=email, password=password):
            valid, _ = verify_password(current_password or "", user.password_hash)
            if current_password is None or not valid:
                raise InvalidCurrentPasswordError

        if email is not None:
            existing_user = await self.repository.get_by_email(email)
            if existing_user is not None and existing_user.id != user.id:
                raise UserAlreadyExistsError

        await self.repository.update(
            user,
            email=email,
            name=name,
            password_hash=(
                get_password_hash(password) if password is not None else None
            ),
        )

        await self.repository.commit()
        await self.repository.refresh(user)
        return user

    async def delete(self, user: User) -> None:
        await self.repository.delete(user)
        await self.repository.commit()
