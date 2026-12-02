"""Handwritten page → text: Kraken BLLA segmentation, then PP-OCRv6 recognition.

PP-OCRv6 medium (zenodo 21788410) is the best model of the benchmark
(ml-models/reports/leaderboard.md, CER 15.8 % on the `quick` set, against 67.8 % for
TrOCR). The pipeline is the benchmark's (ml-models/benchmark/bench/systems/ppocrv6.py):
each BLLA line is read as is, in kraken's reading order. Grouping lines by height
(as done for TrOCR) mixes up columns and doubles the CER (28.6 % against 15.2 %).
"""

import math
import os
import re
import threading
from statistics import fmean

import torch
from gliner import GLiNER
from kraken.configs import RecognitionInferenceConfig, SegmentationInferenceConfig
from kraken.tasks import RecognitionTaskModel, SegmentationTaskModel
from PIL import Image

PPOCR_MODEL_PATH = os.environ.get(
    "PPOCR_MODEL_PATH", "/models/ppocrv6/medium.safetensors"
)
DEVICE = os.environ.get("DEVICE", "cpu")
NUM_THREADS = int(os.environ.get("NUM_THREADS") or os.cpu_count() or 1)
GLINER_MODEL = os.environ.get("GLINER_MODEL", "urchade/gliner_small-v2.1")
ENTITY_LABELS = ("person", "location")

STRICT_DATE_RE = re.compile(
    r"""
    (?<!\w)
    (?:
        (?:0?[1-9]|[12]\d|3[01])(?:st|nd|rd|th)?\s+
        (?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|
           Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Sept|Oct(?:ober)?|
           Nov(?:ember)?|Dec(?:ember)?)\s+
        (?:1\d{3}|20\d{2})
        |
        (?:0?[1-9]|[12]\d|3[01])[./-](?:0?[1-9]|1[0-2])[./-](?:1\d{3}|20\d{2})
        |
        (?:1\d{3}|20\d{2})
    )
    (?!\w)
    """,
    re.IGNORECASE | re.VERBOSE,
)

# BLLA resizes the page to 1800 px high, so memory grows with the width/height
# ratio. With oneDNN, a page with ratio 1.38 already kills a container in a 4 GB
# Docker VM (OOM); without oneDNN the peak is about 3.4 GB.
torch.backends.mkldnn.enabled = os.environ.get("MKLDNN", "0") == "1"
# Above this ratio, the image is padded with white at the bottom before BLLA
# (a single-line strip of 1159x68 px would otherwise become ~30,000 px wide).
MAX_ASPECT = float(os.environ.get("MAX_ASPECT", "1.4"))


def group_characters(text, confidences):
    """Split the recognized line into words, each with its confidence.

    PP-OCRv6 (CTC) gives one probability per character. A word's confidence is the
    mean of its characters' probabilities, the line's confidence the mean of all its
    characters (spaces included).
    """
    words = []
    current_text = ""
    current_probs = []
    for character, prob in zip(text, confidences, strict=True):
        if character.isspace():
            if current_text:
                words.append({"text": current_text, "confidence": fmean(current_probs)})
            current_text = ""
            current_probs = []
            continue
        current_text += character
        current_probs.append(prob)
    if current_text:
        words.append({"text": current_text, "confidence": fmean(current_probs)})

    line_confidence = fmean(confidences) if confidences else None
    return words, line_confidence


def normalize_entity_text(text: str) -> str:
    """Replace line breaks with spaces without changing character offsets."""
    return text.replace("\r\n", "  ").replace("\r", " ").replace("\n", " ")


def extract_strict_dates(text: str):
    """Find only full day-month-year dates, numeric dates, and standalone years."""
    return [
        {
            "text": match.group(0),
            "label": "date",
            "start": match.start(),
            "end": match.end(),
            # A rule match has no model confidence.
            "score": None,
        }
        for match in STRICT_DATE_RE.finditer(text)
    ]


class Pipeline:
    """Load BLLA + PP-OCRv6 once and serialize the inferences."""

    def __init__(self):
        accelerator = "cpu" if DEVICE == "cpu" else "gpu"
        self.seg_config = SegmentationInferenceConfig(
            accelerator=accelerator, num_threads=NUM_THREADS
        )
        # Lines are extracted in this process: spawned workers block here, and
        # extraction is not the slow part.
        self.rec_config = RecognitionInferenceConfig(
            accelerator=accelerator, num_threads=NUM_THREADS, num_line_workers=0
        )
        self.seg_model = SegmentationTaskModel.load_model()  # kraken's default BLLA
        self.rec_model = RecognitionTaskModel.load_model(PPOCR_MODEL_PATH)
        self._lock = threading.Lock()

    def recognize(self, image):
        """The page's BLLA line fragments, each read by PP-OCRv6."""
        padded = image
        if image.width / image.height > MAX_ASPECT:
            padded = Image.new(
                "RGB", (image.width, math.ceil(image.width / MAX_ASPECT)), "white"
            )
            padded.paste(image, (0, 0))
        segmentation = self.seg_model.predict(padded, self.seg_config)
        return list(self.rec_model.predict(padded, segmentation, self.rec_config))

    def __call__(self, image: Image.Image, padding=12):
        with self._lock:
            records = self.recognize(image)

        lines = []
        for record in records:
            text = record.prediction.strip()
            if not text:
                continue
            # Leading and trailing spaces are removed, together with their probabilities.
            offset = record.prediction.index(text)
            words, confidence = group_characters(
                text, record.confidences[offset : offset + len(text)]
            )
            points = record.boundary or record.baseline
            bbox = [
                max(0, int(min(p[0] for p in points)) - padding),
                max(0, int(min(p[1] for p in points)) - padding),
                min(image.width, int(max(p[0] for p in points)) + padding + 1),
                min(image.height, int(max(p[1] for p in points)) + padding + 1),
            ]
            lines.append(
                {
                    "index": len(lines) + 1,
                    "text": text,
                    "bbox": bbox,
                    "confidence": confidence,
                    "words": words,
                }
            )

        return {
            # GLiNER needs the context across adjacent lines. Keep individual
            # line geometry below, but expose the page as one space-joined text.
            "text": " ".join(line["text"] for line in lines),
            "lines": lines,
            "n_fragments": len(records),
            "image_size": list(image.size),
            "models": {
                "segmentation": "kraken-blla (default)",
                "recognition": "PP-OCRv6 medium (zenodo 21788410)",
            },
        }


class EntityRecognizer:
    """Extracts named entities from OCR text with a pretrained GLiNER model."""

    def __init__(self):
        self.model = GLiNER.from_pretrained(GLINER_MODEL)
        self._lock = threading.Lock()

    def __call__(self, text: str, threshold: float = 0.5):
        normalized_text = normalize_entity_text(text)
        with self._lock:
            entities = self.model.predict_entities(
                normalized_text, list(ENTITY_LABELS), threshold=threshold
            )
        recognized = [
            {
                "text": entity["text"],
                "label": entity["label"],
                "start": entity["start"],
                "end": entity["end"],
                "score": entity["score"],
            }
            for entity in entities
        ]
        dates = extract_strict_dates(normalized_text)
        date_spans = [(date["start"], date["end"]) for date in dates]
        recognized = [
            entity
            for entity in recognized
            if not any(
                entity["start"] < date_end and entity["end"] > date_start
                for date_start, date_end in date_spans
            )
        ]
        return sorted([*recognized, *dates], key=lambda entity: entity["start"])
