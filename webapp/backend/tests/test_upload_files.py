from io import BytesIO
from uuid import uuid4
from zipfile import ZipFile

import fitz
import pytest
from fastapi import HTTPException, UploadFile
from PIL import Image
from pydantic import ValidationError

from app.api.dependencies import pdf_files, zip_files
from app.api.schemas.user import UserCreate, UserUpdate


def make_pdf(page_count: int = 1) -> bytes:
    pdf = fitz.open()
    for _ in range(page_count):
        pdf.new_page(width=200, height=300)
    content = pdf.tobytes()
    pdf.close()
    return content


def test_password_requires_eight_characters():
    with pytest.raises(ValidationError):
        UserCreate(email="person@example.com", name="Person", password="short")

    user = UserCreate(email="person@example.com", name="Person", password="long-enough")
    assert user.password == "long-enough"

    with pytest.raises(ValidationError):
        UserUpdate(password="short")
    assert UserUpdate(password=None).password is None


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
