"""
Fetches the public data the models need — only the parts they need — and
converts each source to a manifest (see manifest.py).

    python -m voicechess.download voices            Piper TTS voices (~200 MB)
    python -m voicechess.download librispeech       slice of LibriSpeech clean (default 4000 train + 300 dev)
    python -m voicechess.download speech-commands   yes/no/one..eight + negatives from Speech Commands v2
    python -m voicechess.download an4               CMU AN4 alphanumeric (real spelled letters and digits)
    python -m voicechess.download noise             room impulse responses + noises (OpenSLR 28)
    python -m voicechess.download all

Everything lands in ml/data/public/<source>/ (git-ignored).
"""

from __future__ import annotations

import argparse
import hashlib
import io
import random
import re
import tarfile
import urllib.request
import zipfile
from pathlib import Path

import numpy as np
import soundfile as sf
from tqdm import tqdm

from . import audio
from .manifest import DATA_DIR, normalize_text, write_manifest

PUBLIC = DATA_DIR / "public"
VOICES = DATA_DIR / "voices"

PIPER = "https://huggingface.co/rhasspy/piper-voices/resolve/main/"
# The multi-speaker voice is the training voice; the single-speaker voices are
# never trained on — they're an "unseen voice" test set.
PIPER_VOICES = {
    "en_US-libritts_r-medium": "en/en_US/libritts_r/medium/en_US-libritts_r-medium",
    "en_GB-alan-medium": "en/en_GB/alan/medium/en_GB-alan-medium",
    "en_US-amy-medium": "en/en_US/amy/medium/en_US-amy-medium",
    "en_US-ryan-medium": "en/en_US/ryan/medium/en_US-ryan-medium",
}

SPEECH_COMMANDS_URL = "http://download.tensorflow.org/data/speech_commands_v0.02.tar.gz"
# CMU no longer hosts AN4; this is the copy NVIDIA NeMo's tutorials use.
AN4_URL = "https://dldata-public.s3.us-east-2.amazonaws.com/an4_sphere.tar.gz"
RIRS_URL = "https://openslr.elda.org/resources/28/rirs_noises.zip"  # EU mirror, much faster than openslr.org


def fetch(url: str, dest: Path) -> Path:
    """Downloads url to dest (skipped if already there), with a progress bar."""
    if dest.exists() and dest.stat().st_size > 0:
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    with urllib.request.urlopen(url) as response, tmp.open("wb") as out:
        total = int(response.headers.get("Content-Length", 0)) or None
        with tqdm(total=total, unit="B", unit_scale=True, desc=dest.name) as bar:
            while chunk := response.read(1 << 20):
                out.write(chunk)
                bar.update(len(chunk))
    tmp.replace(dest)
    return dest


def split_for(speaker: str, val: float = 0.05, test: float = 0.05) -> str:
    """Stable speaker-level split: a speaker's clips never straddle train and test."""
    h = int(hashlib.md5(speaker.encode()).hexdigest(), 16) % 10_000 / 10_000
    return "test" if h < test else "val" if h < test + val else "train"


# ---------------------------------------------------------------------------


def download_voices() -> None:
    for name, path in PIPER_VOICES.items():
        for suffix in (".onnx", ".onnx.json"):
            fetch(PIPER + path + suffix, VOICES / f"{name}{suffix}")
    print(f"Voices in {VOICES}")


def download_librispeech(train: int, dev: int) -> None:
    """Streams a slice of LibriSpeech from the Hugging Face Hub — no 6 GB tarball."""
    from datasets import Audio, load_dataset

    out = PUBLIC / "librispeech"
    rows = []
    for split_name, hf_split, count in (("train", "train.100", train), ("val", "validation", dev)):
        stream = load_dataset("openslr/librispeech_asr", "clean", split=hf_split, streaming=True)
        stream = stream.cast_column("audio", Audio(decode=False))
        for example in tqdm(stream.take(count), total=count, desc=f"librispeech {split_name}"):
            samples, rate = sf.read(io.BytesIO(example["audio"]["bytes"]), dtype="float32")
            clip_id = f"ls-{example['id']}"
            duration = audio.save(out / "clips" / f"{clip_id}.wav", audio.to_mono_16k(samples, rate))
            rows.append(
                dict(id=clip_id, audio=f"clips/{clip_id}.wav", text=normalize_text(example["text"]),
                     source="librispeech", split=split_name, speaker=str(example["speaker_id"]), duration=duration)
            )
    print(f"{write_manifest(out / 'manifest.jsonl', rows)} clips -> {out}")


# Rank words the chess app needs; everything else is kept as negatives for the wake word.
SC_KEEP = {"yes", "no", "one", "two", "three", "four", "five", "six", "seven", "eight"}


def download_speech_commands(per_word: int, per_negative: int) -> None:
    """Streams the 2.3 GB tarball once, keeping only a sample of each word."""
    out = PUBLIC / "speech_commands"
    counts: dict[str, int] = {}
    rows = []
    rng = random.Random(0)
    with urllib.request.urlopen(SPEECH_COMMANDS_URL) as response:
        with tarfile.open(fileobj=response, mode="r|gz") as tar:
            for member in tqdm(tar, desc="speech commands", unit=" files"):
                if not member.isfile() or not member.name.endswith(".wav"):
                    continue
                word, filename = Path(member.name).parts[-2:]
                data = tar.extractfile(member).read()
                if word == "_background_noise_":
                    (out / "background").mkdir(parents=True, exist_ok=True)
                    (out / "background" / filename).write_bytes(data)
                    continue
                limit = per_word if word in SC_KEEP else per_negative
                if counts.get(word, 0) >= limit or rng.random() < 0.5:  # sample across the (sorted) archive
                    continue
                counts[word] = counts.get(word, 0) + 1
                speaker = filename.split("_nohash_")[0]
                clip_id = f"sc-{word}-{Path(filename).stem}"
                samples, rate = sf.read(io.BytesIO(data), dtype="float32")
                duration = audio.save(out / "clips" / f"{clip_id}.wav", audio.to_mono_16k(samples, rate))
                rows.append(
                    dict(id=clip_id, audio=f"clips/{clip_id}.wav", text=word.replace("_", " "),
                         source="speech_commands", split=split_for(speaker), speaker=speaker, duration=duration,
                         keyword=word in SC_KEEP)
                )
    print(f"{write_manifest(out / 'manifest.jsonl', rows)} clips -> {out}")


def read_sphere(data: bytes) -> np.ndarray:
    """Uncompressed NIST SPHERE (AN4's format): a text header, then 16-bit PCM."""
    header = data[:1024].decode("ascii", errors="ignore")
    size = int(re.search(r"NIST_1A\s+(\d+)", header).group(1))
    order = re.search(r"sample_byte_format -s\d+ (\d+)", header)
    dtype = "<i2" if order and order.group(1) == "01" else ">i2"
    return np.frombuffer(data[size:], dtype=dtype).astype(np.float32) / 32768


def download_an4() -> None:
    out = PUBLIC / "an4"
    archive = fetch(AN4_URL, out / "an4_sphere.tar.gz")
    transcripts: dict[str, str] = {}
    raws: dict[str, bytes] = {}
    with tarfile.open(archive, "r:gz") as tar:
        for member in tar:
            if not member.isfile():
                continue
            name = member.name
            if name.endswith(".transcription"):
                for line in tar.extractfile(member).read().decode().splitlines():
                    match = re.match(r"\s*(?:<s>)?(.*?)(?:</s>)?\s*\((\S+)\)\s*$", line)
                    if match:
                        transcripts[match.group(2)] = match.group(1)
            elif name.endswith(".sph"):
                raws[Path(name).stem] = tar.extractfile(member).read()
    rows = []
    for utt, raw in tqdm(raws.items(), desc="an4"):
        text = transcripts.get(utt)
        if not text:
            continue
        samples = read_sphere(raw)
        speaker = utt.split("-")[1] if "-" in utt else utt
        clip_id = f"an4-{utt}"
        duration = audio.save(out / "clips" / f"{clip_id}.wav", samples)
        rows.append(
            dict(id=clip_id, audio=f"clips/{clip_id}.wav", text=normalize_text(text), source="an4",
                 split=split_for(speaker, val=0.1, test=0.1), speaker=speaker, duration=duration)
        )
    print(f"{write_manifest(out / 'manifest.jsonl', rows)} clips -> {out}")


def download_noise(simulated: int = 1500) -> None:
    """All real impulse responses and noises, plus a random sample of the ~60k simulated rooms."""
    out = PUBLIC / "noise"
    archive = fetch(RIRS_URL, out / "rirs_noises.zip")
    with zipfile.ZipFile(archive) as z:
        wavs = [i for i in z.infolist() if i.filename.endswith(".wav")]
        real = [i for i in wavs if "real_rirs_isotropic_noises/" in i.filename or "pointsource_noises/" in i.filename]
        rooms = [i for i in wavs if "simulated_rirs/smallroom/" in i.filename or "simulated_rirs/mediumroom/" in i.filename]
        chosen = real + random.Random(0).sample(rooms, min(simulated, len(rooms)))
        for info in tqdm(chosen, desc="noise"):
            name = info.filename
            kind = "noise" if ("noise" in Path(name).name or "pointsource" in name) else "rir"
            dest = out / kind / name.replace("/", "_")
            if dest.exists():
                continue
            samples, rate = sf.read(io.BytesIO(z.read(info)), dtype="float32", always_2d=True)
            audio.save(dest, audio.to_mono_16k(samples[:, 0], rate))
    counts = {kind: len(list((out / kind).glob("*.wav"))) for kind in ("rir", "noise")}
    print(f"{counts} -> {out}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("what", choices=["voices", "librispeech", "speech-commands", "an4", "noise", "all"])
    parser.add_argument("--librispeech-train", type=int, default=4000)
    parser.add_argument("--librispeech-dev", type=int, default=300)
    parser.add_argument("--sc-per-word", type=int, default=400)
    parser.add_argument("--sc-per-negative", type=int, default=120)
    args = parser.parse_args()
    steps = {
        "voices": download_voices,
        "librispeech": lambda: download_librispeech(args.librispeech_train, args.librispeech_dev),
        "speech-commands": lambda: download_speech_commands(args.sc_per_word, args.sc_per_negative),
        "an4": download_an4,
        "noise": download_noise,
    }
    for name, step in steps.items():
        if args.what in (name, "all"):
            step()


if __name__ == "__main__":
    main()
