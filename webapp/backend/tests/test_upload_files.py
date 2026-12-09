from io import BytesIO
from pathlib import Path
from uuid import uuid4
from zipfile import ZipFile

import fitz
import pytest

from fastapi import HTTPException, UploadFile
from PIL import Image
from pydantic import ValidationError

from app.api.dependencies import image_files, pdf_files, zip_files
from app.api.schemas.user import UserCreate, UserUpdate


STRONG_PASSWORD = "Secure-pass9"


def make_pdf(page_count: int = 1) -> bytes:
    pdf = fitz.open()
    for _ in range(page_count):
        pdf.new_page(width=200, height=300)
    content = pdf.tobytes()
    pdf.close()
    return content


def test_user_creation_validates_email_and_password_confirmation_strength():
    with pytest.raises(ValidationError):
        UserCreate(
            email="not-an-email",
            name="Person",
            password=STRONG_PASSWORD,
            password_confirmation=STRONG_PASSWORD,
        )

    with pytest.raises(ValidationError):
        UserCreate(
            email="person@example.com",
            name="Person",
            password=STRONG_PASSWORD,
            password_confirmation="Different-pass9",
        )
    with pytest.raises(ValidationError):
        UserCreate(
            email="person@example.com",
            name="Person",
            password="alllowercase",
            password_confirmation="alllowercase",
        )

    user = UserCreate(
        email="person@example.com",
        name="Person",
        password=STRONG_PASSWORD,
        password_confirmation=STRONG_PASSWORD,
    )
    assert user.password == STRONG_PASSWORD

    with pytest.raises(ValidationError):
        UserUpdate(password="short")
    assert UserUpdate(password=None).password is None
    with pytest.raises(ValidationError):
        UserUpdate(password="alllowercase")
    assert UserUpdate(password=STRONG_PASSWORD).password == STRONG_PASSWORD


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("image_format", "filename", "expected_mime_type"),
    [
        ("PNG", "page.png", "image/png"),
        ("JPEG", "page.jpg", "image/jpeg"),
    ],
)
async def test_single_image_upload_validates_content_and_stores_dimensions(
    monkeypatch,
    image_format,
    filename,
    expected_mime_type,
):
    async def no_op():
        return None

    uploaded = []

    async def save_file(path, key):
        uploaded.append((key, Path(path).read_bytes()))

    monkeypatch.setattr(image_files, "ensure_bucket", no_op)
    monkeypatch.setattr(image_files, "upload_file", save_file)

    image_bytes = BytesIO()
    with Image.new("RGB", (12, 20)) as image:
        image.save(image_bytes, format=image_format)

    page = await image_files.upload_single_image(
        UploadFile(filename=filename, file=BytesIO(image_bytes.getvalue())),
        uuid4(),
    )

    assert page["width"] == 12
    assert page["height"] == 20
    assert page["mime_type"] == expected_mime_type
    assert page["image_key"] == uploaded[0][0]
    assert uploaded[0][1] == image_bytes.getvalue()


@pytest.mark.asyncio
async def test_single_image_upload_rejects_mismatched_content():
    with pytest.raises(HTTPException) as error:
        await image_files.upload_single_image(
            UploadFile(filename="page.png", file=BytesIO(b"not an image")),
            uuid4(),
        )

    assert error.value.status_code == 400


@pytest.mark.asyncio
async def test_pdf_pages_render_and_continue_page_numbering(monkeypatch):
    async def no_op():
        return None

    uploaded = []

    async def save_file(path, key):
        uploaded.append((key, path))

    monkeypatch.setattr(pdf_files, "ensure_bucket", no_op)
    monkeypatch.setattr(pdf_files, "upload_file", save_file)

    pages = await pdf_files.extract_and_upload_pdf_pages(
        UploadFile(filename="source.pdf", file=BytesIO(make_pdf(page_count=2))),
        uuid4(),
        first_page_number=4,
    )

    assert [page["page_number"] for page in pages] == [4, 5]
    assert all(page["mime_type"] == "image/png" for page in pages)
    assert all(page["width"] > 0 and page["height"] > 0 for page in pages)
    assert len(uploaded) == 2


@pytest.mark.asyncio
async def test_pdf_import_rejects_invalid_pdf():
    with pytest.raises(HTTPException) as error:
        await pdf_files.extract_and_upload_pdf_pages(
            UploadFile(filename="source.pdf", file=BytesIO(b"not a PDF")),
            uuid4(),
        )

    assert error.value.status_code == 400


def make_zip(entries: dict[str, bytes]) -> bytes:
    archive_bytes = BytesIO()
    with ZipFile(archive_bytes, "w") as archive:
        for name, content in entries.items():
            archive.writestr(name, content)
    return archive_bytes.getvalue()


@pytest.mark.asyncio
async def test_zip_import_skips_unsupported_and_unreadable_entries(monkeypatch):
    async def no_op():
        return None

    uploaded = []

    async def save_file(path, key):
        uploaded.append(key)

    monkeypatch.setattr(zip_files, "ensure_bucket", no_op)
    monkeypatch.setattr(zip_files, "upload_file", save_file)

    png = BytesIO()
    jpeg = BytesIO()
    with Image.new("RGB", (12, 20)) as image:
        image.save(png, format="PNG")
        image.save(jpeg, format="JPEG")

    archive = make_zip(
        {
            "nested/page.PNG": png.getvalue(),
            "notes.txt": b"notes",
            "__MACOSX/._page.PNG": b"metadata",
            "truncated.jpg": jpeg.getvalue()[:-12],
            "bad-crc.jpg": b"original CRC payload",
            "next.jpg": jpeg.getvalue(),
        }
    ).replace(b"original CRC payload", b"modified CRC payload")

    pages = await zip_files.extract_and_upload_pages(
        UploadFile(filename="source.zip", file=BytesIO(archive)),
        uuid4(),
        first_page_number=4,
    )

    assert [page["page_number"] for page in pages] == [4, 5]
    assert [page["mime_type"] for page in pages] == ["image/png", "image/jpeg"]
    assert [(page["width"], page["height"]) for page in pages] == [(12, 20)] * 2
    assert [page["image_key"] for page in pages] == uploaded


@pytest.mark.asyncio
async def test_zip_import_rejects_archive_without_readable_images(monkeypatch):
    async def no_op():
        return None

    monkeypatch.setattr(zip_files, "ensure_bucket", no_op)
    archive = make_zip({"notes.txt": b"notes", "broken.png": b"not an image"})

    with pytest.raises(HTTPException) as error:
        await zip_files.extract_and_upload_pages(
            UploadFile(filename="source.zip", file=BytesIO(archive)), uuid4()
        )

    assert error.value.status_code == 400
    assert error.value.detail == "ZIP does not contain readable images"
