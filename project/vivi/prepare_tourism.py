"""Prepare a local OSM extract and place-held-out Vietnamese training pairs."""

import argparse
import json
from itertools import cycle
from pathlib import Path
from zipfile import ZipFile

from tourism import DATA, RESPONSES, read_places, response_fields
from train import check_split_isolation
from typos import expanded_with_typos, fold_vietnamese


QUESTIONS = {
    "description": (
        "{p} có gì hay?", "Ghé {p} thì xem gì?", "Giới thiệu {p} giúp mình.", "{p} là gì vậy?",
        "Mình có nên ghé {p} không?", "Tới {p} có gì chơi?", "Có gì để tham quan ở {p}?",
        "Điểm nổi bật ở {p} là gì?", "Đi chơi {p} thì có trải nghiệm gì?", "Đến {p} làm gì?",
        "Ở {p} có cảnh gì đẹp?", "Nói sơ cho mình {p} có gì đặc biệt.",
    ),
    "address": (
        "{p} nằm ở đâu?", "Cho mình địa chỉ {p} nhé.", "{p} ở đường nào vậy?",
        "Bạn biết vị trí {p} không?", "Mình tìm {p} ở đâu?", "Địa chỉ của {p} là gì?",
        "Tới đường nào để ghé {p}?", "Mình muốn xem vị trí của {p}.",
        "{p} ở chỗ nào tại Vũng Tàu?", "Chỗ {p} nằm ở khu nào?",
        "Cho hỏi {p} ở đâu ha?", "Ghé {p} thì mình tìm ở chỗ nào?",
    ),
    "hours": (
        "{p} mở cửa lúc mấy giờ?", "{p} đóng cửa giờ nào?", "Cho mình hỏi giờ mở cửa {p}.",
        "Giờ tham quan {p} là mấy giờ?", "Lịch mở cửa của {p} thế nào?",
        "{p} có nghỉ trưa không?", "{p} mở cửa tới mấy giờ vậy?", "{p} có mở cửa buổi tối không?",
        "Khi nào {p} bắt đầu mở cửa?", "Mình cần giờ hoạt động ở {p}.",
        "Mấy giờ thì vào thăm {p} được?", "Cho mình xin khung giờ tham quan {p}.",
    ),
    "price": (
        "Vé vào {p} giá bao nhiêu?", "{p} có mất phí vào cổng không?", "Ghé {p} có tốn tiền không?",
        "Tham quan {p} có miễn phí không?", "Giá vé {p} là bao nhiêu vậy?",
        "Vào {p} có cần mua vé không?", "Hỏi giá tham quan {p} giúp mình.",
        "Vé vào cửa {p} khoảng mấy tiền?", "Ở {p} có thu phí vào cửa không?",
        "Cho mình xin giá vé ở {p}.", "Muốn ghé {p} thì phải trả tiền vé bao nhiêu?",
        "Đi xem {p} có vé vào cổng không?",
    ),
}

HELD_OUT_QUESTIONS = {
    "description": ("Ở {p} mình có thể trải nghiệm gì?", "Mình tò mò {p} có gì để xem."),
    "address": ("Muốn tới {p} thì tìm ở đâu nhỉ?", "Mình cần biết {p} nằm đâu."),
    "hours": ("Có thông tin giờ đón khách của {p} không?", "thoi gian mo cua {p} the nao"),
    "price": ("Mình phải trả bao nhiêu tiền vé khi ghé {p}?", "di {p} co thu tien vo cong ko"),
}


def extract_osm(archive, output):
    with ZipFile(archive) as source:
        data = json.loads(source.read("cultural_places.geojson"))
    selected = []
    for feature in data["features"]:
        if feature["geometry"]["type"] != "Point":
            continue
        lon, lat = feature["geometry"]["coordinates"]
        if 107.025 <= lon <= 107.15 and 10.30 <= lat <= 10.42:
            selected.append(feature)
    output.write_text(json.dumps({"type": "FeatureCollection", "features": selected}, ensure_ascii=False),
                      encoding="utf-8")
    return {feature["properties"]["id"] for feature in selected}


def training_splits(places):
    splits = {split: [] for split in ("train", "validation", "test")}
    for place in places:
        split = place["split"]
        bank = QUESTIONS if split == "train" else HELD_OUT_QUESTIONS
        for topic, questions in bank.items():
            for question, alias in zip(questions, cycle(place["aliases"])):
                message = question.format(p=alias)
                if split != "train" and question.isascii():
                    message = fold_vietnamese(message)
                scenario, fields = response_fields(place, topic, message)
                splits[split].append({
                    "group_id": place["id"], "scenario": scenario, "input": fields, "target": RESPONSES[scenario],
                })
    splits["train"] = expanded_with_typos(splits["train"])
    check_split_isolation(splits)
    return splits


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=DATA / "prepared")
    parser.add_argument("--archive", type=Path, default=DATA / "raw" / "hotosm_vnm_cultural_places_osm_geojson.zip")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    places = read_places()
    sources = extract_osm(args.archive, args.output / "vung-tau-cultural-places.geojson")
    for place in places:
        if "osm_id" in place and place["osm_id"] not in sources:
            raise ValueError(f"Missing OSM place: {place['osm_id']}")
    print(f"Locations reviewed: {len(places)}. OSM points in area: {len(sources)}.")
    for split, rows in training_splits(places).items():
        output = args.output / f"{split}.jsonl"
        output.write_text("".join(json.dumps(row, ensure_ascii=False) + "\n" for row in rows), encoding="utf-8")
        print(f"{split}: {len(rows)} pairs")


if __name__ == "__main__":
    main()
