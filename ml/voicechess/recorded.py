"""
Converts the recorder's folder (tools/recorder → ml/data/recordings) into a
standard manifest. Test-script clips are the real-speech test set; any extra
clips go to training (the personal-adaptation experiment).

    python -m voicechess.recorded
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from .manifest import DATA_DIR, write_manifest


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--folder", type=Path, default=DATA_DIR / "recordings")
    args = parser.parse_args()

    source = args.folder / "manifest.jsonl"
    rows = []
    for line in source.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        e = json.loads(line)
        rows.append(
            dict(
                id=e["id"], audio=e["audio"], text=e["text"], source="recorded",
                split="test" if e.get("set") == "test" else "train",
                speaker=e["speaker"], duration=e["duration"],
                kind=e["kind"], fen=e["fen"], expect=e["expect"], mode=e["mode"],
                condition=e.get("condition"), webspeech=e.get("webspeech", []),
            )
        )
    n = write_manifest(args.folder / "clips.jsonl", rows)
    counts = {s: sum(r["split"] == s for r in rows) for s in ("train", "test")}
    print(f"{n} recorded clips -> {args.folder / 'clips.jsonl'} {counts}")


if __name__ == "__main__":
    main()
