# ============================================================================
# [VIVI-LOCKED] Khu vực code thuộc về AI Vivi (xem docs/VIVI-PLAN.md).
# KHÔNG chỉnh sửa, xóa hoặc sử dụng nếu không làm theo VIVI-PLAN.md.
# ============================================================================

import argparse
import hashlib
import json
import statistics
import sys
import time
import unicodedata
from collections import Counter
from difflib import SequenceMatcher
from pathlib import Path

import tokenizers
import torch
from torch import nn
from torch.nn.utils.rnn import pad_sequence

from model import (
    BOS, EOS, PAD, REFERENCE, ViviModel, conditioning_inputs, generate_reply, load_run,
    serialize_input, train_tokenizer,
)


ROOT = Path(__file__).resolve().parent


def read_rows(path):
    rows = []
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        try:
            row = json.loads(line)
            fields = row["input"]
            texts = (row["group_id"], row["scenario"], row["target"], fields["task"], fields["message"])
            if not all(isinstance(text, str) and text.strip() for text in texts):
                raise ValueError("empty or invalid text field")
            if not isinstance(fields.get("facts", {}), dict):
                raise ValueError("facts must be an object")
            missing = fields.get("missing", [])
            if not isinstance(missing, list) or not all(isinstance(key, str) for key in missing):
                raise ValueError("missing must be a list of strings")
            references = set(REFERENCE.findall(row["target"]))
            if references - fields.get("facts", {}).keys():
                raise ValueError("target refers to missing facts")
        except (KeyError, TypeError, ValueError) as error:
            raise ValueError(f"{path}:{number}: {error}") from error
        rows.append(row)
    if not rows:
        raise ValueError(f"Empty split: {path}")
    return rows


def check_split_isolation(splits):
    seen_groups = {}
    seen_messages = {}
    for name, rows in splits.items():
        for row in rows:
            group = row["group_id"]
            message = " ".join(unicodedata.normalize("NFC", row["input"]["message"]).casefold().split())
            if group in seen_groups and seen_groups[group] != name:
                raise ValueError(f"Group {group} crosses {seen_groups[group]} and {name}")
            if message in seen_messages:
                raise ValueError(f"Duplicate input message in {seen_messages[message]} and {name}: {message}")
            seen_groups[group] = name
            seen_messages[message] = name


def encode_rows(rows, tokenizer, config):
    bos, eos = (tokenizer.token_to_id(token) for token in (BOS, EOS))
    encoded = []
    for row in rows:
        source = tokenizer.encode(serialize_input(row["scenario"], row["input"])).ids + [eos]
        target = tokenizer.encode(row["target"]).ids + [eos]
        if len(source) > config["max_input_tokens"] or len(target) > config["max_output_tokens"]:
            raise ValueError(f"Token limit exceeded by {row['group_id']}")
        scenario_id, references = conditioning_inputs(config, row["scenario"], row["input"])
        encoded.append((torch.tensor(source), torch.tensor([bos, *target[:-1]]), torch.tensor(target),
                        scenario_id, references))
    return encoded


def batches(encoded, indices, batch_size, padding_id, device=None):
    for start in range(0, len(indices), batch_size):
        sources, inputs, targets, scenarios, references = zip(
            *(encoded[index] for index in indices[start:start + batch_size])
        )
        batch = (
            pad_sequence(sources, batch_first=True, padding_value=padding_id),
            torch.tensor([len(source) for source in sources]),
            pad_sequence(inputs, batch_first=True, padding_value=padding_id),
            pad_sequence(targets, batch_first=True, padding_value=padding_id),
            torch.tensor(scenarios),
            torch.tensor(references, dtype=torch.float32),
        )
        yield tuple(tensor if index == 1 else tensor.to(device) for index, tensor in enumerate(batch))


@torch.no_grad()
def validation_loss(model, encoded, batch_size, padding_id, criterion):
    model.eval()
    loss, count = 0.0, 0
    for source, lengths, decoder_input, target, scenarios, references in batches(
        encoded, list(range(len(encoded))), batch_size, padding_id, next(model.parameters()).device
    ):
        prediction = model(source, lengths, decoder_input, scenarios, references)
        loss += criterion(prediction.flatten(0, 1), target.flatten()).item()
        count += target.ne(padding_id).sum().item()
    return loss / count


def train(model, encoded, validation, args, padding_id, output):
    criterion = nn.CrossEntropyLoss(ignore_index=padding_id, reduction="sum")
    optimizer = torch.optim.AdamW(model.parameters(), lr=0.003)
    generator = torch.Generator().manual_seed(args.seed)
    best_loss, best_epoch = float("inf"), 0
    history = []
    for epoch in range(1, args.epochs + 1):
        started = time.perf_counter()
        model.train()
        running_loss, running_count = 0.0, 0
        indices = torch.randperm(len(encoded), generator=generator).tolist()
        for source, lengths, decoder_input, target, scenarios, references in batches(
            encoded, indices, args.batch_size, padding_id, args.device
        ):
            optimizer.zero_grad(set_to_none=True)
            prediction = model(source, lengths, decoder_input, scenarios, references)
            loss = criterion(prediction.flatten(0, 1), target.flatten())
            count = target.ne(padding_id).sum().item()
            (loss / count).backward()
            nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
            running_loss += loss.item()
            running_count += count
        val_loss = validation_loss(model, validation, args.batch_size, padding_id, criterion)
        saved = val_loss < best_loss
        if saved:
            best_loss, best_epoch = val_loss, epoch
            torch.save(model.state_dict(), output / "model.pt")
        result = {
            "epoch": epoch,
            "train_loss": round(running_loss / running_count, 4),
            "validation_loss": round(val_loss, 4),
            "seconds": round(time.perf_counter() - started, 4),
        }
        history.append(result)
        if epoch == 1 or epoch % 10 == 0:
            print(f"Epoch {epoch:>3} | train {result['train_loss']:.4f} | val {val_loss:.4f}", flush=True)
        if epoch - best_epoch >= args.patience:
            break
    return history, best_epoch


def normalized(text):
    return " ".join(unicodedata.normalize("NFC", text).casefold().split())


def evaluate(model, tokenizer, config, rows):
    results = []
    for row in rows:
        started = time.perf_counter()
        text, completed = generate_reply(model, tokenizer, config, row["scenario"], row["input"])
        duration = time.perf_counter() - started
        target = row["target"]
        required = sorted(REFERENCE.findall(target))
        generated = sorted(REFERENCE.findall(text))
        results.append({
            "group_id": row["group_id"],
            "task": row["input"]["task"],
            "scenario": row["scenario"],
            "message": row["input"]["message"],
            "target": target,
            "generated": text,
            "completed": completed,
            "exact_text": normalized(text) == normalized(target),
            "string_similarity": round(SequenceMatcher(None, normalized(target), normalized(text)).ratio(), 4),
            "expected_references": required,
            "generated_references": generated,
            "unsupported_references": sorted(set(generated) - row["input"].get("facts", {}).keys()),
            "seconds": round(duration, 4),
        })
    return results


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description="Train and evaluate Vivi from random weights")
    for name, filename in (("train", "seed.jsonl"), ("validation", "validation.jsonl"), ("test", "test.jsonl")):
        parser.add_argument(f"--{name}", type=Path, default=ROOT / "data" / filename)
    parser.add_argument("--output", type=Path, default=ROOT / "runs" / "cpu-pilot")
    parser.add_argument("--epochs", type=int, default=120)
    parser.add_argument("--patience", type=int, default=24)
    parser.add_argument("--batch-size", type=int, default=8)
    parser.add_argument("--threads", type=int, default=2)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--device", choices=("cpu", "cuda"), default="cpu")
    parser.add_argument("--conditioned", action="store_true",
                        help="Feed learned scenario embeddings and available fact slots to the decoder")
    args = parser.parse_args()
    if min(args.epochs, args.patience, args.batch_size, args.threads) < 1:
        parser.error("epochs, patience, batch-size and threads must be positive")
    if args.device == "cuda" and not torch.cuda.is_available():
        parser.error("CUDA is unavailable in this Python environment")

    paths = {name: getattr(args, name) for name in ("train", "validation", "test")}
    splits = {name: read_rows(path) for name, path in paths.items()}
    check_split_isolation(splits)
    args.output.mkdir(parents=True, exist_ok=False)
    torch.set_num_threads(args.threads)
    torch.manual_seed(args.seed)
    tokenizer = train_tokenizer(splits["train"], vocab_size=896)
    padding_id = tokenizer.token_to_id(PAD)
    config = {
        "architecture": "GRU encoder-decoder with attention",
        "model": {"vocab_size": tokenizer.get_vocab_size(), "padding_id": padding_id,
                  "embedding_size": 64, "hidden_size": 96},
        "max_input_tokens": 220,
        "max_output_tokens": 128,
    }
    if args.conditioned:
        config["scenario_ids"] = {
            scenario: index for index, scenario in enumerate(sorted({row["scenario"] for row in splits["train"]}), 1)
        }
        config["reference_keys"] = sorted({
            key for row in splits["train"] for key in REFERENCE.findall(row["target"])
        })
        config["model"].update(scenario_count=len(config["scenario_ids"]) + 1,
                               reference_count=len(config["reference_keys"]))
    tokenizer.save(str(args.output / "tokenizer.json"))
    write_json(args.output / "config.json", config)
    train_rows = encode_rows(splits["train"], tokenizer, config)
    val_rows = encode_rows(splits["validation"], tokenizer, config)
    model = ViviModel(**config["model"]).to(args.device)
    started = time.perf_counter()
    history, best_epoch = train(model, train_rows, val_rows, args, padding_id, args.output)
    training_seconds = time.perf_counter() - started
    model, tokenizer, config = load_run(args.output)
    results = evaluate(model, tokenizer, config, splits["test"])
    cases_with_refs = [row for row in results if row["expected_references"]]
    metrics = {
        "device": args.device,
        "evaluation_device": str(next(model.parameters()).device),
        "seed": args.seed,
        "threads": args.threads,
        "batch_size": args.batch_size,
        "parameters": sum(parameter.numel() for parameter in model.parameters()),
        "versions": {"python": sys.version.split()[0], "torch": torch.__version__, "tokenizers": tokenizers.__version__},
        "splits": {
            name: {"rows": len(rows), "tasks": dict(Counter(row["input"]["task"] for row in rows)),
                   "sha256": hashlib.sha256(paths[name].read_bytes()).hexdigest()}
            for name, rows in splits.items()
        },
        "best_epoch": best_epoch,
        "epochs_run": len(history),
        "epoch_seconds_median": round(statistics.median(row["seconds"] for row in history), 4),
        "training_seconds": round(training_seconds, 3),
        "best_validation_loss": history[best_epoch - 1]["validation_loss"],
        "test": {
            "rows": len(results),
            "completed": sum(row["completed"] for row in results),
            "exact_text": sum(row["exact_text"] for row in results),
            "mean_string_similarity": round(statistics.mean(row["string_similarity"] for row in results), 4),
            "cases_requiring_references": len(cases_with_refs),
            "exact_references_when_required": sum(row["expected_references"] == row["generated_references"]
                                                  for row in cases_with_refs),
            "with_unsupported_references": sum(bool(row["unsupported_references"]) for row in results),
            "seconds_median": round(statistics.median(row["seconds"] for row in results), 4),
        },
    }
    write_json(args.output / "history.json", history)
    write_json(args.output / "test-predictions.json", results)
    write_json(args.output / "metrics.json", metrics)
    print(json.dumps(metrics, ensure_ascii=False, indent=2), flush=True)


if __name__ == "__main__":
    main()
