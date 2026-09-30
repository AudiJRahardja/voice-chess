"""
Wake-word model for hands-free mode ("make move", "make a move", "hey chess"),
trained from scratch.

Why its own model: in v1, hands-free mode streams everything to the browser's
recogniser and looks for the phrase in the text. A small always-on detector
only wakes the (heavier) recogniser when the phrase is heard, and nothing
leaves the device.

Model: raw 16 kHz audio (1.5 s window) -> log-mel spectrogram computed *inside*
the network (the DFT is a fixed Conv1d, so the ONNX export needs no signal
processing in the browser) -> depthwise-separable CNN -> P(wake phrase).

    python -m voicechess.wakeword data      # synthesise positives + near-miss negatives
    python -m voicechess.wakeword train
    python -m voicechess.wakeword eval      # false rejects vs false accepts per hour
    python -m voicechess.wakeword export    # -> ml/runs/wakeword/wakeword.onnx
"""

from __future__ import annotations

import argparse
import json
import math
import random
import subprocess
import sys
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from torch.utils.data import DataLoader, Dataset
from tqdm import tqdm

from . import audio
from .augment import build_augmenter
from .manifest import DATA_DIR, ML_DIR, SAMPLE_RATE, read_manifest

WINDOW = int(1.5 * SAMPLE_RATE)  # "make a move" at a slow pace fits in 1.5 s
N_FFT, HOP, N_MELS = 400, 160, 40
OUT = ML_DIR / "runs" / "wakeword"
WAKE_DATA = DATA_DIR / "wakeword"

WAKE_PHRASES = ["make move", "make a move", "make the move", "make my move", "hey chess", "okay chess"]
# Things a player says that sound close but must NOT wake the app.
NEAR_MISSES = [
    "make", "move", "a move", "nice move", "good move", "next move", "your move", "move the knight",
    "make sure", "make it", "take move", "take a move", "make more", "may move", "hey", "chess", "check",
    "hey jess", "hey chest", "okay", "okay check", "hey chef", "make a note", "make my day", "what a move",
    "that's my move", "made a move", "i moved", "check mate", "cheese", "hey guess",
]


# ---------------------------------------------------------------------------
# Model
# ---------------------------------------------------------------------------


def mel_filterbank(n_mels=N_MELS, n_fft=N_FFT, rate=SAMPLE_RATE, fmin=20.0, fmax=7600.0) -> torch.Tensor:
    hz_to_mel = lambda f: 2595 * np.log10(1 + f / 700)  # noqa: E731
    mel_to_hz = lambda m: 700 * (10 ** (m / 2595) - 1)  # noqa: E731
    points = mel_to_hz(np.linspace(hz_to_mel(fmin), hz_to_mel(fmax), n_mels + 2))
    bins = np.floor((n_fft + 1) * points / rate).astype(int)
    fb = np.zeros((n_mels, n_fft // 2 + 1), dtype=np.float32)
    for m in range(1, n_mels + 1):
        left, centre, right = bins[m - 1], bins[m], bins[m + 1]
        for k in range(left, centre):
            fb[m - 1, k] = (k - left) / max(1, centre - left)
        for k in range(centre, right):
            fb[m - 1, k] = (right - k) / max(1, right - centre)
    return torch.from_numpy(fb)


class LogMel(nn.Module):
    """STFT as a fixed Conv1d (real + imaginary DFT kernels with a Hann window) -> mel -> log."""

    def __init__(self):
        super().__init__()
        n = torch.arange(N_FFT, dtype=torch.float32)
        k = torch.arange(N_FFT // 2 + 1, dtype=torch.float32)[:, None]
        window = torch.hann_window(N_FFT, periodic=True)
        angle = 2 * math.pi * k * n / N_FFT
        kernels = torch.cat([torch.cos(angle) * window, -torch.sin(angle) * window])[:, None, :]
        self.register_buffer("dft", kernels)
        self.register_buffer("mel", mel_filterbank())

    def forward(self, wave):  # (B, T)
        spec = F.conv1d(wave[:, None, :], self.dft, stride=HOP)  # (B, 2*(F), frames)
        real, imag = spec.chunk(2, dim=1)
        power = real**2 + imag**2
        mel = torch.matmul(self.mel, power)  # (B, mels, frames)
        return torch.log(mel + 1e-6)


class DSBlock(nn.Module):
    def __init__(self, channels, stride=1):
        super().__init__()
        self.depthwise = nn.Conv2d(channels, channels, 3, stride=stride, padding=1, groups=channels, bias=False)
        self.pointwise = nn.Conv2d(channels, channels, 1, bias=False)
        self.bn1, self.bn2 = nn.BatchNorm2d(channels), nn.BatchNorm2d(channels)

    def forward(self, x):
        x = F.relu(self.bn1(self.depthwise(x)))
        return F.relu(self.bn2(self.pointwise(x)))


class WakeWordNet(nn.Module):
    def __init__(self, channels=64, blocks=4):
        super().__init__()
        self.features = LogMel()
        self.norm = nn.BatchNorm2d(1)  # learns the scale of log-mel energies
        self.stem = nn.Sequential(nn.Conv2d(1, channels, (5, 3), stride=(2, 2), padding=(2, 1), bias=False),
                                  nn.BatchNorm2d(channels), nn.ReLU())
        self.blocks = nn.Sequential(*[DSBlock(channels, stride=2 if i < 2 else 1) for i in range(blocks)])
        self.dropout = nn.Dropout(0.2)
        self.head = nn.Linear(channels, 1)

    def forward(self, wave):  # (B, WINDOW) -> logit (B,)
        x = self.norm(self.features(wave)[:, None])
        x = self.blocks(self.stem(x))
        x = x.mean(dim=(2, 3))
        return self.head(self.dropout(x)).squeeze(1)


# ---------------------------------------------------------------------------
# Data
# ---------------------------------------------------------------------------


def make_data(per_phrase: int, per_near_miss: int) -> None:
    """Synthesises wake phrases and near misses with the Piper voices (train/val/test by speaker)."""
    WAKE_DATA.mkdir(parents=True, exist_ok=True)
    rng = random.Random(0)
    lines = []
    for i in range(per_phrase * len(WAKE_PHRASES)):
        phrase = WAKE_PHRASES[i % len(WAKE_PHRASES)]
        lines.append(dict(id=f"wake-{i:05d}", kind="wake", text=phrase, tts=phrase, fen=None, expect="wake"))
    for i in range(per_near_miss * len(NEAR_MISSES)):
        phrase = NEAR_MISSES[i % len(NEAR_MISSES)]
        lines.append(dict(id=f"near-{i:05d}", kind="near-miss", text=phrase, tts=phrase, fen=None, expect="none"))
    rng.shuffle(lines)
    text = WAKE_DATA / "phrases.jsonl"
    text.write_text("".join(json.dumps(l) + "\n" for l in lines), encoding="utf-8")
    subprocess.run([sys.executable, "-m", "voicechess.synth", "--commands", str(text), "--out", str(WAKE_DATA / "synthetic"),
                    "--workers", "8", "--seed", "1"], check=True)
    for voice in ("en_GB-alan-medium", "en_US-amy-medium", "en_US-ryan-medium"):
        subprocess.run([sys.executable, "-m", "voicechess.synth", "--commands", str(text), "--voice", voice, "--split", "test",
                        "--out", str(WAKE_DATA / "unseen" / voice), "--limit", "300", "--workers", "8"], check=True)


def negatives(split: str) -> list[Path]:
    """Everything that isn't the wake phrase: real speech, chess talk, near misses."""
    paths = []
    sources = [
        DATA_DIR / "public" / "speech_commands" / "manifest.jsonl",
        DATA_DIR / "public" / "an4" / "manifest.jsonl",
        DATA_DIR / "public" / "librispeech" / "manifest.jsonl",
        DATA_DIR / "synthetic" / "manifest.jsonl",
    ]
    for path in sources:
        if path.exists():
            want = "val" if (split == "test" and "librispeech" in str(path)) else split
            paths += [c.audio for c in read_manifest(path) if c.split == want and c.extra.get("kind") not in ("wake", "wake+move")]
    return paths


def wake_clips(split: str):
    manifest = WAKE_DATA / "synthetic" / "manifest.jsonl"
    clips = [c for c in read_manifest(manifest) if c.split == split]
    return [c.audio for c in clips if c.extra["kind"] == "wake"], [c.audio for c in clips if c.extra["kind"] != "wake"]


def fit_window(samples: np.ndarray, rng: random.Random, positive: bool) -> np.ndarray:
    """Places a clip in a 1.5 s window: positives whole, at a random offset; negatives as a random crop."""
    if len(samples) >= WINDOW:
        if positive:  # keep the phrase: trim silence padding evenly
            start = (len(samples) - WINDOW) // 2
        else:
            start = rng.randrange(0, len(samples) - WINDOW + 1)
        return samples[start : start + WINDOW]
    out = np.zeros(WINDOW, dtype=np.float32)
    offset = rng.randrange(0, WINDOW - len(samples) + 1)
    out[offset : offset + len(samples)] = samples
    return out


class WakeDataset(Dataset):
    def __init__(self, positives, negs, length, augment=None, seed=0, positive_share=0.35):
        self.positives, self.negatives = positives, negs
        self.length, self.augment, self.seed, self.share = length, augment, seed, positive_share

    def __len__(self):
        return self.length

    def __getitem__(self, index):
        rng = random.Random(self.seed * 7_919 + index)
        positive = rng.random() < self.share
        path = rng.choice(self.positives if positive else self.negatives)
        samples = fit_window(audio.load(path), rng, positive)
        if self.augment is not None and rng.random() < 0.8:
            samples = self.augment(samples)[:WINDOW]
        samples = samples * rng.uniform(0.3, 1.0) / max(1e-4, float(np.abs(samples).max()))
        return torch.from_numpy(samples.astype(np.float32)), torch.tensor(float(positive))


# ---------------------------------------------------------------------------
# Train / evaluate / export
# ---------------------------------------------------------------------------


def train(steps: int, batch: int, lr: float) -> None:
    device = "cuda" if torch.cuda.is_available() else "cpu"
    pos, near = wake_clips("train")
    train_set = WakeDataset(pos, negatives("train") + near * 3, steps * batch, build_augmenter())
    loader = DataLoader(train_set, batch_size=batch, num_workers=6, persistent_workers=True)
    val_pos, val_near = wake_clips("val")
    val_set = WakeDataset(val_pos, negatives("val") + val_near, 2000, None, seed=99, positive_share=0.5)

    model = WakeWordNet().to(device)
    print(f"{sum(p.numel() for p in model.parameters() if p.requires_grad):,} trainable parameters")
    opt = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=1e-3)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=lr, total_steps=steps, pct_start=0.1)
    OUT.mkdir(parents=True, exist_ok=True)
    best = float("inf")
    for step, (x, y) in enumerate(tqdm(loader, total=steps, desc="wakeword"), 1):
        model.train()
        loss = F.binary_cross_entropy_with_logits(model(x.to(device)), y.to(device))
        opt.zero_grad()
        loss.backward()
        opt.step()
        sched.step()
        if step % 500 == 0 or step == steps:
            val_loss = evaluate_loss(model, val_set, device)
            tqdm.write(f"step {step}: train {loss.item():.4f}  val {val_loss:.4f}")
            if val_loss < best:
                best = val_loss
                torch.save(model.state_dict(), OUT / "best.pt")


@torch.no_grad()
def evaluate_loss(model, dataset, device) -> float:
    model.eval()
    losses = []
    for x, y in DataLoader(dataset, batch_size=128, num_workers=4):
        losses.append(F.binary_cross_entropy_with_logits(model(x.to(device)), y.to(device), reduction="sum").item())
    return sum(losses) / len(dataset)


@torch.no_grad()
def scores_for(model, paths, device, positive) -> np.ndarray:
    rng = random.Random(1)
    out = []
    for i in range(0, len(paths), 128):
        waves = [fit_window(audio.load(p), rng, positive) for p in paths[i : i + 128]]
        x = torch.from_numpy(np.stack(waves))
        out.append(torch.sigmoid(model(x.to(device))).cpu().numpy())
    return np.concatenate(out) if out else np.zeros(0)


@torch.no_grad()
def stream_scores(model, paths, device, hop=0.1) -> tuple[np.ndarray, float]:
    """Slides the window over continuous audio (clips joined end to end), as the app will."""
    wave = np.concatenate([audio.load(p) for p in paths])
    step = int(hop * SAMPLE_RATE)
    windows = [wave[i : i + WINDOW] for i in range(0, len(wave) - WINDOW, step)]
    scores = []
    for i in range(0, len(windows), 256):
        x = torch.from_numpy(np.stack(windows[i : i + 256]))
        scores.append(torch.sigmoid(model(x.to(device))).cpu().numpy())
    return np.concatenate(scores), len(wave) / SAMPLE_RATE / 3600


def count_triggers(scores: np.ndarray, threshold: float, refractory: int = 15) -> int:
    """Rising edges above threshold, ignoring re-triggers within 1.5 s (the app would already be listening)."""
    n, last = 0, -refractory
    for i, s in enumerate(scores):
        if s >= threshold and i - last >= refractory:
            n += 1
            last = i
    return n


def evaluate() -> dict:
    device = "cuda" if torch.cuda.is_available() else "cpu"
    model = WakeWordNet().to(device).eval()
    model.load_state_dict(torch.load(OUT / "best.pt", map_location=device))

    pos, near = wake_clips("test")
    unseen = []
    for voice_dir in (WAKE_DATA / "unseen").glob("*"):
        unseen += [c.audio for c in read_manifest(voice_dir / "manifest.jsonl") if c.extra["kind"] == "wake"]
    recorded = DATA_DIR / "recordings" / "clips.jsonl"
    real = [c.audio for c in read_manifest(recorded) if c.extra.get("kind") == "wake"] if recorded.exists() else []

    # Background: LibriSpeech dev + AN4 test + synthetic chess talk, as continuous streams.
    ls = [c.audio for c in read_manifest(DATA_DIR / "public" / "librispeech" / "manifest.jsonl") if c.split == "val"]
    chess = [p for p in negatives("test") if "synthetic" in str(p)][:600]
    stream, hours = stream_scores(model, ls, device)
    chess_stream, chess_hours = stream_scores(model, chess, device)
    near_scores = scores_for(model, near, device, positive=False)

    sets = {"held-out voices": scores_for(model, pos, device, True), "unseen voices": scores_for(model, unseen, device, True)}
    if real:
        sets["your recordings"] = scores_for(model, real, device, True)

    results = {"hours_of_speech": hours, "hours_of_chess_talk": chess_hours, "curve": []}
    for threshold in np.round(np.arange(0.05, 1.0, 0.05), 2):
        row = {"threshold": float(threshold)}
        for name, s in sets.items():
            row[f"false_reject:{name}"] = float((s < threshold).mean()) if len(s) else None
        row["false_accepts_per_hour:speech"] = count_triggers(stream, threshold) / hours
        row["false_accepts_per_hour:chess_talk"] = count_triggers(chess_stream, threshold) / chess_hours
        row["near_miss_accept_rate"] = float((near_scores >= threshold).mean())
        results["curve"].append(row)
    (OUT / "eval.json").write_text(json.dumps(results, indent=2))
    print(f"Background: {hours:.2f} h of LibriSpeech, {chess_hours:.2f} h of chess commands")
    for row in results["curve"][::2]:
        print({k: (round(v, 3) if isinstance(v, float) else v) for k, v in row.items()})
    return results


def export(threshold: float) -> None:
    model = WakeWordNet().eval()
    model.load_state_dict(torch.load(OUT / "best.pt", map_location="cpu"))

    class WithSigmoid(nn.Module):
        def __init__(self, net):
            super().__init__()
            self.net = net

        def forward(self, wave):
            return torch.sigmoid(self.net(wave))

    path = OUT / "wakeword.onnx"
    torch.onnx.export(WithSigmoid(model), torch.zeros(1, WINDOW), str(path), input_names=["audio"],
                      output_names=["probability"], dynamic_axes={"audio": {0: "batch"}, "probability": {0: "batch"}},
                      opset_version=17, dynamo=False)
    (OUT / "wakeword.json").write_text(json.dumps(
        {"sampleRate": SAMPLE_RATE, "window": WINDOW, "hopSeconds": 0.1, "threshold": threshold,
         "phrases": WAKE_PHRASES}, indent=2))
    import onnxruntime as ort

    session = ort.InferenceSession(str(path))
    probe = np.random.default_rng(0).standard_normal((2, WINDOW)).astype(np.float32) * 0.05
    with torch.no_grad():
        expected = torch.sigmoid(model(torch.from_numpy(probe))).numpy()
    got = session.run(None, {"audio": probe})[0]
    print(f"Exported {path} ({path.stat().st_size / 1024:.0f} KB); max ONNX/PyTorch difference {np.abs(got - expected).max():.2e}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("command", choices=["data", "train", "eval", "export"])
    parser.add_argument("--per-phrase", type=int, default=700)
    parser.add_argument("--per-near-miss", type=int, default=60)
    parser.add_argument("--steps", type=int, default=6000)
    parser.add_argument("--batch", type=int, default=128)
    parser.add_argument("--lr", type=float, default=3e-3)
    parser.add_argument("--threshold", type=float, default=0.8)
    args = parser.parse_args()
    if args.command == "data":
        make_data(args.per_phrase, args.per_near_miss)
    elif args.command == "train":
        train(args.steps, args.batch, args.lr)
    elif args.command == "eval":
        evaluate()
    else:
        export(args.threshold)


if __name__ == "__main__":
    main()
