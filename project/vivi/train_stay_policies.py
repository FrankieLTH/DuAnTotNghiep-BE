# [VIVI-LOCKED] Huấn luyện và đánh giá nhóm nội quy lưu trú.

import argparse
import json
import subprocess
import sys
from collections import Counter
from pathlib import Path
from tempfile import TemporaryDirectory

import torch

from router import training_examples
from stay_policies import BASELINE_POLICY_RUN, POLICY_DATA, ROOT, StayPolicyChat, policy_fields
from train import write_json
from typos import expanded_with_typos, normalize_message


SPLITS = ("train", "validation", "test")


def write_jsonl(path, rows):
    text = "\n".join(json.dumps(row, ensure_ascii=False) for row in rows)
    path.write_text(text + "\n", encoding="utf-8")


def prepare(data, directory):
    entries = {**data["topics"], "unrelated": data["unrelated"]}
    router_rows = {topic: details["train"] for topic, details in entries.items()}
    router_path = directory / "router.json"
    write_json(router_path, router_rows)

    seen = {
        normalize_message(message): "train"
        for message, _ in training_examples(router_rows)
    }
    for split in SPLITS[1:]:
        for details in entries.values():
            for message in details[split]:
                phrase = normalize_message(message)
                if phrase in seen:
                    raise ValueError(f"Input overlaps with {seen[phrase]}: {message}")
                seen[phrase] = split

    generator_counts = {}
    for split in SPLITS:
        rows = [
            {
                "group_id": f"stay-{split}-{topic}",
                "scenario": topic,
                "input": policy_fields(question),
                "target": details["answer"],
            }
            for topic, details in data["topics"].items()
            for question in details[split]
        ]
        if split == "train":
            rows = expanded_with_typos(rows)
            if any(seen.get(normalize_message(row["input"]["message"])) in SPLITS[1:] for row in rows):
                raise ValueError("A generated training variant overlaps with the held-out splits")
        write_jsonl(directory / f"{split}.jsonl", rows)
        generator_counts[split] = len(rows)
    return router_path, generator_counts


def evaluate(chat, data):
    entries = {**data["topics"], "unrelated": data["unrelated"]}
    report = {}
    for split in SPLITS[1:]:
        results = []
        for expected, details in entries.items():
            for question in details[split]:
                reply = chat.reply(question)
                actual = reply["scenario"] if reply else "unrelated"
                results.append({
                    "question": question,
                    "expected": expected,
                    "actual": actual,
                    "source": reply["source"] if reply else "default_chat",
                    "passed": actual == expected and (not reply or reply["text"].strip() == details.get("answer")),
                })
        counts = Counter(row["source"] for row in results if row["passed"])
        report[split] = {"passed": sum(counts.values()), "total": len(results), "sources": dict(counts), "cases": results}
        print(f"{split}: {report[split]['passed']}/{len(results)} correct, sources {dict(counts)}", flush=True)
    return report


def main():
    parser = argparse.ArgumentParser(description="Train five stay-policy scenarios on CPU")
    parser.add_argument("--output", type=Path, default=BASELINE_POLICY_RUN)
    parser.add_argument("--epochs", type=int, default=50)
    args = parser.parse_args()
    output = args.output.resolve()
    if output.exists():
        parser.error("choose a new output directory")

    data = json.loads(POLICY_DATA.read_text(encoding="utf-8"))
    with TemporaryDirectory(prefix="vivi-policy-data-") as temporary:
        directory = Path(temporary)
        router_path, counts = prepare(data, directory)
        subprocess.run(
            [sys.executable, str(ROOT / "train.py"), "--conditioned", "--output", str(output),
             "--train", str(directory / "train.jsonl"), "--validation", str(directory / "validation.jsonl"),
             "--test", str(directory / "test.jsonl"), "--epochs", str(args.epochs),
             "--batch-size", "16", "--patience", "14"],
            check=True,
        )
        subprocess.run(
            [sys.executable, str(ROOT / "router.py"), "--data", str(router_path), "--output", str(output / "router.pt")],
            check=True,
        )

    torch.set_num_threads(2)
    report = evaluate(StayPolicyChat(output), data)
    write_json(output / "policy-evaluation.json", {"generator_examples": counts, **report})


if __name__ == "__main__":
    main()
