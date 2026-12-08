# [VIVI-LOCKED] Mô hình hỏi đáp nội quy lưu trú (xem docs/VIVI-PLAN.md).

import json
import re
import unicodedata
from pathlib import Path

from model import generate_reply, load_run
from policy_router import PolicyRouter
from router import Router
from typos import fold_vietnamese, normalize_message


ROOT = Path(__file__).resolve().parent
POLICY_DATA = ROOT / "data" / "stay-policies.json"
EXPANSION_DATA = ROOT / "data" / "stay-policy-expansion.json"
BASELINE_POLICY_RUN = ROOT / "runs" / "stay-policies-v2"
DEFAULT_POLICY_RUN = ROOT / "runs" / "stay-policies-v4"
POLICY_INTENT = "noi_quy_luu_tru"
MIN_CONFIDENCE = 0.62
CUES = {
    "pets": re.compile(r"\b(?:thu\s*cung|vat nuoi|pet|meo|cun|poodle|cho (?:nho|con|meo|vao|o cung|mang)|(?:mang|mag|dem|be|chu|con|nuoi) cho)\b"),
    "outside_food": re.compile(r"\b(?:thuc an|do an|mon an|grab ?food|pizza|banh mi|com hop|nuoc sot|roi vai|vuong vai|nuoc canh)\b"),
    "vegetarian": re.compile(r"\b(?:chay+|thuan chay|buffet chay|buffee chay)\b"),
    "paid_services": re.compile(r"\b(?:an uong|gi[ae][tc] ui+|giat (?:la|say|ao|do|quan ao)|bua an|goi do uong)\b"),
    "music": re.compile(r"\b(?:hat|karaoke|guitar+|ukulele|nhac cu|(?:choi|tap|mang|danh) d[ao]n|cach am|dand hat)\b"),
}
EXPANDED_CUES = {
    "pets": re.compile(CUES["pets"].pattern + r"|\b(?:thu nuoi|pets|pom|cho canh|dat cho (?:vao|con)|(?:dat theo|di cung) cho)\b"),
    "outside_food": re.compile(CUES["outside_food"].pattern + r"|\b(?:com nha|do nau|thucan|com tu nau|tu nau com|com mang vao|suat an|com phan|do chay|mua mon ngoai)\b"),
    "vegetarian": re.compile(CUES["vegetarian"].pattern + r"|\b(?:vegan|thuan thuc vat|kieng thit ca|khong an (?:thit|man)|mon thu[a-z]* chay)\b"),
    "paid_services": re.compile(CUES["paid_services"].pattern + r"|\b(?:laundry|giat va ui|giac oi|giat kho|phuc vu bua|dich vu do an)\b"),
    "music": re.compile(
        r"\b(?:ca hat|dan hat|dand hat|hat ho|hat (?:nhac|trong|tai|o)|"
        r"(?:muon|duoc|cho|co the) hat|karaoke|guitar+|ghi ta|gui ta|ukulele|nhac cu|"
        r"(?:choi|tap|mang|danh|gay) d[ao]n|dan acoustic|banjo|cach am)\b",
    ),
    "clarify": re.compile(r"\b(?:phu (?:phi|thu)|noi quy|quy dinh|phat sinh|dich vu|thu them|thu nhung khoan|tinh tien them)\b"),
}
CLARIFY = "clarify"
CLAUSE_BOUNDARY = re.compile(r"[;?!]+|(?<!\d)[,.](?!\d)|\b(?:ngoai ra|voi ca|voi lai|tien (?:cho minh )?hoi|va|con)\b")
POLICY_SPELLINGS = {
    "thucung": "thu cung", "giatui": "giat ui", "giacui": "giat ui",
    "hometay": "homestay", "homstay": "homestay", "bufet": "buffet", "buffee": "buffet",
}
MISSPELLED_POLICY_WORD = re.compile(r"\b(?:" + "|".join(POLICY_SPELLINGS) + r")\b")
OUTSIDE_FOOD_CONTEXT = re.compile(
    r"\b(?:ngoai|ship|giao (?:den|ve)|grab ?food|tu (?:mua|mang|nau)|com (?:hop|nha)|"
    r"mang (?:do an|thuc an|com|mon)|dem (?:do an|thuc an|com|mon)|"
    r"(?:roi|vuong) vai|rot|do (?:an|nuoc|ra)|lam (?:ban|do)|bi do)\b",
)
GENERAL_FEES = re.compile(
    r"\b(?:phu (?:phi|thu) (?:nao|gi)|khoan (?:phi|thu|tien) phat sinh|"
    r"(?:phat sinh|thu them) (?:khoan |tien |phi )*(?:gi|nao)|"
    r"(?:cac )?khoan phu (?:phi|thu)|noi quy.*dich vu)\b",
)
SPECIFIC_BOOKING = re.compile(
    r"\b(?:payos|vat|thanh toan|ngan hang|voucher|ma giam gia|hoan tien|huy don|dat phong|gia ve)\b",
)


def policy_fields(message):
    return {"task": POLICY_INTENT, "message": message[:500].strip()}


def comparable(text):
    return " ".join(unicodedata.normalize("NFC", text).split())


def installed_policy_run():
    if (DEFAULT_POLICY_RUN / "policy-evaluation.json").is_file():
        return DEFAULT_POLICY_RUN
    return BASELINE_POLICY_RUN


def normalize_policy_spelling(message):
    return MISSPELLED_POLICY_WORD.sub(lambda match: POLICY_SPELLINGS[match[0]], fold_vietnamese(message[:500]))


def eligible_policy_topics(message):
    normalized = normalize_message(normalize_policy_spelling(message))
    eligible = {topic for topic, cue in EXPANDED_CUES.items() if cue.search(normalized)}
    if not OUTSIDE_FOOD_CONTEXT.search(normalized):
        eligible.discard("outside_food")
    return eligible


def policy_views(message):
    # Separate coordinated questions only when their clauses mention different topics.
    normalized = normalize_policy_spelling(message)
    clauses = [clause.strip() for clause in CLAUSE_BOUNDARY.split(normalized)]
    views = [(clause, eligible_policy_topics(clause) - {CLARIFY})
             for clause in clauses if len(clause.split()) >= 4]
    views = [(clause, eligible) for clause, eligible in views if eligible]
    distinct = set().union(*(eligible for _, eligible in views))
    return [(normalized, set())] + (views if len(distinct) > 1 else [])


def combine_policy_scores(labels, probabilities, views):
    scores = dict(zip(labels, probabilities[0]))
    for (_, eligible), values in zip(views[1:], probabilities[1:]):
        for topic, value in zip(labels, values):
            if topic in eligible:
                scores[topic] = max(scores[topic], value)
    return scores


def general_policy_question(message, eligible):
    normalized = normalize_message(message[:500])
    return (not (eligible - {CLARIFY}) and bool(GENERAL_FEES.search(normalized))
            and not SPECIFIC_BOOKING.search(normalized))


def select_policy_topics(scores, eligible, threshold, ungated_threshold, general_question=False):
    selected = [
        topic for topic, score in scores.items()
        if score >= (threshold if topic in eligible else ungated_threshold)
        and (topic != "outside_food" or topic in eligible)
    ]
    if CLARIFY in selected and len(selected) > 1:
        selected.remove(CLARIFY)
    if not selected and general_question:
        selected.append(CLARIFY)
    return selected


class StayPolicyChat:
    def __init__(self, run_dir):
        self.model, self.tokenizer, self.config = load_run(run_dir)
        multi_path = run_dir / "policy-router.pt"
        self.router = PolicyRouter.load(multi_path) if multi_path.is_file() else Router.load(run_dir / "router.pt")
        self.answers = {
            topic: details["answer"]
            for topic, details in json.loads(POLICY_DATA.read_text(encoding="utf-8"))["topics"].items()
        }
        if isinstance(self.router, PolicyRouter):
            self.answers[CLARIFY] = json.loads(EXPANSION_DATA.read_text(encoding="utf-8"))["clarification"]
            if set(self.router.labels) != self.answers.keys():
                raise ValueError("The policy router does not match the supplied topics")
        if not self.answers.keys() <= self.config.get("scenario_ids", {}).keys():
            raise ValueError("The checkpoint does not contain all stay-policy topics")

    def reply(self, message):
        if isinstance(self.router, PolicyRouter):
            views = policy_views(message)
            scores = combine_policy_scores(
                self.router.labels, self.router.scores([view for view, _ in views]), views,
            )
            eligible = eligible_policy_topics(message)
            topics = select_policy_topics(
                scores, eligible, self.router.threshold, self.router.ungated_threshold,
                general_policy_question(message, eligible),
            )
            if not topics:
                return None
            responses = [self.generate(topic, message) for topic in topics]
            return {
                "intent": POLICY_INTENT,
                "scenario": topics[0] if len(topics) == 1 else "multiple_stay_policies",
                "topics": topics,
                "confidence": round(min(scores[topic] for topic in topics), 3),
                "source": "model" if all(valid for _, valid in responses) else "fallback",
                "text": "\n\n".join(text for text, _ in responses),
            }

        normalized = normalize_message(message)
        eligible = {topic for topic, cue in CUES.items() if cue.search(normalized)}
        if not eligible:
            return None
        topic, confidence = self.router.predict(message)
        if topic not in eligible or confidence < MIN_CONFIDENCE:
            return None
        text, valid = self.generate(topic, message)
        return {
            "intent": POLICY_INTENT,
            "scenario": topic,
            "confidence": round(confidence, 3),
            "source": "model" if valid else "fallback",
            "text": text,
        }

    def generate(self, topic, message):
        answer = self.answers[topic]
        try:
            text, completed = generate_reply(
                self.model, self.tokenizer, self.config, topic, policy_fields(message),
            )
        except ValueError:
            text, completed = "", False

        # Charging and permission rules must match the approved answer.
        valid = completed and comparable(text) == comparable(answer)
        return (text if valid else answer), valid
