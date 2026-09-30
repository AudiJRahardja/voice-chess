"""
On-the-fly augmentation for training clips: the synthetic voices are clean
studio audio, and real players are on laptop microphones in noisy rooms.

Applied per example in training (never to evaluation sets):
    room echo        real + simulated impulse responses (OpenSLR 28)
    background noise point-source/isotropic noise (OpenSLR 28), Speech Commands background, 5-30 dB SNR
    microphone       band-limiting like a cheap mic, gain changes
"""

from __future__ import annotations

from pathlib import Path

import numpy as np

from .manifest import DATA_DIR, SAMPLE_RATE

NOISE_DIRS = [DATA_DIR / "public" / "noise" / "noise", DATA_DIR / "public" / "speech_commands" / "background"]
RIR_DIR = DATA_DIR / "public" / "noise" / "rir"


class Augmenter:
    """Picklable (DataLoader workers on Windows are spawned, so closures can't be sent to them)."""

    def __init__(self, compose):
        self.compose = compose

    def __call__(self, samples: np.ndarray) -> np.ndarray:
        out = self.compose(samples=samples.astype(np.float32), sample_rate=SAMPLE_RATE)
        peak = float(np.abs(out).max()) if out.size else 0.0
        return out / peak * 0.95 if peak > 1.0 else out


def build_augmenter(strength: float = 1.0):
    """Returns a callable samples -> samples, or None if the noise data isn't downloaded."""
    from audiomentations import (
        AddBackgroundNoise,
        AddGaussianSNR,
        ApplyImpulseResponse,
        BandPassFilter,
        Compose,
        Gain,
    )

    noise_dirs = [str(d) for d in NOISE_DIRS if d.exists() and any(d.glob("*.wav"))]
    if not noise_dirs or not (RIR_DIR.exists() and any(RIR_DIR.glob("*.wav"))):
        return None

    transforms = [
        ApplyImpulseResponse(ir_path=str(RIR_DIR), p=0.4 * strength, leave_length_unchanged=True),
        *[AddBackgroundNoise(sounds_path=d, min_snr_db=5.0, max_snr_db=30.0, p=0.5 * strength / len(noise_dirs))
          for d in noise_dirs],
        AddGaussianSNR(min_snr_db=20.0, max_snr_db=40.0, p=0.2 * strength),
        BandPassFilter(min_center_freq=800.0, max_center_freq=2000.0, min_bandwidth_fraction=1.2,
                       max_bandwidth_fraction=1.9, p=0.3 * strength),
        Gain(min_gain_db=-12.0, max_gain_db=6.0, p=0.5),
    ]
    return Augmenter(Compose(transforms))
