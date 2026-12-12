"""Train and evaluate Bé Bông's follow-up router on CPU."""
import argparse
import hashlib
import json
import time
from pathlib import Path

import torch
from torch import nn

from router import FEATURE_COUNT, Router, feature_vector, training_examples
from typos import normalize_message

ROOT = Path(__file__).resolve().parent


def split(data, name):
    return {label: examples[name] for label, examples in data.items()}


def evaluate(router, cases):
    rows = []
    for expected, messages in cases.items():
        for message in messages:
            predicted, confidence = router.predict(message)
            rows.append({"expected": expected, "predicted": predicted, "message": message,
                         "confidence": round(confidence, 3)})
    return {"correct": sum(row["expected"] == row["predicted"] for row in rows),
            "total": len(rows), "rows": rows}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", type=Path, default=ROOT / "data" / "dialogue-followups.json")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    dataset = args.data.read_bytes()
    data = json.loads(dataset)
    splits = {name: split(data, name) for name in ("train", "validation", "test")}
    normalized = {name: {normalize_message(text) for examples in groups.values() for text in examples}
                  for name, groups in splits.items()}
    if any(normalized[a] & normalized[b] for a, b in (
        ("train", "validation"), ("train", "test"), ("validation", "test")
    )):
        raise ValueError("Training, validation and test examples must be distinct.")
    args.output.mkdir(parents=True, exist_ok=False)
    torch.set_num_threads(2)
    torch.manual_seed(421)
    labels = sorted(data)
    samples = training_examples(splits["train"])
    features = torch.stack([feature_vector(line) for line, _ in samples])
    expected = torch.tensor([index for _, index in samples])
    model = nn.Linear(FEATURE_COUNT, len(labels))
    optimizer = torch.optim.AdamW(model.parameters(), lr=0.012)
    loss_fn = nn.CrossEntropyLoss()
    started = time.perf_counter()
    best = None
    for epoch in range(1, 46):
        model.train()
        for indices in torch.randperm(len(samples)).split(64):
            optimizer.zero_grad(set_to_none=True)
            loss_fn(model(features[indices]), expected[indices]).backward()
            optimizer.step()
        if epoch % 5 == 0:
            router = Router(labels, model.state_dict())
            validation = evaluate(router, splits["validation"])
            if best is None or validation["correct"] > best[0]:
                best = validation["correct"], epoch, {
                    key: value.detach().clone() for key, value in model.state_dict().items()
                }
    _, epoch, weights = best
    path = args.output / "intent.pt"
    torch.save({"labels": labels, "state_dict": weights}, path)
    router = Router.load(path)
    summary = {
        "training_device": "cpu", "inference_device": "cpu", "training_rows_augmented": len(samples),
        "training_rows_original": sum(map(len, splits["train"].values())),
        "seconds": round(time.perf_counter() - started, 3), "best_epoch": epoch,
        "dataset_sha256": hashlib.sha256(dataset).hexdigest(),
        **{name: evaluate(router, splits[name]) for name in ("validation", "test")},
    }
    (args.output / "metrics.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n",
                                              encoding="utf-8")
    print(json.dumps({name: [summary[name]["correct"], summary[name]["total"]]
                      for name in ("validation", "test")}))


if __name__ == "__main__":
    main()
