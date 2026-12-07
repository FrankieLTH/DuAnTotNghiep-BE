import argparse
import hashlib
import json
from pathlib import Path

import torch

from model import load_run
from train import ROOT, check_split_isolation, evaluate, read_rows, write_json


CRITERIA = ("right_task", "understandable", "grounded", "appropriate_clarification")


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def score_review(report, review):
    for key in ("data_sha256", "model_sha256"):
        if report[key] != review[key]:
            raise ValueError(f"The review does not match this evaluation: {key}")
    reviewed = {row["group_id"]: row for row in review["rows"]}
    predicted = {row["group_id"]: row for row in report["predictions"]}
    if len(reviewed) != len(review["rows"]) or set(reviewed) != set(predicted):
        raise ValueError("Review must cover each evaluation group exactly once")
    criteria_totals = dict.fromkeys(CRITERIA, 0)
    passed = 0
    for group_id, judgement in reviewed.items():
        current = predicted[group_id]
        if judgement["generated"] != current["generated"]:
            raise ValueError(f"Reviewed response changed for {group_id}")
        flags = [judgement[key] for key in CRITERIA]
        if any(type(flag) is not bool for flag in flags):
            raise ValueError(f"Use boolean criterion results for {group_id}")
        if current["unsupported_references"] and judgement["grounded"]:
            raise ValueError(f"Unsupported references in a row marked grounded: {group_id}")
        if not all(flags) and not judgement.get("note", "").strip():
            raise ValueError(f"Failed criterion requires a note: {group_id}")
        passed += all(flags) and current["completed"]
        for key, flag in zip(CRITERIA, flags):
            criteria_totals[key] += flag
    total = len(predicted)
    return {
        "passed": passed,
        "total": total,
        "pass_rate": passed / total,
        "met_half": 2 * passed >= total,
        "criteria": criteria_totals,
    }


def main():
    parser = argparse.ArgumentParser(description="Evaluate a frozen Vivi checkpoint on an independent split")
    parser.add_argument("--run", type=Path, required=True)
    parser.add_argument("--train", type=Path, required=True)
    parser.add_argument("--validation", type=Path, default=ROOT / "data" / "validation.jsonl")
    parser.add_argument("--data", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--review", type=Path)
    args = parser.parse_args()
    run_metrics = json.loads((args.run / "metrics.json").read_text(encoding="utf-8"))
    for name in ("train", "validation"):
        if sha256(getattr(args, name)) != run_metrics["splits"][name]["sha256"]:
            parser.error(f"{name} split differs from the one used by this checkpoint")
    rows = read_rows(args.data)
    if len({row["group_id"] for row in rows}) != len(rows):
        parser.error("Independent evaluation requires a distinct group ID for each case")
    check_split_isolation({"train": read_rows(args.train), "validation": read_rows(args.validation), "evaluation": rows})
    if args.output.exists():
        parser.error("choose a fresh output path to preserve earlier evidence")
    torch.set_num_threads(2)
    model, tokenizer, config = load_run(args.run)
    report = {
        "data_sha256": sha256(args.data),
        "model_sha256": sha256(args.run / "model.pt"),
        "predictions": evaluate(model, tokenizer, config, rows),
    }
    if args.review:
        report["review_score"] = score_review(report, json.loads(args.review.read_text(encoding="utf-8")))
        print(json.dumps(report["review_score"], ensure_ascii=False, indent=2))
    write_json(args.output, report)
    print(f"Wrote {len(rows)} generated responses to {args.output}")


if __name__ == "__main__":
    main()
