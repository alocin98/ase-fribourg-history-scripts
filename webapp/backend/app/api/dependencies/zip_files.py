import lzma
import tempfile
import zipfile
import zlib
from pathlib import Path, PurePosixPath
from uuid import UUID, uuid4

from fastapi import HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from PIL import Image

from app.core.config import settings
from app.infrastructure.storage.s3 import delete_file, ensure_bucket, upload_file

ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff"}
MAX_PAGE_COUNT = 1000


def _mime_type_for_extension(extension: str) -> str:
    return {
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".png": "image/png",
        ".webp": "image/webp",
        ".tif": "image/tiff",
        ".tiff": "image/tiff",
    }[extension.lower()]


def _safe_zip_path(name: str) -> PurePosixPath:
    path = PurePosixPath(name)
    if path.is_absolute() or ".." in path.parts:
        raise HTTPException(status_code=400, detail="The ZIP contains an unsafe path")
    return path


def _extract_member(
    archive: zipfile.ZipFile, member: zipfile.ZipInfo, target: Path, budget: int
) -> int:
    """Decompress one member to target (CPU-bound: called in a thread).

    Return the number of bytes written; stop once more than budget bytes come out.
    """
    written = 0
    with archive.open(member) as source, target.open("wb") as output:
        while chunk := source.read(1024 * 1024):
            written += len(chunk)
            if written > budget:
                raise HTTPException(
                    status_code=413, detail="Uncompressed ZIP is too large"
                )
            output.write(chunk)
    return written


def _image_size(path: Path) -> tuple[int, int]:
    """Decode the whole image to check it is readable (CPU-bound: in a thread)."""
    with Image.open(path) as image:
        image.load()
        return image.size


async def extract_and_upload_pages(
    file: UploadFile,
    document_id: UUID,
    first_page_number: int = 1,
) -> list[dict[str, int | str]]:
    await ensure_bucket()
    with tempfile.TemporaryDirectory() as temporary_directory:
        temporary_root = Path(temporary_directory)
        archive_path = temporary_root / "original.zip"
        pages_dir = temporary_root / "pages"
        pages_dir.mkdir()

        with archive_path.open("wb") as output:
            bytes_written = 0
            while chunk := await file.read(1024 * 1024):
                bytes_written += len(chunk)
                if bytes_written > settings.MAX_UPLOAD_SIZE:
                    raise HTTPException(status_code=413, detail="ZIP file is too large")
                output.write(chunk)

        with zipfile.ZipFile(archive_path) as archive:
            members = [member for member in archive.infolist() if not member.is_dir()]
            if len(members) > MAX_PAGE_COUNT:
                raise HTTPException(status_code=400, detail="Too many files in ZIP")

            image_members = []
            declared_size = 0
            for member in members:
                safe_path = _safe_zip_path(member.filename)
                if safe_path.suffix.lower() not in ALLOWED_IMAGE_EXTENSIONS:
                    continue
                declared_size += member.file_size
                if declared_size > settings.MAX_UPLOAD_SIZE:
                    raise HTTPException(
                        status_code=413, detail="Uncompressed ZIP is too large"
                    )
                image_members.append((member, safe_path))

            if not image_members:
                raise HTTPException(
                    status_code=400, detail="ZIP does not contain images"
                )

            pages = []
            uploaded_keys = []
            extracted_size = 0
            try:
                for member, safe_path in image_members:
                    page_number = first_page_number + len(pages)
                    image_path = (
                        pages_dir / f"{page_number:04d}{safe_path.suffix.lower()}"
                    )
                    try:
                        extracted_size += await run_in_threadpool(
                            _extract_member,
                            archive,
                            member,
                            image_path,
                            settings.MAX_UPLOAD_SIZE - extracted_size,
                        )
                    except (
                        zipfile.BadZipFile,
                        RuntimeError,  # Password required or unsupported compression.
                        EOFError,
                        lzma.LZMAError,
                        zlib.error,
                    ):
                        image_path.unlink(missing_ok=True)
                        continue
                    try:
                        width, height = await run_in_threadpool(_image_size, image_path)
                    except (
                        OSError,
                        SyntaxError,
                        ValueError,
                        Image.DecompressionBombError,
                    ):
                        image_path.unlink()
                        continue
                    image_key = f"{document_id}/pages/{uuid4()}{image_path.suffix}"
                    uploaded_keys.append(image_key)
                    await upload_file(str(image_path), image_key)
                    image_path.unlink()
                    pages.append(
                        {
                            "page_number": page_number,
                            "width": width,
                            "height": height,
                            "mime_type": _mime_type_for_extension(safe_path.suffix),
                            "image_key": image_key,
                        }
                    )
            except Exception:
                for image_key in uploaded_keys:
                    await delete_file(image_key)
                raise

            if not pages:
                raise HTTPException(
                    status_code=400, detail="ZIP does not contain readable images"
                )

    return pages
