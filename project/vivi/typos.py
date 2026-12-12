import argparse
import json
import random
import re
import unicodedata
from pathlib import Path

from train import read_rows


def fold_vietnamese(text):
    decomposed = unicodedata.normalize("NFD", text.casefold())
    return "".join(c for c in decomposed if not unicodedata.combining(c)).replace("đ", "d")


def normalize_message(text):
    words = re.findall(r"[a-z0-9]+", fold_vietnamese(text))
    abbreviations = {"ko": "khong", "hok": "khong", "kh": "khong", "dc": "duoc",
                     "mk": "minh", "m": "minh", "vs": "voi", "bn": "bao nhieu"}
    return " ".join(abbreviations.get(word, word) for word in words)


def corrupt_message(text, rng):
    if rng.random() < 0.65:
        text = fold_vietnamese(text)
    if rng.random() < 0.25:
        text = re.sub(r"\bkhông\b|\bkhong\b", "ko", text, flags=re.IGNORECASE)
    words = list(re.finditer(r"[^\W\d_]{3,}", text, re.UNICODE))
    if not words:
        return text
    word = rng.choice(words)
    position = rng.randrange(word.start() + 1, word.end() - 1)
    edit = rng.randrange(4)
    if edit == 0:
        return text[:position] + text[position + 1:]
    if edit == 1:
        return text[:position] + text[position] + text[position:]
    if edit == 2:
        return text[:position] + text[position + 1] + text[position] + text[position + 2:]
    return text[:position] + ("n" if text[position].lower() != "n" else "m") + text[position + 1:]


def expanded_with_typos(rows, seed=197):
    result = list(rows)
    seen = {row["input"]["message"].casefold() for row in rows}
    rng = random.Random(seed)
    for row in rows:
        changed = corrupt_message(row["input"]["message"], rng)
        if changed.casefold() in seen:
            continue
        seen.add(changed.casefold())
        result.append({**row, "input": {**row["input"], "message": changed}})
    return result


def main():
    parser = argparse.ArgumentParser(description="Add controlled Vietnamese input typos to Vivi's training pairs")
    parser.add_argument("--input", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    rows = expanded_with_typos(read_rows(args.input))
    with args.output.open("x", encoding="utf-8", newline="\n") as output:
        for row in rows:
            output.write(json.dumps(row, ensure_ascii=False) + "\n")
    print(f"Training pairs: {len(rows)}")


if __name__ == "__main__":
    main()
