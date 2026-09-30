import numpy as np
import torch

from voicechess.wakeword import WINDOW, LogMel, WakeWordNet, count_triggers, fit_window, mel_filterbank


def test_model_is_small_and_scores_a_window():
    model = WakeWordNet().eval()
    params = sum(p.numel() for p in model.parameters())
    assert 10_000 < params < 200_000
    assert model(torch.zeros(3, WINDOW)).shape == (3,)


def test_log_mel_puts_a_tone_in_the_right_band():
    t = torch.arange(WINDOW) / 16_000
    mel = LogMel()(torch.sin(2 * np.pi * 1000 * t)[None])[0]  # (mels, frames)
    peak_band = int(mel.mean(dim=1).argmax())
    fb = mel_filterbank()
    freqs = np.arange(fb.shape[1]) * 16_000 / 400
    centre = freqs[int(fb[peak_band].argmax())]
    assert 800 < centre < 1250


def test_fit_window_pads_short_clips_and_crops_long_ones():
    import random
    assert fit_window(np.ones(8000, np.float32), random.Random(0), True).shape == (WINDOW,)
    assert fit_window(np.ones(WINDOW * 3, np.float32), random.Random(0), False).shape == (WINDOW,)


def test_count_triggers_ignores_retriggers_within_refractory():
    scores = np.array([0, 0.9, 0.95, 0.9, 0, 0, 0.9] + [0] * 20 + [0.9])
    assert count_triggers(scores, 0.8, refractory=15) == 2
