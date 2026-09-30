#!/usr/bin/env bash
# Runs the rest of the v2 training/evaluation pipeline unattended, one GPU job
# at a time (two at once overflow the 6 GB card and run ~10x slower), most
# important first, logging to ml/data/overnight.log. Each step runs even if an
# earlier one failed; results are committed after each milestone, so a
# shutdown part-way still keeps what finished.
#   bash ml/overnight.sh
set -u
cd "$(dirname "$0")/.."
LOG="ml/data/overnight.log"
export PYTHONIOENCODING=utf-8 PYTHONWARNINGS=ignore

step() {
  echo "=== $(date '+%H:%M:%S') $1" | tee -a "$LOG"
  shift
  "$@" >> "$LOG" 2>&1
  echo "=== $(date '+%H:%M:%S') exit $?" | tee -a "$LOG"
}
py() { (cd ml && .venv/Scripts/python -m "$@"); }
save() {
  node ml/eval/score.mjs --all >> "$LOG" 2>&1
  mkdir -p ml/results && cp ml/runs/wakeword/eval.json ml/results/wakeword-eval.json 2>/dev/null
  git add ml/results ml/overnight.sh >> "$LOG" 2>&1
  git commit -q -m "v2 results: $1

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" >> "$LOG" 2>&1
  git push -q origin main >> "$LOG" 2>&1
  echo "=== $(date '+%H:%M:%S') saved: $1" | tee -a "$LOG"
}

# 1. Zero-shot Whisper-base baseline (~10 min). Tiny is already done.
step "baseline whisper-base" py voicechess.transcribe --model openai/whisper-base --name zeroshot-whisper-base --batch 8
save "zero-shot Whisper baselines"

# 2. The main result: fine-tune Whisper-base (~2 h 15 min), then evaluate it (~10 min).
step "train whisper-base" py voicechess.train_whisper --name base-full --batch 8 --accum 2 --steps 4000 --workers 4
step "transcribe fine-tuned" py voicechess.transcribe --model runs/base-full/final --name finetuned-whisper-base --batch 8
save "fine-tuned Whisper-base"

# 3. Wake word (~50 min train, ~10 min eval/export).
step "wakeword train" py voicechess.wakeword train --steps 3000 --batch 64
step "wakeword eval" py voicechess.wakeword eval
step "wakeword export" py voicechess.wakeword export
save "wake-word model"

# 4. Nice to have: zero-shot Whisper-small, the biggest stock baseline (~25 min).
step "baseline whisper-small" py voicechess.transcribe --model openai/whisper-small --name zeroshot-whisper-small --batch 4
save "zero-shot Whisper-small"
echo "=== $(date '+%H:%M:%S') all done" | tee -a "$LOG"
