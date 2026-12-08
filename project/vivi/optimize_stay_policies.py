# [VIVI-LOCKED] Các vòng huấn luyện và kiểm thử nội quy nhiều chủ đề.

import argparse
import json
import random
import shutil
import subprocess
import sys
import time
from collections import Counter
from itertools import product
from pathlib import Path
from tempfile import TemporaryDirectory

import torch
from torch import nn

from policy_router import policy_classifier
from router import feature_vector
from stay_policies import (
    BASELINE_POLICY_RUN, CLARIFY, EXPANSION_DATA, POLICY_DATA, ROOT, StayPolicyChat, comparable,
    combine_policy_scores, eligible_policy_topics, general_policy_question, policy_fields, policy_views,
    select_policy_topics,
)
from train import write_json
from train_stay_policies import write_jsonl
from typos import corrupt_message, expanded_with_typos, normalize_message


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def policy_sets(original, expansion):
    old = {**original["topics"], "unrelated": original["unrelated"]}
    answers = {topic: details["answer"] for topic, details in original["topics"].items()}
    answers[CLARIFY] = expansion["clarification"]
    classes = sorted(answers)
    singles = [
        ([topic], message)
        for topic, messages in expansion["additions"].items()
        for message in messages
    ]
    additions = singles + expansion["mixed_train"] + [([], message) for message in expansion["unrelated_train"]]
    base = {
        split: [
            ([] if topic == "unrelated" else [topic], message)
            for topic, details in old.items()
            for message in details[split]
        ]
        for split in ("train", "validation", "test")
    }
    train = base["train"] + additions
    dev = base["validation"] + expansion["development"]
    holdout = base["test"] + expansion["test"]
    seen = {normalize_message(message): "train" for _, message in train}
    for split, rows in (("development", dev), ("test", holdout)):
        for _, message in rows:
            normalized = normalize_message(message)
            if normalized in seen:
                raise ValueError(f"{split} overlaps with {seen[normalized]}: {message}")
            seen[normalized] = split

    seed = random.Random(183)
    augmented = {}
    held_out = {normalize_message(message) for _, message in dev + holdout}
    for topics, message in train:
        for variant in [message, *(corrupt_message(message, seed) for _ in range(4))]:
            normalized = normalize_message(variant)
            if normalized in held_out:
                continue
            label = tuple(sorted(topics))
            if normalized in augmented and augmented[normalized][0] != label:
                raise ValueError(f"Inconsistent training labels: {variant}")
            augmented[normalized] = (label, variant)
    return answers, classes, list(augmented.values()), dev, holdout, base, singles


def generator_rows(name, samples, answers):
    return [
        {
            "group_id": f"expanded-policy-{name}-{topics[0]}",
            "scenario": topics[0], "input": policy_fields(question), "target": answers[topics[0]],
        }
        for topics, question in samples if len(topics) == 1
    ]


def train_generator(args, base, singles, dev, holdout, answers, directory):
    if args.reuse_generator:
        args.output.mkdir(parents=True, exist_ok=False)
        for name in ("model.pt", "config.json", "tokenizer.json", "metrics.json"):
            shutil.copyfile(args.reuse_generator / name, args.output / name)
        return

    rows = expanded_with_typos(generator_rows("train", base["train"] + singles, answers))
    write_jsonl(directory / "train.jsonl", rows)
    write_jsonl(directory / "validation.jsonl", generator_rows("val", dev, answers))
    write_jsonl(directory / "test.jsonl", generator_rows("test", holdout, answers))
    subprocess.run(
        [sys.executable, str(ROOT / "train.py"), "--conditioned", "--output", str(args.output),
         "--train", str(directory / "train.jsonl"), "--validation", str(directory / "validation.jsonl"),
         "--test", str(directory / "test.jsonl"), "--epochs", str(args.generator_epochs),
         "--batch-size", "16", "--patience", "14", "--device", args.device],
        check=True,
    )


def tune(dev, labels, probabilities, views_by_row):
    rows, offset = [], 0
    for (topics, message), views in zip(dev, views_by_row):
        end = offset + len(views)
        eligible = eligible_policy_topics(message)
        scores = combine_policy_scores(labels, probabilities[offset:end], views)
        rows.append((set(topics), eligible, scores, general_policy_question(message, eligible)))
        offset = end
    best = None
    for threshold, ungated in product((.45, .5, .55, .6, .65, .7), (.78, .86, .94, 1.01)):
        exact = extra = 0
        for expected, eligible, scores, general in rows:
            actual = set(select_policy_topics(scores, eligible, threshold, ungated, general))
            exact += actual == expected
            extra += len(actual - expected)
        score = (exact, -extra, threshold, ungated)
        if best is None or score > best:
            best = score
    return best


def train_router(args, rows, dev, labels):
    torch.set_num_threads(2)
    torch.manual_seed(args.seed)
    order_generator = torch.Generator().manual_seed(args.seed)
    device = torch.device(args.device)
    x = torch.stack([feature_vector(message) for _, message in rows]).to(device)
    y = torch.tensor([[float(label in topics) for label in labels] for topics, _ in rows], device=device)
    views = [policy_views(message) for _, message in dev]
    development_x = torch.stack([feature_vector(message) for variants in views for message, _ in variants]).to(device)
    model = policy_classifier(len(labels), args.hidden_size).to(device)
    positives = y.sum(dim=0)
    weight = ((len(y) - positives) / positives.clamp_min(1)).clamp(1, 3)
    criterion = nn.BCEWithLogitsLoss(pos_weight=weight)
    optimizer = torch.optim.AdamW(model.parameters(), lr=.008)
    best_rank, best_weights = None, None
    history = []
    started = time.perf_counter()
    for epoch in range(1, args.router_epochs + 1):
        model.train()
        for indices in torch.randperm(len(rows), generator=order_generator).to(device).split(64):
            optimizer.zero_grad(set_to_none=True)
            loss = criterion(model(x[indices]), y[indices])
            loss.backward()
            optimizer.step()
        if epoch % 10 and epoch != args.router_epochs:
            continue
        model.eval()
        with torch.inference_mode():
            exact, negative_extras, threshold, ungated = tune(dev, labels, model(development_x).sigmoid().tolist(), views)
        history.append({"epoch": epoch, "correct": exact, "extra_topics": -negative_extras,
                        "threshold": threshold, "ungated_threshold": ungated})
        rank = (exact, negative_extras)
        if best_rank is None or rank > best_rank:
            best_rank = rank
            best_weights = {name: value.detach().cpu().clone() for name, value in model.state_dict().items()}
            best = history[-1]
    elapsed = time.perf_counter() - started
    torch.save({
        "labels": labels, "hidden_size": args.hidden_size, "state_dict": best_weights,
        "threshold": best["threshold"], "ungated_threshold": best["ungated_threshold"],
    }, args.output / "policy-router.pt")
    return {"device": args.device, "samples": len(rows), "seed": args.seed, "hidden_size": args.hidden_size,
            "seconds": round(elapsed, 3), "selected_epoch": best["epoch"], "rounds": history}


def measure(chat, rows, answers):
    results = []
    for expected, message in rows:
        reply = chat.reply(message)
        actual = reply.get("topics", [reply["scenario"]]) if reply else []
        text = reply["text"] if reply else ""
        accepted = "\n\n".join(answers[topic] for topic in actual)
        passed = set(actual) == set(expected) and comparable(text) == comparable(accepted)
        kind = "outside" if not expected else "clarify" if expected == [CLARIFY] else "mixed" if len(expected) > 1 else "single"
        results.append({"question": message, "expected": expected, "actual": actual,
                        "reply": text, "source": reply["source"] if reply else "default_chat",
                        "kind": kind, "passed": passed})
    return {
        "total": len(results), "passed": sum(row["passed"] for row in results),
        "by_kind": {
            kind: {"passed": sum(row["passed"] for row in results if row["kind"] == kind), "total": total}
            for kind, total in Counter(row["kind"] for row in results).items()
        },
        "sources": dict(Counter(row["source"] for row in results if row["passed"])), "cases": results,
    }


def check_legacy_chat(old, new, original):
    questions = [message for split in original["unrelated"].values() for message in split]
    router_training = read_json(ROOT / "data" / "router-train.json")
    questions.extend(message for examples in router_training.values() for message in examples)
    for filename in ("typo-test.jsonl", "typo-verification.jsonl"):
        for line in (ROOT / "data" / filename).read_text(encoding="utf-8").splitlines():
            row = json.loads(line)
            questions.extend((row["clean"], row["typo"]))
    changed = [
        message for message in questions
        if old.reply(message) != new.reply(message)
    ]
    print(f"legacy routing: {len(questions) - len(changed)}/{len(questions)} unchanged", flush=True)
    return {"total": len(questions), "passed": len(questions) - len(changed), "changed": changed}


def main():
    parser = argparse.ArgumentParser(description="Train and measure multiple-topic stay policy routing")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--device", choices=("cpu", "cuda"), default="cpu")
    parser.add_argument("--generator-epochs", type=int, default=50)
    parser.add_argument("--router-epochs", type=int, default=80)
    parser.add_argument("--reuse-generator", type=Path)
    parser.add_argument("--hidden-size", type=int, default=0)
    parser.add_argument("--seed", type=int, default=183)
    args = parser.parse_args()
    args.output = args.output.resolve()
    if args.output.exists():
        parser.error("choose a fresh output directory")
    if args.device == "cuda" and not torch.cuda.is_available():
        parser.error("CUDA is unavailable")
    if min(args.generator_epochs, args.router_epochs) < 1 or args.hidden_size < 0:
        parser.error("epochs must be positive and hidden-size must be non-negative")
    original = read_json(POLICY_DATA)
    expansion = read_json(EXPANSION_DATA)
    answers, labels, rows, dev, holdout, base, singles = policy_sets(original, expansion)
    with TemporaryDirectory(prefix="be-bong-policy-") as temporary:
        train_generator(args, base, singles, dev, holdout, answers, Path(temporary))
    history = train_router(args, rows, dev, labels)
    chat = StayPolicyChat(args.output)
    old = StayPolicyChat(BASELINE_POLICY_RUN)
    report = {"router": history}
    for name, samples in (("development", dev), ("test", holdout)):
        before, after = measure(old, samples, answers), measure(chat, samples, answers)
        report[name] = {"baseline": before, "candidate": after}
        print(f"{name}: {before['passed']}/{before['total']} -> {after['passed']}/{after['total']}", flush=True)
    report["legacy"] = check_legacy_chat(old, chat, original)
    write_json(args.output / "policy-evaluation.json", report)


if __name__ == "__main__":
    main()
