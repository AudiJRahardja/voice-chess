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

## Training and evaluation

```bash
# from ml/ — one GPU job at a time (two overflow a 6 GB card and run ~10x slower)
.venv/Scripts/python -m voicechess.transcribe --model openai/whisper-base --name zeroshot-whisper-base --batch 8
.venv/Scripts/python -m voicechess.train_whisper --name base-tree --batch 8 --accum 2 --steps 4000
.venv/Scripts/python -m voicechess.transcribe --model runs/base-tree/final --name finetuned-whisper-base-tree --batch 8
.venv/Scripts/python -m voicechess.wakeword train --steps 3000 --batch 64
.venv/Scripts/python -m voicechess.wakeword eval
.venv/Scripts/python -m voicechess.wakeword export
# from the repo root: score every system with the app's own respond()
node ml/eval/score.mjs --all
```

`ml/overnight.sh` and `ml/round2.sh` chain these unattended. Results land in `ml/results/` (committed): `summary.json` (every system × every test set), `hyps/*.jsonl` (each system's transcripts), `wakeword-eval.json` (false rejects vs false accepts per hour at each threshold).

**Round 2** (`ml/text/accent.mjs`, source `synthetic_tree`): the round-1 model's real-speech errors were all rank-3 squares said as *"tree"*; 8k targeted clips fixed them (held-out "tree" voices 92.3% → 99.2%).

## Exporting for the browser

The ONNX exporter needs an older transformers than training, so it has its own environment:

```bash
python -m venv .venv-export
.venv-export/Scripts/python -m pip install torch --index-url https://download.pytorch.org/whl/cpu
.venv-export/Scripts/python -m pip install "optimum-onnx[onnxruntime]" onnx
.venv-export/Scripts/python -m voicechess.export_web --model runs/base-tree/final   # -> public/models/
# from the repo root: evaluate the exact files the browser loads (8-bit, greedy, via transformers.js)
node ml/eval/web-transcribe.mjs --name web-q8-greedy --sets recorded,tree,synthetic,unseen-alan,unseen-amy,unseen-ryan
node ml/eval/score.mjs web-q8-greedy
```
