from app.core.config import settings
from app.workers import transcription as worker


def test_no_header_without_token(monkeypatch):
    monkeypatch.setattr(settings, "MODEL_BACKEND_TOKEN", "")

    assert worker.model_headers() == {}


def test_bearer_header_with_token(monkeypatch):
    monkeypatch.setattr(settings, "MODEL_BACKEND_TOKEN", "s3cret")

    assert worker.model_headers() == {"Authorization": "Bearer s3cret"}
