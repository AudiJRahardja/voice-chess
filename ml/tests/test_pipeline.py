import numpy as np

from voicechess import audio
from voicechess.download import split_for
from voicechess.manifest import SAMPLE_RATE, normalize_text, read_manifest, write_manifest


def test_normalize_text_matches_the_parser_form():
    assert normalize_text("Knight to F3!") == "knight to f3"
    assert normalize_text("Where’s my QUEEN?") == "where's my queen"
    assert normalize_text("  MR.  SMITH,   said ") == "mr smith said"


def test_split_is_stable_and_speaker_level():
    assert split_for("speaker-42") == split_for("speaker-42")
    splits = [split_for(f"s{i}") for i in range(4000)]
    assert 0.03 < splits.count("test") / len(splits) < 0.07
    assert 0.03 < splits.count("val") / len(splits) < 0.07


def test_manifest_round_trip(tmp_path):
    samples = np.sin(np.linspace(0, 440 * 2 * np.pi, SAMPLE_RATE)).astype(np.float32) * 0.5
    duration = audio.save(tmp_path / "clips" / "a.wav", samples)
    write_manifest(tmp_path / "m.jsonl", [dict(id="a", audio="clips/a.wav", text="e4", source="synthetic",
                                              split="train", speaker="x", duration=duration, expect="e4")])
    [clip] = list(read_manifest(tmp_path / "m.jsonl"))
    assert clip.audio.exists() and clip.extra == {"expect": "e4"} and clip.duration == 1.0
    assert np.allclose(audio.load(clip.audio), samples, atol=1e-3)


def test_resamples_to_16k():
    one_second_at_48k = np.zeros(48_000, dtype=np.float32)
    assert audio.to_mono_16k(one_second_at_48k, 48_000).shape == (16_000,)
    stereo = np.zeros((16_000, 2), dtype=np.float32)
    assert audio.to_mono_16k(stereo, 16_000).shape == (16_000,)
