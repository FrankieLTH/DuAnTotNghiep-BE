import argparse
import hashlib
import json
from collections import Counter
from pathlib import Path

import torch

from chat import ROOT, ViviChat
from router import training_examples
from train import read_rows
from typos import normalize_message


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def result_matches(result, expect, canonical_creator):
    if (result["intent"], result["scenario"]) != (expect["intent"], expect["scenario"]):
        return False
    if expect.get("exact") == "creator":
        return result["text"] == canonical_creator and result["source"] == "fixed"
    text = normalize_message(result["text"])
    if expect.get("exact") == "pin":
        return all(part in text for part in ("ma pin", "chi tiet don", "xac thuc"))
    if expect["intent"] in {"hoi_du_lich", "tim_phong"} and any(
        part in text for part in ("tra cuu don", "chi tiet don")
    ):
        return False
    return all(any(candidate in text for candidate in alternatives)
               for alternatives in expect["mentions"])


def main():
    parser = argparse.ArgumentParser(description="Compare clean and typo inputs for a frozen Vivi pipeline")
    parser.add_argument("--run", type=Path, default=ROOT / "runs" / "round-3-typos")
    parser.add_argument("--router", type=Path, default=ROOT / "runs" / "typo-router.pt")
    parser.add_argument("--data", type=Path, default=ROOT / "data" / "typo-test.jsonl")
    parser.add_argument("--generator-train", type=Path, default=ROOT / "runs" / "train-with-typos.jsonl")
    parser.add_argument("--router-train", type=Path, default=ROOT / "data" / "router-train.json")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.output.exists():
        parser.error("choose a fresh output file")
    run_data = json.loads((args.run / "metrics.json").read_text(encoding="utf-8"))
    router_data = torch.load(args.router, map_location="cpu", weights_only=True)
    if sha256(args.generator_train) != run_data["splits"]["train"]["sha256"]:
        parser.error("generator training data does not match the checkpoint")
    if sha256(args.router_train) != router_data["training_sha256"]:
        parser.error("router training data does not match the checkpoint")
    rows = [json.loads(line) for line in args.data.read_text(encoding="utf-8").splitlines()]
    assert rows and len({row["id"] for row in rows}) == len(rows)
    seen = {normalize_message(row["input"]["message"]) for row in read_rows(args.generator_train)}
    examples = json.loads(args.router_train.read_text(encoding="utf-8"))
    seen.update(normalize_message(message) for message, _ in training_examples(examples))
    for row in rows:
        for variant in ("clean", "typo"):
            if normalize_message(row[variant]) in seen:
                parser.error(f"evaluation overlaps training for case {row['id']} ({variant})")
    canonical_creator = next(row["target"] for row in read_rows(ROOT / "data" / "seed.jsonl")
                             if row["scenario"] == "identify_creator")
    torch.set_num_threads(2)
    chat = ViviChat(args.run, args.router)
    results = []
    for row in rows:
        case = dict(row)
        for variant in ("clean", "typo"):
            result = chat.reply(row[variant])
            result["pass"] = result_matches(result, row["expect"], canonical_creator)
            case[f"{variant}_result"] = result
        results.append(case)
    summary = {
        variant: {
            "passed": sum(row[f"{variant}_result"]["pass"] for row in results),
            "total": len(rows),
            "pass_sources": dict(Counter(row[f"{variant}_result"]["source"] for row in results
                                        if row[f"{variant}_result"]["pass"])),
        }
        for variant in ("clean", "typo")
    }
    report = {
        "evaluation_sha256": sha256(args.data),
        "generator_sha256": sha256(args.run / "model.pt"),
        "router_sha256": sha256(args.router),
        "summary": summary,
        "results": results,
    }
    with args.output.open("x", encoding="utf-8", newline="\n") as output:
        output.write(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
