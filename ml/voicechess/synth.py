"""
Turns generated chess commands (ml/text/generate.mjs) into speech with Piper.

The training voice, en_US-libritts_r-medium, has 904 speakers. Speakers are
split once, so held-out speakers are never heard in training:
    ~90% train · ~5% val · ~5% test
Each clip also varies speaking rate and prosody noise, so one speaker doesn't
always sound the same.

    python -m voicechess.synth --commands data/text/commands.jsonl --workers 6
    python -m voicechess.synth --commands data/text/test-commands.jsonl \\
        --voice en_GB-alan-medium --split test --out data/synthetic-unseen

Resumable: clips whose WAV already exists are not re-synthesised.
"""

from __future__ import annotations

import argparse
import json
import random
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from tqdm import tqdm

from . import audio
from .download import VOICES, split_for
from .manifest import DATA_DIR, write_manifest

_voice = None


def _init(model_path: str) -> None:
    global _voice
    from piper import PiperVoice

    _voice = PiperVoice.load(model_path)


def _synthesize(task: dict) -> dict | None:
    from piper import SynthesisConfig

    config = SynthesisConfig(
        speaker_id=task["speaker_id"],
        length_scale=task["length_scale"],
        noise_scale=task["noise_scale"],
        noise_w_scale=task["noise_w_scale"],
    )
    chunks = list(_voice.synthesize(task["tts"], syn_config=config))
    if not chunks:
        return None
    samples = np.concatenate([c.audio_float_array for c in chunks])
    samples = audio.to_mono_16k(samples, chunks[0].sample_rate)
    # A little silence either side, as a real push-to-talk clip would have.
    pad = np.zeros(int(0.15 * audio.SAMPLE_RATE), dtype=np.float32)
    duration = audio.save(Path(task["path"]), np.concatenate([pad, samples, pad]))
    return {**task["row"], "duration": duration}


def speakers_for(voice_json: Path) -> list[int]:
    config = json.loads(voice_json.read_text(encoding="utf-8"))
    return list(range(int(config.get("num_speakers", 1))))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--commands", type=Path, default=DATA_DIR / "text" / "commands.jsonl")
    parser.add_argument("--voice", default="en_US-libritts_r-medium")
    parser.add_argument("--out", type=Path, default=DATA_DIR / "synthetic")
    parser.add_argument("--split", help="force every clip into this split (for single-voice test sets)")
    parser.add_argument("--limit", type=int)
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--seed", type=int, default=0)
    args = parser.parse_args()

    model = VOICES / f"{args.voice}.onnx"
    speakers = speakers_for(Path(str(model) + ".json"))
    by_split: dict[str, list[int]] = {}
    for s in speakers:
        by_split.setdefault(args.split or split_for(f"{args.voice}:{s}"), []).append(s)

    commands = [json.loads(line) for line in args.commands.read_text(encoding="utf-8").splitlines() if line.strip()]
    if args.limit:
        commands = commands[: args.limit]

    rng = random.Random(args.seed)
    splits = list(by_split)
    weights = [len(by_split[s]) for s in splits]
    tasks, rows = [], []
    for command in commands:
        split = rng.choices(splits, weights)[0]
        speaker = rng.choice(by_split[split])
        clip_id = f"syn-{args.voice}-{command['id']}"
        path = args.out / "clips" / f"{clip_id}.wav"
        row = dict(
            id=clip_id, audio=f"clips/{clip_id}.wav", text=command["text"], source="synthetic", split=split,
            speaker=f"{args.voice}:{speaker}", kind=command["kind"], fen=command["fen"], expect=command["expect"],
        )
        if "accent" in command:
            row["accent"] = command["accent"]
        task = dict(
            tts=command["tts"], path=str(path), speaker_id=speaker if len(speakers) > 1 else None, row=row,
            length_scale=rng.uniform(0.8, 1.25), noise_scale=rng.uniform(0.5, 0.8), noise_w_scale=rng.uniform(0.6, 1.0),
        )
        if path.exists():
            rows.append({**row, "duration": round(audio.load(path).shape[0] / audio.SAMPLE_RATE, 3)})
        else:
            tasks.append(task)

    print(f"{len(rows)} clips already synthesised, {len(tasks)} to go, {args.workers} workers")
    with Pool(args.workers, initializer=_init, initargs=(str(model),)) as pool:
        for row in tqdm(pool.imap_unordered(_synthesize, tasks, chunksize=16), total=len(tasks), desc=args.voice):
            if row:
                rows.append(row)

    rows.sort(key=lambda r: r["id"])
    n = write_manifest(args.out / "manifest.jsonl", rows)
    counts = {s: sum(r["split"] == s for r in rows) for s in ("train", "val", "test")}
    print(f"{n} clips -> {args.out} {counts}")


if __name__ == "__main__":
    main()
