# /// script
# requires-python = ">=3.12"
# dependencies = ["pyarrow==26.0.1", "pillow==13.0.0"]
# ///
"""Adds test pages from two datasets that were published after the models we benchmark
were trained, so no model can have seen them (see ml-models/benchmark/bench/overlap.py):

- Grand Tour HTR (Herzog August Bibliothek, zenodo 23056692, 2026-09-30, CC-BY-SA 4.0):
  German travel diaries of the 17th century -> de_pre1700.
- Laßberg letters (dh-unibe/lassberg-letters-htr, 2026-11-03, CC-BY 4.0): letters to and
  from Joseph von Laßberg, 1805-1853, mostly Kurrent -> de_post1700 (French letters ->
  fr_post1700). Its test split only.

    uv run data/add_sources.py      # after ./data/download_manuscripts.sh test

The checked-in metadata_added.csv lists the pages to restore. Downloads are pinned
and checked, so running the script again restores the same pages.
"""

import csv
import hashlib
import io
import urllib.request
import zipfile
from pathlib import Path
from xml.etree import ElementTree

import pyarrow.parquet as pq
from PIL import Image

OUT = Path(__file__).resolve().parent / "manuscripts"
CACHE = OUT / "_sources"
METADATA = OUT / "metadata_added.csv"
GRAND_TOUR = "https://zenodo.org/records/23056692/files/{}?download=1"
GRAND_TOUR_DIARIES = {
    "wagener_1652-1659.zip": "f2c18560cedbe4e5d20d75288937b439",
    "christian_august_1664-1669.zip": "d21edadedfc0ab21daeac31343447c5c",
    "ludwig_rudolf_1689.zip": "90cb82b80c565bc734b7934cbd23a543",
}

LASSBERG_REVISION = "984d4240a2b52cbe76b3d1f19e901af463e011cf"
LASSBERG = (
    "https://huggingface.co/datasets/dh-unibe/lassberg-letters-htr/resolve/"
    f"{LASSBERG_REVISION}/data/test-00000-of-00001.parquet"
)
LASSBERG_SHA256 = "e59760991257f4dd58b5fcfc1824eeb9bf7c15c1a3e6a2cc9943fd9a5de51b1b"


def download(url: str, path: Path, md5: str | None = None, sha256: str | None = None):
    if not path.exists():
        print(f"downloading {path.name}")
        path.parent.mkdir(parents=True, exist_ok=True)
        partial = path.with_suffix(path.suffix + ".part")
        urllib.request.urlretrieve(url, partial)
        partial.rename(path)
    for algorithm, expected in (("md5", md5), ("sha256", sha256)):
        if expected and hashlib.file_digest(path.open("rb"), algorithm).hexdigest() != expected:
            raise SystemExit(f"{path}: {algorithm} mismatch, delete it and run again")


def tag(element) -> str:
    return element.tag.rsplit("}", 1)[-1]


def page_lines(root) -> list[str]:
    lines = []
    for line in (e for e in root.iter() if tag(e) == "TextLine"):
        equiv = next((c for c in line if tag(c) == "TextEquiv"), [])
        unicode = next((u for u in equiv if tag(u) == "Unicode"), None)
        text = (unicode.text or "") if unicode is not None else ""
        if text.strip():
            lines.append(text)
    return lines


def write_page(row: dict, image: Image.Image, xml: bytes, lines: list[str]):
    image_path = OUT / row["image"]
    image_path.parent.mkdir(parents=True, exist_ok=True)
    root = ElementTree.fromstring(xml)
    for element in root.iter():
        if tag(element) == "Page":
            element.set("imageFilename", image_path.name)
    namespace = root.tag[1:].split("}")[0]
    ElementTree.register_namespace("", namespace)
    options = {"quality": 95} if image_path.suffix == ".jpg" else {}
    image.convert("RGB").save(image_path, **options)
    ElementTree.ElementTree(root).write(OUT / row["xml"], "utf-8", xml_declaration=True)
    (OUT / row["text"]).write_text("\n".join(lines) + "\n", encoding="utf-8")


def grand_tour(rows: list[dict]):
    for name, md5 in GRAND_TOUR_DIARIES.items():
        path = CACHE / "grand_tour" / name
        download(GRAND_TOUR.format(name), path, md5=md5)
        doc_id = f"grand_tour/{Path(name).stem}"
        with zipfile.ZipFile(path) as archive:
            for row in rows:
                if row["doc_id"] != doc_id:
                    continue
                xml = archive.read(row["original_xml"])
                with Image.open(io.BytesIO(archive.read(row["original_image"]))) as image:
                    write_page(row, image, xml, page_lines(ElementTree.fromstring(xml)))


def lassberg(rows: list[dict]):
    path = CACHE / "lassberg" / f"test-{LASSBERG_REVISION[:7]}.parquet"
    download(LASSBERG, path, sha256=LASSBERG_SHA256)
    records = {
        f"{record['doc_folder']}/{record['page_id']}": record
        for record in pq.read_table(path).to_pylist()
    }
    for row in rows:
        record = records[row["original_xml"]]
        xml = record["page_xml"].encode()
        lines = record["text_cleaned"].strip("\n").split("\n")
        with Image.open(io.BytesIO(record["image"]["bytes"])) as image:
            write_page(row, image, xml, lines)


def main():
    with METADATA.open(newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    grand_tour([row for row in rows if row["source"] == "grand_tour"])
    lassberg([row for row in rows if row["source"] == "lassberg"])
    print(f"Restored {len(rows)} pages listed in {METADATA}")


if __name__ == "__main__":
    main()
