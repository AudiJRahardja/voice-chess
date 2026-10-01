#!/usr/bin/env bash
# Round 2: retrain Whisper-base with the "three said as tree" data and compare
# it with round 1 on every test set. One GPU job at a time; logs to
# ml/data/round2.log.
#   bash ml/round2.sh
set -u
cd "$(dirname "$0")/.."
LOG="ml/data/round2.log"
export PYTHONIOENCODING=utf-8 PYTHONWARNINGS=ignore

step() {
  echo "=== $(date '+%H:%M:%S') $1" | tee -a "$LOG"
  shift
  "$@" >> "$LOG" 2>&1
  echo "=== $(date '+%H:%M:%S') exit $?" | tee -a "$LOG"
}
py() { (cd ml && .venv/Scripts/python -m "$@"); }

echo "=== $(date '+%H:%M:%S') waiting for the tree clips" | tee -a "$LOG"
until [ -f ml/data/synthetic-tree/manifest.jsonl ]; do sleep 20; done

step "train whisper-base + tree data" py voicechess.train_whisper --name base-tree --batch 8 --accum 2 --steps 4000 --workers 4
step "transcribe round 2" py voicechess.transcribe --model runs/base-tree/final --name finetuned-whisper-base-tree --batch 8
# Round 1 again, so it is also scored on the new "tree" test set.
step "transcribe round 1" py voicechess.transcribe --model runs/base-full/final --name finetuned-whisper-base --batch 8
step "score" node ml/eval/score.mjs --all

git add ml/results ml/round2.sh ml/text/accent.mjs >> "$LOG" 2>&1
git commit -q -m "v2 round 2 results: accent-targeted data for rank 3 (\"tree\")

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" >> "$LOG" 2>&1
git push -q origin main >> "$LOG" 2>&1
echo "=== $(date '+%H:%M:%S') all done" | tee -a "$LOG"
