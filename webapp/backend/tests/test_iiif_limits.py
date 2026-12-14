import pytest
from fastapi import HTTPException
from pyvips import Image

from app.api.dependencies.iiif import transform_size
from app.core.config import settings


@pytest.fixture
def image() -> Image:
    return Image.black(100, 50)


@pytest.mark.parametrize(
    "size",
    [
        f"^{settings.MAX_WIDTH + 1},",
        f"^,{settings.MAX_HEIGHT + 1}",
        f"^{settings.MAX_WIDTH + 1},10",
        f"^!{settings.MAX_WIDTH * 10},{settings.MAX_HEIGHT * 10}",
        "^pct:100000",
    ],
)
def test_upscale_beyond_max_size_is_rejected(image, size):
    with pytest.raises(HTTPException) as error:
        transform_size(image, size)

    assert error.value.status_code == 400


def test_upscale_within_max_size_is_allowed(image):
    resized = transform_size(image, "^200,")

    assert (resized.width, resized.height) == (200, 100)


def test_max_size_is_still_capped(image):
    resized = transform_size(image, "^max")

    assert resized.width <= settings.MAX_WIDTH
    assert resized.height <= settings.MAX_HEIGHT


def test_downscale_is_unchanged(image):
    resized = transform_size(image, "50,")

    assert (resized.width, resized.height) == (50, 25)
