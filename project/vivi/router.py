# ============================================================================
# [VIVI-LOCKED] Khu vực code thuộc về AI Vivi (xem docs/VIVI-PLAN.md).
# KHÔNG chỉnh sửa, xóa hoặc sử dụng nếu không làm theo VIVI-PLAN.md.
# ============================================================================

import argparse
import hashlib
import json
import random
import zlib
from pathlib import Path

import torch
from torch import nn

from typos import corrupt_message, normalize_message


FEATURE_COUNT = 4096
ROOT = Path(__file__).resolve().parent


def feature_vector(message):
    normalized = normalize_message(message[:500])
    padded = f"^{normalized}$"
    vector = torch.zeros(FEATURE_COUNT)
    for size in (2, 3, 4):
        for start in range(len(padded) - size + 1):
            feature = padded[start:start + size]
            index = zlib.crc32(feature.encode("ascii")) % FEATURE_COUNT
            vector[index] += 1
    for word in normalized.split():
        index = zlib.crc32(f"word:{word}".encode("ascii")) % FEATURE_COUNT
        vector[index] += 2
    vector = vector.log1p()
    return vector / vector.norm().clamp_min(1)


def training_examples(data):
    rng = random.Random(102)
    return [
        (variant, index)
        for index, label in enumerate(sorted(data))
        for sentence in data[label]
        for variant in [sentence, *(corrupt_message(sentence, rng) for _ in range(5))]
    ]


class Router:
    def __init__(self, labels, weights):
        self.labels = labels
        self.model = nn.Linear(FEATURE_COUNT, len(labels))
        self.model.load_state_dict(weights)
        self.model.eval()

    @classmethod
    def load(cls, path):
        data = torch.load(path, map_location="cpu", weights_only=True)
        return cls(data["labels"], data["state_dict"])

    @torch.inference_mode()
    def predict(self, message):
        normalized = normalize_message(message)
        if len(normalized) < 3 or not any(char.isalpha() for char in normalized):
            return "khong_ro", 0.0
        probabilities = self.model(feature_vector(message)).softmax(dim=-1)
        scores, indices = probabilities.topk(2)
        label = self.labels[indices[0].item()]
        confidence = scores[0].item()
        if confidence < 0.50 or confidence - scores[1].item() < 0.13:
            return "khong_ro", confidence
        return label, confidence


def main():
    parser = argparse.ArgumentParser(description="Train Vivi's typo-tolerant intent router from random weights")
    parser.add_argument("--data", type=Path, default=ROOT / "data" / "router-train.json")
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    if args.output.exists():
        parser.error("choose a fresh output file")
    data = json.loads(args.data.read_text(encoding="utf-8"))
    labels = sorted(data)
    torch.set_num_threads(2)
    torch.manual_seed(102)
    samples = training_examples(data)
    features = torch.stack([feature_vector(sentence) for sentence, _ in samples])
    expected = torch.tensor([index for _, index in samples])
    model = nn.Linear(FEATURE_COUNT, len(labels))
    optimizer = torch.optim.AdamW(model.parameters(), lr=0.012)
    criterion = nn.CrossEntropyLoss()
    for _ in range(45):
        for order in torch.randperm(len(samples)).split(64):
            optimizer.zero_grad(set_to_none=True)
            loss = criterion(model(features[order]), expected[order])
            loss.backward()
            optimizer.step()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    torch.save({
        "labels": labels,
        "state_dict": model.state_dict(),
        "training_rows": len(samples),
        "training_sha256": hashlib.sha256(args.data.read_bytes()).hexdigest(),
    }, args.output)
    print(f"Trained {len(labels)} intent labels on {len(samples)} examples")


if __name__ == "__main__":
    main()
