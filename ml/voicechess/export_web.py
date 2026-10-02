"""
Exports the fine-tuned Whisper and the wake-word model for the browser.

Runs in the separate export environment (ml/.venv-export): Hugging Face's
ONNX exporter pins an older transformers than the one used for training.

    .venv-export/Scripts/python -m voicechess.export_web --model runs/base-tree/final

Output (git-ignored, served by Vite from public/):
    public/models/voice-chess-whisper/   transformers.js layout: config + tokenizer files and
                                          onnx/{encoder_model,decoder_model_merged}_quantized.onnx
    ml/runs/web-fp32/                     the full-precision ONNX files, for comparison
    public/models/wakeword/              wakeword.onnx + wakeword.json
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

ML_DIR = Path(__file__).resolve().parents[1]
PUBLIC_MODELS = ML_DIR.parent / "public" / "models"
# Fine-tuning changed the weights, not the vocabulary or decoding setup, so the
# tokenizer and generation files come from stock Whisper: the ones saved by the
# newer training-side transformers use fields older readers (and transformers.js)
# don't expect.
BASE_MODEL = "openai/whisper-base"
STOCK_FILES = ["generation_config.json", "preprocessor_config.json", "tokenizer.json", "tokenizer_config.json",
               "special_tokens_map.json", "vocab.json", "merges.txt", "added_tokens.json", "normalizer.json"]


def export_whisper(model_dir: Path, out: Path) -> None:
    tmp = out.parent / (out.name + "-onnx-tmp")
    shutil.rmtree(tmp, ignore_errors=True)
    subprocess.run(
        [sys.executable, "-m", "optimum.commands.optimum_cli", "export", "onnx", "--model", str(model_dir),
         "--task", "automatic-speech-recognition-with-past", "--opset", "17", str(tmp)],
        check=True,
    )
    (out / "onnx").mkdir(parents=True, exist_ok=True)
    for name in ("encoder_model.onnx", "decoder_model_merged.onnx"):
        shutil.copy(tmp / name, out / "onnx" / name)
        for extra in tmp.glob(name + "_data"):  # external weights, if any
            shutil.copy(extra, out / "onnx" / extra.name)
    shutil.copy(tmp / "config.json", out / "config.json")
    shutil.rmtree(tmp, ignore_errors=True)
    copy_stock_files(out)


def copy_stock_files(out: Path) -> None:
    from huggingface_hub import hf_hub_download

    for name in STOCK_FILES:
        try:
            shutil.copy(hf_hub_download(BASE_MODEL, name), out / name)
        except Exception as error:  # not every file exists for every model
            print(f"  ({name} not copied: {type(error).__name__})")


def quantize(out: Path) -> None:
    """8-bit dynamic quantisation: ~4x smaller, what transformers.js loads as dtype 'q8'."""
    from onnxruntime.quantization import QuantType, quantize_dynamic

    for name in ("encoder_model", "decoder_model_merged"):
        source = out / "onnx" / f"{name}.onnx"
        target = out / "onnx" / f"{name}_quantized.onnx"
        quantize_dynamic(str(source), str(target), weight_type=QuantType.QUInt8, per_channel=False,
                         extra_options={"EnableSubgraph": True})
        # The app only loads the 8-bit files; keep full precision out of public/ (and the deploy).
        full = ML_DIR / "runs" / "web-fp32"
        full.mkdir(parents=True, exist_ok=True)
        shutil.move(str(source), str(full / source.name))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--model", type=Path, default=ML_DIR / "runs" / "base-tree" / "final")
    parser.add_argument("--name", default="voice-chess-whisper")
    parser.add_argument("--skip-export", action="store_true", help="only refresh config files and re-check")
    args = parser.parse_args()

    model_dir = args.model if args.model.is_absolute() else ML_DIR / args.model
    out = PUBLIC_MODELS / args.name
    if args.skip_export:
        copy_stock_files(out)
    else:
        export_whisper(model_dir, out)
        quantize(out)
    wake = PUBLIC_MODELS / "wakeword"
    wake.mkdir(parents=True, exist_ok=True)
    for name in ("wakeword.onnx", "wakeword.json"):
        shutil.copy(ML_DIR / "runs" / "wakeword" / name, wake / name)
    for path in sorted(PUBLIC_MODELS.rglob("*.onnx")):
        print(f"  {path.relative_to(PUBLIC_MODELS)}  {path.stat().st_size / 2**20:.1f} MB")
    print("Check it with: node ml/eval/check-web-model.mjs")


if __name__ == "__main__":
    main()
