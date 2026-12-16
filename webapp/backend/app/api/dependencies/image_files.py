import tempfile
from pathlib import Path
from uuid import UUID, uuid4

from fastapi import HTTPException, UploadFile
from PIL import Image

from app.core.config import settings
from app.infrastructure.storage.s3 import ensure_bucket, upload_file

IMAGE_FORMATS = {
    ".jpg": ("JPEG", "image/jpeg"),
    ".jpeg": ("JPEG", "image/jpeg"),
    ".png": ("PNG", "image/png"),
}


async def upload_single_image(
    file: UploadFile,
    document_id: UUID,
) -> dict[str, int | str]:
    filename = file.filename or ""
    suffix = Path(filename).suffix.lower()
    image_format = IMAGE_FORMATS.get(suffix)
    if image_format is None:
        raise HTTPException(
            status_code=400,
            detail="Only JPG and PNG images are accepted",
        )

    with tempfile.TemporaryDirectory() as temporary_directory:
        image_path = Path(temporary_directory) / f"upload{suffix}"
        bytes_written = 0
        with image_path.open("wb") as output:
            while chunk := await file.read(1024 * 1024):
                bytes_written += len(chunk)
                if bytes_written > settings.MAX_UPLOAD_SIZE:
                    raise HTTPException(
                        status_code=413,
                        detail="Image file is too large",
                    )
                output.write(chunk)

        try:
            with Image.open(image_path) as image:
                if image.format != image_format[0]:
                    raise HTTPException(
                        status_code=400,
                        detail="Image content does not match its file extension",
                    )
                image.load()
                width, height = image.size
        except HTTPException:
            raise
        except (
            OSError,
            SyntaxError,
            ValueError,
            Image.DecompressionBombError,
        ) as error:
            raise HTTPException(status_code=400, detail="Invalid image file") from error

        await ensure_bucket()
        image_key = f"{document_id}/pages/{uuid4()}{suffix}"
        await upload_file(str(image_path), image_key)
        return {
            "page_number": 1,
            "width": width,
            "height": height,
            "mime_type": image_format[1],
            "image_key": image_key,
        }
