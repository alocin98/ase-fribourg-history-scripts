import threading
from types import SimpleNamespace

from PIL import Image

from app.pipeline import (
    Pipeline,
    extract_strict_dates,
    group_characters,
    normalize_entity_text,
)


def test_characters_are_grouped_into_words():
    words, confidence = group_characters("ab c", [0.2, 0.6, 1.0, 0.6])

    assert [word["text"] for word in words] == ["ab", "c"]
    assert words[0]["confidence"] == 0.4
    assert words[1]["confidence"] == 0.6
    assert confidence == 0.6


def test_empty_line_has_no_words_and_no_confidence():
    assert group_characters("", []) == ([], None)


def record(prediction, confidences, left, right, y):
    return SimpleNamespace(
        prediction=prediction,
        confidences=confidences,
        baseline=[(left, y), (right, y)],
        boundary=[(left, y - 20), (right, y - 20), (right, y + 5), (left, y + 5)],
    )


def pipeline_with(records):
    pipeline = Pipeline.__new__(Pipeline)
    pipeline._lock = threading.Lock()
    pipeline.recognize = lambda image: records
    return pipeline


def test_lines_keep_kraken_reading_order():
    # Deux colonnes : kraken lit la colonne de gauche avant celle de droite, même si
    # leurs lignes sont à la même hauteur.
    records = [
        record(
            " left one ",
            [0.1, 1.0, 1.0, 1.0, 1.0, 0.1, 1.0, 1.0, 1.0, 0.1],
            10,
            250,
            100,
        ),
        record("left two", [0.5] * 8, 10, 250, 200),
        record("right one", [0.8] * 9, 400, 700, 100),
        record("", [], 400, 700, 200),
    ]

    result = pipeline_with(records)(Image.new("RGB", (800, 600)))

    assert [line["text"] for line in result["lines"]] == [
        "left one",
        "left two",
        "right one",
    ]
    assert [line["index"] for line in result["lines"]] == [1, 2, 3]
    first = result["lines"][0]
    # Les espaces de bord sont retirés, sans décaler les confiances des caractères.
    assert [word["confidence"] for word in first["words"]] == [1.0, 1.0]
    assert first["bbox"] == [0, 68, 263, 118]
    assert result["text"] == "left one left two right one"
    assert result["n_fragments"] == 4
    assert result["image_size"] == [800, 600]


def test_page_without_text_has_no_lines():
    result = pipeline_with([record("  ", [0.4, 0.4], 0, 100, 50)])(
        Image.new("RGB", (200, 100))
    )

    assert result["lines"] == []
    assert result["text"] == ""


def test_entity_text_uses_spaces_without_changing_offsets():
    source = "John Smith\r\nvisited\nLondon."
    normalized = normalize_entity_text(source)

    assert normalized == "John Smith  visited London."
    assert len(normalized) == len(source)
    assert normalized.index("London") == source.index("London")


def test_strict_dates_keep_full_dates_and_years_only():
    text = "On 12 May 1890 and 03/11/2024 or in 1789, but not Monday or May."
    entities = extract_strict_dates(text)

    assert [entity["text"] for entity in entities] == [
        "12 May 1890",
        "03/11/2024",
        "1789",
    ]
    assert all(entity["score"] is None for entity in entities)
