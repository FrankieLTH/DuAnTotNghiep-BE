# [VIVI-LOCKED] Chuẩn bị và đánh giá dữ liệu ngoài phạm vi trên CPU hoặc CUDA.

import argparse
import json
import random
import shutil
import subprocess
import sys
import time
from pathlib import Path
from tempfile import TemporaryDirectory

import torch
from torch import nn

from optimize_stay_policies import read_json
from policy_router import policy_classifier
from router import feature_vector
from scope_router import APPROVED_REDIRECT, ROOT, SCOPE_SCENARIO, evidence, outside_probability, scope_fields, scope_text
from train import write_json
from train_stay_policies import write_jsonl
from typos import corrupt_message, expanded_with_typos


DATA = ROOT / "data"


def prepare(directory, multiclass):
    groups = read_json(DATA / "out-of-scope.json")
    boundaries = read_json(DATA / "scope-boundaries.json")
    if sum(map(len, groups.values())) != 300 or any(len(group) != 20 for group in groups.values()):
        raise ValueError("Expected 300 original questions, with 20 in each group")
    outside = {
        split: [message for group in groups.values() for message in group[start:end]]
        for split, start, end in (("train", 0, 14), ("validation", 14, 17), ("test", 17, 20))
    }
    known_site = read_json(DATA / "router-train.json")
    stay = read_json(DATA / "stay-policies.json")["topics"]
    expansion = read_json(DATA / "stay-policy-expansion.json")
    train_site = boundaries["site_train"] + [
        message for intent, messages in known_site.items() if intent != "ngoai_pham_vi"
        for message in messages
    ]
    train_site += [message for topic in stay.values() for message in topic["train"]]
    train_site += [message for messages in expansion["additions"].values() for message in messages]
    train_site += [message for _, message in expansion["mixed_train"]]
    evaluation = {
        "validation": [(message, True) for message in outside["validation"]]
        + [(message, False) for message in boundaries["website_validation"]],
        "test": [(message, True) for message in outside["test"]]
        + [(message, False) for message in boundaries["website_test"]],
        "challenge": [(message, True) for message in boundaries["outside_challenge"]],
    }

    extra = boundaries.get("outside_train", [])
    if any(topic not in groups for topic, _ in extra):
        raise ValueError("Extra training questions must belong to a known topic")
    seen = set(map(scope_text, outside["train"] + train_site + [message for _, message in extra]))
    for split, cases in evaluation.items():
        for message, _ in cases:
            key = scope_text(message)
            if key in seen:
                raise ValueError(f"Input overlap in {split}: {message}")
            seen.add(key)
    release = [scope_text(message) for _, message in read_json(DATA / "scope-release.json")]
    if len(set(release)) != len(release) or seen.intersection(release):
        raise ValueError("Release questions must remain separate from training and earlier tests")
    held_out = {scope_text(message) for cases in evaluation.values() for message, _ in cases}
    held_out.update(release)
    if multiclass:
        training = [(message, label) for label, group in groups.items() for message in group[:14]]
        training += [(message, label) for label, message in extra]
        training += [(message, "other") for message in known_site["ngoai_pham_vi"]]
        training += [(message, "website") for message in train_site]
    else:
        training = [(message, True) for message in outside["train"] + known_site["ngoai_pham_vi"]]
        training += [(message, True) for _, message in extra]
        training += [(message, False) for message in train_site]
    rng = random.Random(421)
    examples = {}
    for message, label in training:
        for variant in [message, *(corrupt_message(message, rng) for _ in range(3))]:
            key = scope_text(variant)
            if not key or key in held_out:
                continue
            if key in examples and examples[key] != label:
                raise ValueError(f"Conflicting scope labels: {variant}")
            examples[key] = label
    for split in ("train", "validation", "test"):
        rows = [
            {"group_id": f"scope-{split}", "scenario": SCOPE_SCENARIO,
             "input": scope_fields(message), "target": APPROVED_REDIRECT}
            for message in outside[split]
        ]
        if split == "train":
            rows = [row for row in expanded_with_typos(rows) if scope_text(row["input"]["message"]) not in held_out]
        write_jsonl(directory / f"{split}.jsonl", rows)
    return list(examples.items()), evaluation, {key: len(rows) for key, rows in outside.items()}


def train_generator(args, directory):
    if args.reuse_generator:
        args.output.mkdir(parents=True, exist_ok=False)
        for filename in ("model.pt", "config.json", "tokenizer.json", "metrics.json"):
            shutil.copyfile(args.reuse_generator / filename, args.output / filename)
        return
    subprocess.run(
        [sys.executable, str(ROOT / "train.py"), "--conditioned",
         "--train", str(directory / "train.jsonl"), "--validation", str(directory / "validation.jsonl"),
         "--test", str(directory / "test.jsonl"), "--output", str(args.output), "--epochs", "45",
         "--patience", "12", "--batch-size", "24", "--device", args.device],
        check=True,
    )


def select_threshold(scores, expected, context):
    results = []
    for threshold in (0.45, 0.50, 0.55, 0.60, 0.65, 0.70, 0.75, 0.80, 0.85, 0.90, 0.95):
        for cue_threshold in (0.12, 0.20, 0.30, 0.40, 0.50):
            predictions = [
                not protected and score >= (cue_threshold if external else threshold)
                for score, (protected, external) in zip(scores, context)
            ]
            correct = sum(prediction == outside for prediction, outside in zip(predictions, expected))
            false_redirects = sum(prediction and not outside for prediction, outside in zip(predictions, expected))
            results.append((-false_redirects, correct, threshold, cue_threshold))
    return max(results)


def train_classifier(args, training, validation):
    torch.set_num_threads(2)
    torch.manual_seed(args.seed)
    rng = torch.Generator().manual_seed(args.seed)
    device = torch.device(args.device)
    features = torch.stack([feature_vector(message) for message, _ in training]).to(device)
    labels = sorted({label for _, label in training}) if args.multiclass else []
    website_index = labels.index("website") if labels else None
    targets = (
        torch.tensor([labels.index(label) for _, label in training], device=device)
        if labels else torch.tensor([float(label) for _, label in training], device=device)
    )
    dev = torch.stack([feature_vector(scope_text(message)) for message, _ in validation]).to(device)
    expected = [label for _, label in validation]
    context = [evidence(message) for message, _ in validation]
    model = policy_classifier(len(labels) if labels else 1, args.hidden_size).to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=0.006)
    if labels:
        counts = targets.bincount(minlength=len(labels)).float()
        criterion = nn.CrossEntropyLoss(weight=(counts.mean() / counts).sqrt())
    else:
        criterion = nn.BCEWithLogitsLoss()
    best, history = None, []
    started = time.perf_counter()
    for epoch in range(1, args.epochs + 1):
        model.train()
        for indices in torch.randperm(len(training), generator=rng).to(device).split(64):
            optimizer.zero_grad(set_to_none=True)
            prediction = model(features[indices])
            loss = criterion(prediction if labels else prediction.flatten(), targets[indices])
            loss.backward()
            optimizer.step()
        if epoch % 10 and epoch != args.epochs:
            continue
        model.eval()
        with torch.inference_mode():
            false_redirects, correct, threshold, cue_threshold = select_threshold(
                outside_probability(model(dev), website_index).tolist(), expected, context,
            )
        history.append({"epoch": epoch, "correct": correct, "false_redirects": -false_redirects,
                        "threshold": threshold, "evidence_threshold": cue_threshold})
        rank = (false_redirects, correct)
        if best is None or rank > best:
            best = rank
            selected = history[-1]
            weights = {name: value.detach().cpu().clone() for name, value in model.state_dict().items()}
    torch.save({
        "hidden_size": args.hidden_size, "threshold": selected["threshold"],
        "evidence_threshold": selected["evidence_threshold"], "state_dict": weights, "labels": labels,
    }, args.output / "scope-router.pt")
    return {"device": args.device, "examples": len(training), "seconds": round(time.perf_counter() - started, 3),
            "hidden_size": args.hidden_size, "multiclass": args.multiclass, "selected": selected, "rounds": history}


def evaluate(chat, cases):
    results = []
    for message, expected in cases:
        reply = chat.reply(message)
        outside = reply["intent"] == "ngoai_pham_vi" and reply["scenario"] == SCOPE_SCENARIO
        results.append({"question": message, "expected_outside": expected, "outside": outside,
                        "routing": reply.get("routing"), "source": reply["source"], "text": reply["text"],
                        "passed": outside == expected})
    return {
        "total": len(results), "passed": sum(row["passed"] for row in results),
        "outside_total": sum(row["expected_outside"] for row in results),
        "outside_recognized": sum(row["expected_outside"] and row["outside"] for row in results),
        "false_redirects": sum(not row["expected_outside"] and row["outside"] for row in results),
        "new_model_answers": sum(row["routing"] == "scope_classifier" and row["source"] == "model" for row in results),
        "cases": results,
    }


def main():
    parser = argparse.ArgumentParser(description="Train Vietnamese out-of-scope questions for bé Bông")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--reuse-generator", type=Path)
    parser.add_argument("--device", choices=("cpu", "cuda"), default="cpu")
    parser.add_argument("--hidden-size", type=int, default=0)
    parser.add_argument("--multiclass", action="store_true")
    parser.add_argument("--epochs", type=int, default=80)
    parser.add_argument("--seed", type=int, default=421)
    args = parser.parse_args()
    args.output = args.output.resolve()
    if args.output.exists() or args.epochs < 1 or args.hidden_size < 0:
        parser.error("choose a fresh output directory and valid training settings")
    if args.device == "cuda" and not torch.cuda.is_available():
        parser.error("CUDA is unavailable")
    with TemporaryDirectory(prefix="be-bong-scope-") as path:
        directory = Path(path)
        training, evaluation, counts = prepare(directory, args.multiclass)
        train_generator(args, directory)
    classifier = train_classifier(args, training, evaluation["validation"])
    from chat import ViviChat
    from stay_policies import installed_policy_run
    main_run = ROOT / "runs" / "round-3-typos"
    router = ROOT / "runs" / "typo-router.pt"
    old = ViviChat(main_run, router, installed_policy_run())
    new = ViviChat(main_run, router, installed_policy_run(), args.output)
    report = {"original_questions": counts, "classifier": classifier}
    for name, cases in evaluation.items():
        baseline, candidate = evaluate(old, cases), evaluate(new, cases)
        report[name] = {"baseline": baseline, "candidate": candidate}
        print(f"{name}: {baseline['passed']}/{baseline['total']} -> {candidate['passed']}/{candidate['total']}, "
              f"{candidate['false_redirects']} false redirects, {candidate['new_model_answers']} new model answers", flush=True)
    write_json(args.output / "scope-evaluation.json", report)


if __name__ == "__main__":
    main()
