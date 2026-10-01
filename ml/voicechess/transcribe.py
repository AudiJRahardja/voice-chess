"""
Runs a recogniser over evaluation sets and writes its N-best guesses, one JSON
line per clip, for ml/eval/score.mjs to score with the app's own voice core.

    python -m voicechess.transcribe --model openai/whisper-base --name whisper-base
    python -m voicechess.transcribe --model runs/base-synth/final --name ft-base-synth
    python -m voicechess.transcribe --system webspeech --name webspeech   # recorded clips only

Output: ml/results/hyps/<name>.jsonl with id, source, split, kind, fen,
expect, text (reference) and hyps (up to 5, best first, normalised).
"""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

from tqdm import tqdm

from . import audio
from .manifest import DATA_DIR, ML_DIR, Clip, normalize_text, read_manifest

RESULTS = ML_DIR / "results"

# name -> (manifest, clips per set). Kept modest so a full evaluation takes minutes.
EVAL_SETS = {
    "synthetic": (DATA_DIR / "synthetic" / "manifest.jsonl", 1000),
    "tree": (DATA_DIR / "synthetic-tree" / "manifest.jsonl", 600),
    "unseen-alan": (DATA_DIR / "synthetic-unseen" / "en_GB-alan-medium" / "manifest.jsonl", 500),
    "unseen-amy": (DATA_DIR / "synthetic-unseen" / "en_US-amy-medium" / "manifest.jsonl", 500),
    "unseen-ryan": (DATA_DIR / "synthetic-unseen" / "en_US-ryan-medium" / "manifest.jsonl", 500),
    "recorded": (DATA_DIR / "recordings" / "clips.jsonl", None),
    "an4": (DATA_DIR / "public" / "an4" / "manifest.jsonl", None),
    "speech_commands": (DATA_DIR / "public" / "speech_commands" / "manifest.jsonl", 500),
    "librispeech": (DATA_DIR / "public" / "librispeech" / "manifest.jsonl", 300),
}


def eval_clips(sets: list[str], split: str) -> list[tuple[str, Clip]]:
    """The evaluation clips of each set: its test split (LibriSpeech: its dev slice)."""
    chosen = []
    for name in sets:
        path, limit = EVAL_SETS[name]
        if not path.exists():
            print(f"  skipping {name}: {path} not found")
            continue
        want = "val" if name == "librispeech" else split
        clips = [c for c in read_manifest(path) if c.split == want]
        if name == "speech_commands":
            clips = [c for c in clips if c.extra.get("keyword")]
        chosen += [(name, c) for c in clips[:limit]]
    return chosen


def row_for(set_name: str, clip: Clip, hyps: list[str]) -> dict:
    return dict(
        id=clip.id, set=set_name, source=clip.source, speaker=clip.speaker, text=clip.text,
        kind=clip.extra.get("kind"), fen=clip.extra.get("fen"), expect=clip.extra.get("expect"),
        mode=clip.extra.get("mode"), accent=clip.extra.get("accent"), hyps=hyps,
    )


def run_whisper(model_id: str, clips: list[tuple[str, Clip]], beams: int, batch: int, prompt: str | None):
    import torch
    from transformers import WhisperForConditionalGeneration, WhisperProcessor

    device = "cuda" if torch.cuda.is_available() else "cpu"
    dtype = torch.float16 if device == "cuda" else torch.float32
    processor = WhisperProcessor.from_pretrained(model_id)
    model = WhisperForConditionalGeneration.from_pretrained(model_id, torch_dtype=dtype).to(device).eval()
    prompt_ids = processor.get_prompt_ids(prompt, return_tensors="pt").to(device) if prompt else None

    rows, started = [], time.perf_counter()
    for start in tqdm(range(0, len(clips), batch), desc=model_id):
        chunk = clips[start : start + batch]
        waves = [audio.load(c.audio) for _, c in chunk]
        features = processor(waves, sampling_rate=audio.SAMPLE_RATE, return_tensors="pt").input_features
        with torch.inference_mode():
            out = model.generate(
                features.to(device, dtype), language="en", task="transcribe", num_beams=beams,
                num_return_sequences=beams, max_new_tokens=48, prompt_ids=prompt_ids,
            )
        texts = processor.batch_decode(out, skip_special_tokens=True)
        for i, (set_name, clip) in enumerate(chunk):
            guesses = [normalize_text(t) for t in texts[i * beams : (i + 1) * beams]]
            if prompt:  # generate() returns the prompt too; drop it
                p = normalize_text(prompt)
                guesses = [g[len(p):].strip() if g.startswith(p) else g for g in guesses]
            rows.append(row_for(set_name, clip, list(dict.fromkeys(g for g in guesses if g)) or [""]))
    seconds = time.perf_counter() - started
    return rows, seconds


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--model", help="Hugging Face id or local checkpoint")
    parser.add_argument("--system", choices=["whisper", "webspeech"], default="whisper")
    parser.add_argument("--name", required=True)
    parser.add_argument("--sets", nargs="+", default=list(EVAL_SETS))
    parser.add_argument("--split", default="test")
    parser.add_argument("--beams", type=int, default=5)
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--prompt", help="initial prompt for biasing, e.g. 'knight to f3, e4, castle kingside'")
    args = parser.parse_args()

    if args.system == "webspeech":
        clips = eval_clips(["recorded"], args.split)
        rows = [row_for(s, c, [normalize_text(h) for h in c.extra.get("webspeech") or []] or [""]) for s, c in clips]
        seconds = None
    else:
        clips = eval_clips(args.sets, args.split)
        rows, seconds = run_whisper(args.model, clips, args.beams, args.batch, args.prompt)

    out = RESULTS / "hyps" / f"{args.name}.jsonl"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text("".join(json.dumps(r) + "\n" for r in rows), encoding="utf-8")
    audio_seconds = sum(c.duration for _, c in clips)
    speed = f", {audio_seconds / seconds:.0f}x real time" if seconds else ""
    print(f"{len(rows)} clips -> {out}{speed}")


if __name__ == "__main__":
    main()
