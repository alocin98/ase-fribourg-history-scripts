FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HF_HOME=/models/hf

WORKDIR /app

COPY requirements.txt .

# requirements.txt pulls torch from the PyTorch CPU index; let uv pick the best
# match across both indexes (pip's default behaviour).
RUN uv pip install --system --index-strategy unsafe-best-match -r requirements.txt

# Download model weights at build time so the container can start offline.
# PP-OCRv6 medium (Zenodo 21788410, Apache-2.0) ranked first in the benchmark
# (ml-models/reports/leaderboard.md). The hash verifies that the bundled file matches the one evaluated.
ARG PPOCR_URL="https://zenodo.org/records/21788410/files/medium.safetensors?download=1"
ARG PPOCR_SHA256=15313b51ace64cbfa81f8f6ef25ad64f04e5a6fb7f7823e67b107527bc081ac9
ARG GLINER_MODEL=urchade/gliner_small-v2.1
ENV PPOCR_MODEL_PATH=/models/ppocrv6/medium.safetensors \
    GLINER_MODEL=${GLINER_MODEL}
RUN python -c "import hashlib, os, pathlib, sys, urllib.request; \
path = pathlib.Path(os.environ['PPOCR_MODEL_PATH']); path.parent.mkdir(parents=True, exist_ok=True); \
urllib.request.urlretrieve(sys.argv[1], path); \
digest = hashlib.sha256(path.read_bytes()).hexdigest(); \
sys.exit(0 if digest == sys.argv[2] else f'PP-OCRv6 checksum mismatch: {digest}')" \
    "${PPOCR_URL}" "${PPOCR_SHA256}"
RUN python -c "import os; from gliner import GLiNER; GLiNER.from_pretrained(os.environ['GLINER_MODEL'])"
ENV HF_HUB_OFFLINE=1

COPY app ./app

EXPOSE 8000

# Production start: a single worker, the models are loaded once per process.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
