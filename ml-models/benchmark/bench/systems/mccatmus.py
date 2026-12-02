"""Kraken BLLA + McCATMuS (https://doi.org/10.5281/zenodo.13788177), a multilingual
model for documents from the 16th to the 21st century.
"""

import urllib.request
from importlib import resources
from statistics import fmean
from time import perf_counter

from ..dataset import MODELS_DIR
from . import Prediction, PredLine, load_image

MODEL_URL = "https://zenodo.org/records/13788177/files/McCATMuS_nfd_nofix_V1.mlmodel?download=1"
MODEL_PATH = MODELS_DIR / "mccatmus" / "McCATMuS_nfd_nofix_V1.mlmodel"


class McCATMuS:
    task = "htr"

    def __init__(self):
        from kraken import blla, rpred
        from kraken.lib import models, vgsl

        if not MODEL_PATH.exists():
            print(f"Downloading McCATMuS to {MODEL_PATH}")
            partial = MODEL_PATH.with_suffix(".part")
            urllib.request.urlretrieve(MODEL_URL, partial)
            partial.rename(MODEL_PATH)

        self.blla, self.rpred = blla, rpred
        self.seg_model = vgsl.TorchVGSLModel.load_model(
            str(resources.files("kraken") / "blla.mlmodel")
        )
        self.rec_model = models.load_any(str(MODEL_PATH))
        self.info = {
            "segmentation": "kraken-blla (default)",
            "recognition": MODEL_PATH.name,
        }

    def transcribe(self, page) -> Prediction:
        image = load_image(page.image_path)
        start = perf_counter()
        segmentation = self.blla.segment(
            image, text_direction="horizontal-lr", model=self.seg_model
        )
        segmented = perf_counter()
        records = list(self.rpred.rpred(self.rec_model, image, segmentation))
        recognized = perf_counter()

        lines = []
        for record, line in zip(records, segmentation.lines, strict=True):
            xs, ys = zip(*(line.boundary or line.baseline), strict=True)
            confidence = fmean(record.confidences) if record.confidences else None
            bbox = (int(min(xs)), int(min(ys)), int(max(xs)), int(max(ys)))
            lines.append(PredLine(record.prediction, bbox, confidence))

        return Prediction(
            text="\n".join(line.text for line in lines),
            lines=lines,
            timings={
                "segmentation": segmented - start,
                "recognition": recognized - segmented,
                "total": perf_counter() - start,
            },
        )
