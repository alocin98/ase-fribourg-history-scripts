import tempfile
from pathlib import Path
from uuid import UUID, uuid4

import fitz
from fastapi import HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool

from app.core.config import settings
from app.infrastructure.storage.s3 import delete_file, ensure_bucket, upload_file

MAX_PAGE_COUNT = 1000


def _render_page(pdf_page, page_path: Path) -> tuple[int, int]:
    """Render one PDF page to PNG (CPU-bound: called in a thread)."""
    page_size = max(pdf_page.rect.width, pdf_page.rect.height)
    if page_size <= 0:
        raise HTTPException(status_code=400, detail="PDF contains an empty page")
    scale = min(2, settings.MAX_WIDTH / page_size)
    image = pdf_page.get_pixmap(matrix=fitz.Matrix(scale, scale), alpha=False)
    image.save(page_path)
    return image.width, image.height


async def extract_and_upload_pdf_pages(
    file: UploadFile,
    document_id: UUID,
    first_page_number: int = 1,
) -> list[dict[str, int | str]]:
    with tempfile.TemporaryDirectory() as temporary_directory:
        # Stream the upload to disk instead of holding up to MAX_UPLOAD_SIZE in memory.
        pdf_path = Path(temporary_directory) / "original.pdf"
        with pdf_path.open("wb") as output:
            bytes_written = 0
            while chunk := await file.read(1024 * 1024):
                bytes_written += len(chunk)
                if bytes_written > settings.MAX_UPLOAD_SIZE:
                    raise HTTPException(status_code=413, detail="PDF file is too large")
                output.write(chunk)

        try:
            pdf = fitz.open(pdf_path, filetype="pdf")
        except (fitz.FileDataError, RuntimeError, ValueError) as error:
            raise HTTPException(status_code=400, detail="Invalid PDF file") from error

        return await _upload_pdf_pages(pdf, document_id, first_page_number)


async def _upload_pdf_pages(
    pdf, document_id: UUID, first_page_number: int
) -> list[dict[str, int | str]]:

    with pdf:
        if pdf.needs_pass:
            raise HTTPException(
                status_code=400, detail="Password-protected PDFs are not supported"
            )
        if not pdf.page_count:
            raise HTTPException(status_code=400, detail="PDF does not contain pages")
        if pdf.page_count > MAX_PAGE_COUNT:
            raise HTTPException(status_code=400, detail="Too many pages in PDF")

        await ensure_bucket()
        uploaded_keys: list[str] = []
        pages = []
        try:
            with tempfile.TemporaryDirectory() as temporary_directory:
                for index, pdf_page in enumerate(pdf, start=first_page_number):
                    page_path = Path(temporary_directory) / f"{index:04d}.png"
                    width, height = await run_in_threadpool(
                        _render_page, pdf_page, page_path
                    )

                    image_key = f"{document_id}/pages/{uuid4()}{page_path.suffix}"
                    uploaded_keys.append(image_key)
                    await upload_file(str(page_path), image_key)
                    pages.append(
                        {
                            "page_number": index,
                            "width": width,
                            "height": height,
                            "mime_type": "image/png",
                            "image_key": image_key,
                        }
                    )
        except Exception:
            for image_key in uploaded_keys:
                await delete_file(image_key)
            raise

    return pages
