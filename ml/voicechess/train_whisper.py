"""
Fine-tunes Whisper on chess commands.

Training mix (each source is optional, so each can be ablated):
    synthetic         chess commands, 904 Piper voices           (the core)
    synthetic_tree    rank-3 commands with "three" said as "tree" (accent fix, see ml/text/accent.mjs)
    an4               real spelled letters and digits
    speech_commands   real "yes", "no", "one"…"eight" and other words
    librispeech       ordinary English, ~15% of steps, so Whisper doesn't forget it
    recorded          your own non-test recordings (personal adaptation)

    python -m voicechess.train_whisper --name base-full
    python -m voicechess.train_whisper --name base-noaug --no-augment
    python -m voicechess.train_whisper --name tiny-full --model openai/whisper-tiny

Checkpoints go to ml/runs/<name>/; the final model to ml/runs/<name>/final.
Logs: tensorboard --logdir ml/runs
"""

from __future__ import annotations

import argparse
import random
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import torch
from torch.utils.data import Dataset

from . import audio
from .augment import build_augmenter
from .manifest import DATA_DIR, ML_DIR, Clip, read_manifest

RUNS = ML_DIR / "runs"

SOURCES = {
    "synthetic": DATA_DIR / "synthetic" / "manifest.jsonl",
    "synthetic_tree": DATA_DIR / "synthetic-tree" / "manifest.jsonl",
    "an4": DATA_DIR / "public" / "an4" / "manifest.jsonl",
    "speech_commands": DATA_DIR / "public" / "speech_commands" / "manifest.jsonl",
    "librispeech": DATA_DIR / "public" / "librispeech" / "manifest.jsonl",
    "recorded": DATA_DIR / "recordings" / "clips.jsonl",
}


def load_split(sources: list[str], split: str) -> dict[str, list[Clip]]:
    out = {}
    for name in sources:
        path = SOURCES[name]
        if not path.exists():
            print(f"  {name}: not found, skipped")
            continue
        clips = [c for c in read_manifest(path) if c.split == split and c.duration <= 29]
        if clips:
            out[name] = clips
            print(f"  {name} {split}: {len(clips)} clips, {sum(c.duration for c in clips) / 3600:.1f} h")
    return out


class MixedDataset(Dataset):
    """
    Samples sources by weight rather than by size, so 40k synthetic clips
    don't drown out 1k real ones — and LibriSpeech stays a fixed share.
    """

    def __init__(self, by_source, weights, length, processor, augment=None, seed=0):
        self.by_source = by_source
        self.names = list(by_source)
        self.weights = np.array([weights.get(n, 1.0) for n in self.names], dtype=float)
        self.weights /= self.weights.sum()
        self.length = length
        self.processor = processor
        self.augment = augment
        self.seed = seed

    def __len__(self):
        return self.length

    def __getitem__(self, index):
        rng = random.Random(self.seed * 1_000_003 + index)
        name = self.names[rng.choices(range(len(self.names)), self.weights)[0]]
        clip = rng.choice(self.by_source[name])
        samples = audio.load(clip.audio)
        if self.augment is not None and name != "librispeech" and rng.random() < 0.8:
            samples = self.augment(samples)
        features = self.processor.feature_extractor(samples, sampling_rate=audio.SAMPLE_RATE).input_features[0]
        labels = self.processor.tokenizer(clip.text).input_ids
        return {"input_features": features, "labels": labels}


class FixedDataset(Dataset):
    def __init__(self, clips, processor):
        self.clips = clips
        self.processor = processor

    def __len__(self):
        return len(self.clips)

    def __getitem__(self, index):
        clip = self.clips[index]
        features = self.processor.feature_extractor(audio.load(clip.audio), sampling_rate=audio.SAMPLE_RATE)
        return {"input_features": features.input_features[0], "labels": self.processor.tokenizer(clip.text).input_ids}


@dataclass
class Collator:
    processor: object
    decoder_start_token_id: int

    def __call__(self, features):
        batch = self.processor.feature_extractor.pad(
            [{"input_features": f["input_features"]} for f in features], return_tensors="pt"
        )
        labels = self.processor.tokenizer.pad([{"input_ids": f["labels"]} for f in features], return_tensors="pt")
        ids = labels["input_ids"].masked_fill(labels["attention_mask"].ne(1), -100)
        # The model adds the start token itself; don't train on predicting it.
        if (ids[:, 0] == self.decoder_start_token_id).all():
            ids = ids[:, 1:]
        batch["labels"] = ids
        return batch


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--name", required=True)
    parser.add_argument("--model", default="openai/whisper-base")
    parser.add_argument("--steps", type=int, default=4000)
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--accum", type=int, default=1)
    parser.add_argument("--lr", type=float, default=1e-5)
    parser.add_argument("--warmup", type=int, default=400)
    parser.add_argument("--sources", nargs="+", default=["synthetic", "synthetic_tree", "an4", "speech_commands", "librispeech", "recorded"])
    parser.add_argument("--no-augment", action="store_true")
    parser.add_argument("--freeze-encoder", action="store_true")
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--seed", type=int, default=0)
    args = parser.parse_args()

    from transformers import (
        Seq2SeqTrainer,
        Seq2SeqTrainingArguments,
        WhisperForConditionalGeneration,
        WhisperProcessor,
    )

    torch.manual_seed(args.seed)
    processor = WhisperProcessor.from_pretrained(args.model, language="english", task="transcribe")
    model = WhisperForConditionalGeneration.from_pretrained(args.model)
    model.generation_config.language = "english"
    model.generation_config.task = "transcribe"
    model.generation_config.forced_decoder_ids = None
    model.config.use_cache = False
    if args.freeze_encoder:
        model.freeze_encoder()

    print("Training data:")
    train = load_split(args.sources, "train")
    print("Validation data:")
    val = load_split([s for s in args.sources if s in ("synthetic", "synthetic_tree", "an4")], "val")

    weights = {"synthetic": 0.50, "synthetic_tree": 0.12, "an4": 0.08, "speech_commands": 0.08, "librispeech": 0.15, "recorded": 0.07}
    augment = None if args.no_augment else build_augmenter()
    if augment is None and not args.no_augment:
        print("  (noise data not downloaded — training without augmentation)")
    train_set = MixedDataset(train, weights, args.steps * args.batch * args.accum, processor, augment, args.seed)
    rng = random.Random(0)
    val_clips = [c for clips in val.values() for c in rng.sample(clips, min(250, len(clips)))]
    val_set = FixedDataset(val_clips, processor)

    out = RUNS / args.name
    training_args = Seq2SeqTrainingArguments(
        output_dir=str(out),
        per_device_train_batch_size=args.batch,
        per_device_eval_batch_size=args.batch,
        gradient_accumulation_steps=args.accum,
        learning_rate=args.lr,
        warmup_steps=args.warmup,
        max_steps=args.steps,
        lr_scheduler_type="linear",
        gradient_checkpointing=True,
        fp16=torch.cuda.is_available(),
        eval_strategy="steps",
        eval_steps=500,
        save_steps=500,
        save_total_limit=2,
        load_best_model_at_end=True,
        metric_for_best_model="eval_loss",
        greater_is_better=False,
        logging_steps=25,
        report_to=["tensorboard"],
        dataloader_num_workers=args.workers,
        dataloader_persistent_workers=args.workers > 0,
        remove_unused_columns=False,
        seed=args.seed,
    )
    trainer = Seq2SeqTrainer(
        model=model,
        args=training_args,
        train_dataset=train_set,
        eval_dataset=val_set,
        data_collator=Collator(processor, model.config.decoder_start_token_id),
        processing_class=processor.feature_extractor,
    )
    trainer.train()
    final = out / "final"
    trainer.save_model(str(final))
    processor.save_pretrained(str(final))
    print(f"Saved {final}")


if __name__ == "__main__":
    main()
