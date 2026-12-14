from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator
from pydantic.functional_validators import field_validator

MIN_PASSWORD_LENGTH = 12


class UserCreate(BaseModel):
    email: EmailStr = Field(max_length=255)
    name: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=MIN_PASSWORD_LENGTH)
    password_confirmation: str = Field(min_length=MIN_PASSWORD_LENGTH)

    @field_validator("password")
    @classmethod
    def validate_password_strength(cls, password: str) -> str:
        _validate_password_strength(password)
        return password

    @model_validator(mode="after")
    def passwords_match(self) -> "UserCreate":
        if self.password != self.password_confirmation:
            raise ValueError("Passwords do not match")
        return self


class UserLogin(BaseModel):
    email: EmailStr = Field(max_length=255)
    password: str


class UserUpdate(BaseModel):
    email: EmailStr | None = Field(default=None, max_length=255)
    name: str | None = Field(default=None, min_length=1, max_length=100)
    password: str | None = Field(default=None, min_length=MIN_PASSWORD_LENGTH)
    # Required to change the email or the password.
    current_password: str | None = None

    @field_validator("password")
    @classmethod
    def validate_password_strength(cls, password: str | None) -> str | None:
        if password is not None:
            _validate_password_strength(password)
        return password


def _validate_password_strength(password: str) -> None:
    if not any(character.islower() for character in password):
        raise ValueError("Password must contain a lowercase letter")
    if not any(character.isupper() for character in password):
        raise ValueError("Password must contain an uppercase letter")
    if not any(character.isdigit() for character in password):
        raise ValueError("Password must contain a number")
    if not any(
        not character.isalnum() and not character.isspace() for character in password
    ):
        raise ValueError("Password must contain a symbol")


class UserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: EmailStr
    name: str
    created_at: datetime
    updated_at: datetime


class CSRFTokenResponse(BaseModel):
    csrf_token: str
