import io

from PIL import Image


def png_bytes(size=(20, 10)):
    buffer = io.BytesIO()
    Image.new("RGB", size, "white").save(buffer, format="PNG")
    return buffer.getvalue()


def test_predict_returns_transcription(client):
    response = client.post(
        "/predict", files={"file": ("page.png", png_bytes(), "image/png")}
    )

    assert response.status_code == 200
    body = response.json()
    assert body["text"] == "hello"
    assert body["image_size"] == [20, 10]
    assert body["lines"] == [
        {
            "index": 1,
            "text": "hello",
            "bbox": [0, 0, 10, 10],
            "confidence": 0.9,
            "words": [{"text": "hello", "confidence": 0.9}],
        }
    ]


def test_predict_documents_its_response_schema(client):
    schema = client.get("/openapi.json").json()

    response = schema["paths"]["/predict"]["post"]["responses"]["200"]
    assert response["content"]["application/json"]["schema"] == {
        "$ref": "#/components/schemas/PredictResponse"
    }
    assert {"400", "422"} <= set(schema["paths"]["/predict"]["post"]["responses"])


def test_predict_rejects_non_image(client):
    response = client.post(
        "/predict", files={"file": ("page.txt", b"not an image", "text/plain")}
    )

    assert response.status_code == 400


def test_predict_requires_file(client):
    response = client.post("/predict")

    assert response.status_code == 422


def test_predict_without_lines_is_unprocessable(client, fake_pipeline):
    fake_pipeline.lines = []

    response = client.post(
        "/predict", files={"file": ("page.png", png_bytes(), "image/png")}
    )

    assert response.status_code == 422


def test_entities_returns_people_dates_and_locations(client):
    response = client.post("/entities", json={"text": "John Smith visited London."})

    assert response.status_code == 200
    assert response.json()["entities"] == [
        {
            "text": "John Smith",
            "label": "person",
            "start": 0,
            "end": 10,
            "score": 0.91,
        }
    ]


def test_entities_rejects_empty_text(client):
    response = client.post("/entities", json={"text": ""})

    assert response.status_code == 422


def test_token_is_optional_when_not_configured(client, monkeypatch):
    monkeypatch.delenv("ML_API_TOKEN", raising=False)

    response = client.post("/entities", json={"text": "John Smith visited London."})

    assert response.status_code == 200


def test_endpoints_require_token_when_configured(client, monkeypatch):
    monkeypatch.setenv("ML_API_TOKEN", "s3cret")
    files = {"file": ("page.png", png_bytes(), "image/png")}

    assert client.post("/predict", files=files).status_code == 401
    assert (
        client.post(
            "/entities",
            json={"text": "John"},
            headers={"Authorization": "Bearer wrong"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/predict", files=files, headers={"Authorization": "Bearer s3cret"}
        ).status_code
        == 200
    )


def test_predict_rejects_too_large_upload(client, monkeypatch):
    monkeypatch.setenv("MAX_UPLOAD_SIZE", "10")

    response = client.post(
        "/predict", files={"file": ("page.png", png_bytes(), "image/png")}
    )

    assert response.status_code == 413
