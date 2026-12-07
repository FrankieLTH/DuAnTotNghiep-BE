import argparse
import json
from pathlib import Path

import torch

from model import generate_reply, load_run


def main():
    parser = argparse.ArgumentParser(description="Generate a Vivi response from the saved local model")
    parser.add_argument("--run", type=Path, default=Path(__file__).resolve().parent / "runs" / "cpu-pilot")
    parser.add_argument("--scenario", required=True)
    parser.add_argument("--task", required=True)
    parser.add_argument("--message", required=True)
    parser.add_argument("--context", type=Path, help="UTF-8 JSON object with facts and missing lists")
    args = parser.parse_args()
    context = json.loads(args.context.read_text(encoding="utf-8")) if args.context else {}
    context.update(task=args.task, message=args.message)
    torch.set_num_threads(2)
    model, tokenizer, config = load_run(args.run)
    text, completed = generate_reply(model, tokenizer, config, args.scenario, context)
    print(json.dumps({"text": text, "completed": completed}, ensure_ascii=False))


if __name__ == "__main__":
    main()
