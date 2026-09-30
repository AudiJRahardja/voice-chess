"""
The one clip format every source is converted to, so training and evaluation
never care where audio came from.

A manifest is a JSON Lines file next to its audio. Each line:

    id        unique clip id
    audio     path to a 16 kHz mono WAV, relative to the manifest
    text      transcript the recogniser should output (lowercase, the form the
              app's parser reads: "knight to f3", "where is my queen")
    source    "synthetic" | "recorded" | "librispeech" | "an4" | "speech_commands"
    split     "train" | "val" | "test"
    speaker   speaker id within the source
    duration  seconds
    ...       optional: kind, fen, expect (chess commands), webspeech (v1 baseline)
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Iterable, Iterator

ML_DIR = Path(__file__).resolve().parents[1]
DATA_DIR = ML_DIR / "data"
REPO_DIR = ML_DIR.parent

SAMPLE_RATE = 16_000

REQUIRED = ("id", "audio", "text", "source", "split", "speaker", "duration")


@dataclass
class Clip:
    id: str
    audio: Path  # absolute
    text: str
    source: str
    split: str
    speaker: str
    duration: float
    extra: dict = field(default_factory=dict)


def normalize_text(text: str) -> str:
    """Lowercase, keep letters/digits/apostrophes, collapse spaces — the label form for every source."""
    text = text.lower().replace("’", "'")
    text = re.sub(r"[^a-z0-9' ]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def read_manifest(path: Path) -> Iterator[Clip]:
    path = Path(path)
    with path.open(encoding="utf-8") as f:
        for line_no, line in enumerate(f, 1):
            if not line.strip():
                continue
            row = json.loads(line)
            missing = [k for k in REQUIRED if k not in row]
            if missing:
                raise ValueError(f"{path}:{line_no} is missing {missing}")
            extra = {k: v for k, v in row.items() if k not in REQUIRED}
            yield Clip(
                id=row["id"],
                audio=(path.parent / row["audio"]).resolve(),
                text=row["text"],
                source=row["source"],
                split=row["split"],
                speaker=str(row["speaker"]),
                duration=float(row["duration"]),
                extra=extra,
            )


def write_manifest(path: Path, rows: Iterable[dict]) -> int:
    """Writes rows (with `audio` relative to the manifest's folder). Returns the count."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    n = 0
    with path.open("w", encoding="utf-8") as f:
        for row in rows:
            missing = [k for k in REQUIRED if k not in row]
            if missing:
                raise ValueError(f"row {row.get('id')} is missing {missing}")
            f.write(json.dumps(row, ensure_ascii=False) + "\n")
            n += 1
    return n
