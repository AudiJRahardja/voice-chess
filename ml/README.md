# Voice Chess v2 — speech models

Training and evaluation for the on-device models that replace the browser's
speech recogniser in v2:

1. **Recogniser** — Whisper fine-tuned on chess commands.
2. **Wake word** — a small CNN trained from scratch for "make move" / "hey chess".

No public dataset contains spoken chess commands, so the chess speech is
**synthesised** (904 Piper voices, varied rate and prosody, then noise and room
echo), and public corpora fill in real human speech where it overlaps:

| Source | What it adds | Size used |
| --- | --- | --- |
| Generated commands (`ml/text`) | every label checked against the app's own parser/matcher | 40k lines |
| Piper `en_US-libritts_r-medium` | 904 speakers, speaker-level train/val/test split | ~40k clips |
| Piper alan / amy / ryan | voices never trained on — "unseen voice" test | 1.5k clips |
| [LibriSpeech](https://www.openslr.org/12) (clean, streamed slice) | ordinary English, so Whisper doesn't forget it | 4.3k utterances |
| [Speech Commands v2](https://arxiv.org/abs/1804.03209) | real "yes", "no", "one"…"eight"; wake-word negatives | ~7k clips |
| [CMU AN4](http://www.speech.cs.cmu.edu/databases/an4/) | real spelled letters and digits | ~1.1k utterances |
| [OpenSLR 28](https://www.openslr.org/28/) | real/simulated room impulse responses, noises | augmentation |
| Your recordings (`npm run record`, test script) | **real test set** — 150 prompts | ~10 min |

## Setup (Windows, NVIDIA GPU)

```bash
cd ml
python -m venv .venv
.venv/Scripts/python -m pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu128
.venv/Scripts/python -m pip install -r requirements.txt
.venv/Scripts/python -m pytest tests
```

## Building the data

```bash
# from the repo root: command text (Node)
node ml/text/generate.mjs --count 40000 --seed 1 --out ml/data/text/commands.jsonl
node ml/text/generate.mjs --count 1500 --seed 2 --out ml/data/text/test-commands.jsonl

# from ml/
.venv/Scripts/python -m voicechess.download all
.venv/Scripts/python -m voicechess.synth --workers 6
for v in en_GB-alan-medium en_US-amy-medium en_US-ryan-medium; do
  .venv/Scripts/python -m voicechess.synth --commands data/text/test-commands.jsonl \
    --voice $v --split test --out data/synthetic-unseen/$v --limit 500
done
.venv/Scripts/python -m voicechess.recorded   # after recording the test script
```

Everything under `ml/data/` is git-ignored.
