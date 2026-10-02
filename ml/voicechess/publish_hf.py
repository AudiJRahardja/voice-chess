"""
Publishes the speech models to the Hugging Face Hub (requires `hf auth login`).

    python -m voicechess.publish_hf --repo AudiJRahardja/voice-chess-whisper-base

Uploads the browser build (public/models/, from export_web.py), the PyTorch
weights of the same model, the wake word and the model card. Never uploads
any recorded voice data.
"""

from __future__ import annotations

import argparse
import shutil
import tempfile
from pathlib import Path

from huggingface_hub import HfApi

ML_DIR = Path(__file__).resolve().parents[1]
PUBLIC_MODELS = ML_DIR.parent / "public" / "models"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--repo", default="AudiJRahardja/voice-chess-whisper-base")
    parser.add_argument("--model", type=Path, default=ML_DIR / "runs" / "base-tree" / "final")
    parser.add_argument("--private", action="store_true")
    args = parser.parse_args()

    with tempfile.TemporaryDirectory() as tmp:
        stage = Path(tmp)
        shutil.copytree(PUBLIC_MODELS / "voice-chess-whisper", stage, dirs_exist_ok=True)
        shutil.copy(args.model / "model.safetensors", stage / "model.safetensors")
        shutil.copytree(PUBLIC_MODELS / "wakeword", stage / "wakeword")
        shutil.copy(ML_DIR / "model-card.md", stage / "README.md")
        files = sorted(p.relative_to(stage).as_posix() for p in stage.rglob("*") if p.is_file())
        assert not any(f.endswith(".wav") for f in files), "refusing to upload audio"
        print("Uploading:", *files, sep="\n  ")

        api = HfApi()
        api.create_repo(args.repo, repo_type="model", private=args.private, exist_ok=True)
        api.upload_folder(repo_id=args.repo, folder_path=str(stage), commit_message="Voice Chess v2 speech models")
    print(f"https://huggingface.co/{args.repo}")


if __name__ == "__main__":
    main()
