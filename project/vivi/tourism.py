"""Named attractions and the locally trained tourism response generator."""

import json
import re
from pathlib import Path

from model import REFERENCE, generate_reply, load_run
from typos import normalize_message


DATA = Path(__file__).resolve().parent / "data" / "vung-tau-sources"
DEFAULT_TOURISM_RUN = DATA.parents[1] / "runs" / "tourism-v1"
TOURISM_TASK = "hoi_du_lich"
TOPICS = {
    "description": re.compile(r"\b(?:co gi|la gi|co j|co dep khong|co dang|co diem gi|diem gi|tham quan|gioi thieu|ngam|choi gi|lam gi|co nen|trai nghiem|diem noi bat|co giup)\b"),
    "address": re.compile(r"\b(?:o dau|cho nao|dia chi|vi tri|duong nao|nam dau|nam o|chi duong|toa do|di duong|loi vao|loi len|tim o)\b"),
    "hours": re.compile(r"\b(?:gio|mo cua|dong cua|gioi han gio|mo som|dong som|dong muon|mo muon|con mo|nghi trua|mo khong)\b"),
    "price": re.compile(r"\b(?:ve|phi vao|mien phi|thu phi|mat tien|gia|ton tien|may tien|thu tien|mua ve)\b"),
}
CATALOG_TOPIC = re.compile(r"\b(?:diem (?:du lich|tham quan|di choi|choi)|dia diem|dia danh|(?:cho|noi) (?:di choi|tham quan|du lich))\b")
CATALOG_REQUEST = re.compile(r"\b(?:liet ke|danh sach|tong hop|tat ca|ke het|ke ten|moi diem|nhung|cac|nao|nhung dau|biet)\b")
CATALOG_ALL = re.compile(r"\b(?:liet ke het|tat ca|ke het|toan bo)\b")
PLACE_GROUPS = {
    "Bãi biển và điểm ngắm cảnh": {"bai-truoc", "bai-dua", "bai-sau", "hai-dang", "nghinh-phong"},
    "Văn hóa và lịch sử": {"bach-dinh", "hon-ba", "thich-ca-phat-dai", "tuong-chua", "robert-taylor"},
}
OTHER_FLOWS = re.compile(
    r"\b(?:dat (?:phong|homestay)|tim (?:phong|homestay)|con phong|thue phong|co so|chi nhanh|"
    r"lich trinh|(?:len|lap|xep) (?:lich|plan|ke hoach)|tra cuu don|thanh toan|voucher)\b"
)
RESPONSES = {
    "tourism_description": "[[place_1]] là [[detail]].",
    "tourism_address": "Vị trí của [[place_1]] là [[detail]].",
    "tourism_hours": "Giờ mở cửa tham khảo của [[place_1]] là [[detail]]. Bạn kiểm tra lại trước khi đi nhé.",
    "tourism_price": "Thông tin vé tham khảo của [[place_1]] là [[detail]]. Bạn kiểm tra lại trước khi đi nhé.",
    "tourism_address_unknown": "Bé Bông chưa có địa chỉ đã đối chiếu của [[place_1]].",
    "tourism_hours_unknown": "Bé Bông chưa có giờ mở cửa đã đối chiếu của [[place_1]]. Bạn kiểm tra với điểm tham quan trước khi đi nhé.",
    "tourism_price_unknown": "Bé Bông chưa có giá vé đã đối chiếu của [[place_1]]. Bạn kiểm tra với điểm tham quan trước khi đi nhé.",
}


def read_places():
    return json.loads((DATA / "places.json").read_text(encoding="utf-8"))


def installed_tourism_run():
    files = ("metrics.json", "config.json", "tokenizer.json", "model.pt")
    return DEFAULT_TOURISM_RUN if all((DEFAULT_TOURISM_RUN / name).is_file() for name in files) else None


def response_fields(place, topic, message):
    scenario = f"tourism_{topic}"
    facts = {"place_1": place["name"]}
    if detail := place.get(topic):
        facts["detail"] = detail
    else:
        scenario += "_unknown"
    return scenario, {"task": TOURISM_TASK, "message": message, "facts": facts}


class TourismChat:
    def __init__(self, run_dir):
        self.model, self.tokenizer, self.config = load_run(run_dir)
        self.places = [(place, [normalize_message(alias) for alias in place["aliases"]])
                       for place in read_places()]

    def catalog_reply(self):
        sections = {group: [] for group in (*PLACE_GROUPS, "Vui chơi và trải nghiệm")}
        locations = {place["id"]: place for place, _ in self.places}
        for place_id, place in locations.items():
            group = next((label for label, ids in PLACE_GROUPS.items() if place_id in ids), "Vui chơi và trải nghiệm")
            sections[group].append(place["name"])
        lines = [f"Bé Bông có {len(locations)} địa điểm Vũng Tàu trong danh mục:"]
        lines.extend(f"- {group}: {', '.join(names)}." for group, names in sections.items() if names)
        lines.append("Bạn có thể hỏi thêm về vị trí, vé hoặc giờ mở cửa từng điểm.")
        return {"intent": TOURISM_TASK, "scenario": "tourism_list", "routing": "tourism_catalog",
                "source": "fixed", "text": "\n".join(lines)}

    def reply(self, message, followup=None):
        query = normalize_message(message)
        if OTHER_FLOWS.search(query):
            return None
        matches = [place for place, aliases in self.places
                   if any(f" {alias} " in f" {query} " for alias in aliases)]
        if (not matches or CATALOG_ALL.search(query)) and CATALOG_TOPIC.search(query) and (
            CATALOG_REQUEST.search(query) or followup == "tourism_catalog"
        ):
            return self.catalog_reply()
        if len(matches) != 1:
            return None
        place = matches[0]
        topics = [topic for topic in ("price", "hours", "address", "description") if TOPICS[topic].search(query)]
        specific = [topic for topic in topics if topic != "description"]
        if specific:
            topics = specific
        if not topics and query in next(aliases for item, aliases in self.places if item == place):
            topics = ["description"]
        if not topics:
            return None
        answers = []
        scenarios = []
        all_generated = True
        for topic in topics:
            scenario, fields = response_fields(place, topic, message)
            expected = RESPONSES[scenario]
            try:
                generated, complete = generate_reply(self.model, self.tokenizer, self.config, scenario, fields)
            except ValueError:
                generated, complete = "", False
            # Only interpolate current facts into an approved factual sentence.
            valid = complete and generated == expected
            answers.append(REFERENCE.sub(lambda match: fields["facts"][match[1]], generated if valid else expected))
            scenarios.append(scenario)
            all_generated &= valid
        if any(topic in place for topic in topics):
            answers.append(f"Nguồn tham khảo: {place['source']}")
        return {
            "intent": TOURISM_TASK, "scenario": scenarios[0], "routing": "tourism_catalog",
            "source": "model" if all_generated else "fallback", "text": "\n".join(answers),
        }
