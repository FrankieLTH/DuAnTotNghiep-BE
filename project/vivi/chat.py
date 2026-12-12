# ============================================================================
# [VIVI-LOCKED] Khu vực code thuộc về AI Vivi (xem docs/VIVI-PLAN.md).
# KHÔNG chỉnh sửa, xóa hoặc sử dụng nếu không làm theo VIVI-PLAN.md.
# ============================================================================

import argparse
import json
import re
from datetime import datetime
from difflib import SequenceMatcher
from pathlib import Path

import torch

from model import REFERENCE, generate_reply, load_run
from router import Router
from scope_router import DEFAULT_SCOPE_RUN, EXTERNAL_REQUEST, ScopeChat, evidence
from stay_policies import StayPolicyChat, installed_policy_run
from tourism import TourismChat, installed_tourism_run
from dialogue_followups import DialogueFollowups
from typos import normalize_message


ROOT = Path(__file__).resolve().parent
CREATOR_REPLY = (
    "Vivi được xây dựng bởi code team: Dasani. Bao gồm 4 thành viên:\n\n"
    "- Lê Trung Hiếu (leader)\n- Mai Thị Thu Hà\n- Nguyễn Nhật Huy\n- Y Sảo"
)
PIN_REPLY = "Bạn xác thực ở mục Tra cứu đơn rồi mở Chi tiết đơn để xem mục mã PIN nhé."
BOOKING_ONLY_PHRASES = ("tra cuu don", "chi tiet don")

PLACES = {
    "Ngọn Hải Đăng Vũng Tàu": ("hai dang", "ngon hai dang", "ngam canh tren cao"),
    "Bạch Dinh": ("bach dinh", "di tich kien truc"),
    "Công viên Bãi Trước": ("bai truoc", "cong vien bai truoc", "dao bien", "di bo gan bien"),
    "Bãi Sau": ("bai sau",),
    "Mũi Nghinh Phong": ("nghinh phong", "mui nghinh phong"),
}

# The guards cover the information customers need to go on to the next step.
REPLIES = {
    "ask_dates": ("Bạn dự định nhận phòng và trả phòng vào ngày nào ạ?", (("nhan",), ("tra",), ("ngay",))),
    "ask_guest_breakdown": ("Nhóm mình có bao nhiêu người lớn và bao nhiêu trẻ em ạ?",
                            (("nguoi lon",), ("tre em", "tre", "be"))),
    "ask_child_ages": ("Bạn cho Vivi biết tuổi từng bé vào ngày nhận phòng nhé.", (("tuoi",), ("be", "tre"))),
    "show_baskets": ("Vivi tìm thấy giỏ phòng phù hợp. Bạn xem các phương án bên dưới nhé.",
                     (("phuong an", "gio phong"), ("tim thay", "phu hop", "co the xem"))),
    "no_baskets": ("Hiện chưa có giỏ phòng phù hợp với lựa chọn này. Bạn muốn thử ngày khác không?",
                   (("chua co", "chua tim thay", "chua tim duoc", "het phong"), ("phong", "phuong an"))),
    "ask_travel_interest": ("Bạn thích dạo biển, ngắm cảnh hay ghé điểm văn hóa ạ?",
                            (("ban thich", "ban muon"), ("bien", "canh", "van hoa"))),
    "suggest_place": ("Vivi gợi ý bạn cân nhắc ghé [[place_1]].", ()),
    "unverified_hours": ("Vivi chưa có giờ mở cửa đã xác thực cho [[place_1]]. Bạn kiểm tra với địa điểm trước khi ghé nhé.",
                         (("chua co", "chua xac thuc", "chua xac nhan"), ("gio mo cua", "gio hoat dong", "gio dong cua"))),
    "unverified_ticket": ("Vivi chưa có giá vé đã xác thực cho [[place_1]]. Bạn kiểm tra với địa điểm trước chuyến đi nhé.",
                          (("chua co", "chua xac thuc", "chua xac nhan"), ("ve",))),
    "request_verified_booking": ("Bạn xác thực trong mục Tra cứu đơn rồi mở Chi tiết đơn để Vivi lấy giờ lưu trú nhé.",
                                 (("xac thuc",), ("tra cuu don",), ("chi tiet don",))),
    "greet": ("Chào bạn! Vivi có thể giúp bạn tìm phòng hoặc khám phá Vũng Tàu.", (("chao",),)),
    "introduce_vivi": ("Vivi là trợ lý của Đồi Bông Gòn, hỗ trợ tìm phòng và du lịch Vũng Tàu.",
                       (("vivi",), ("tro ly", "minh ten", "minh la"))),
    "explain_capabilities": ("Vivi hỗ trợ tìm phòng, gợi ý du lịch Vũng Tàu và lên lịch theo đơn đã xác thực.",
                             (("tim phong",), ("du lich", "tham quan", "dia diem"), ("lich",))),
    "acknowledge_thanks": ("Vivi rất vui được giúp bạn. Chúc bạn có chuyến đi vui vẻ nhé!",
                           (("vui vi", "vui duoc", "cam on"),)),
    "redirect_general": ("Vivi hỗ trợ tìm phòng và tham quan ở Vũng Tàu. Bạn muốn mình giúp phần nào?",
                         (("vung tau",), ("phong", "tham quan", "du lich"))),
    "no_live_weather": ("Vivi chưa có dữ liệu thời tiết trực tiếp. Bạn kiểm tra dự báo gần giờ đi nhé.",
                        (("chua co", "chua lay duoc"), ("thoi tiet", "du bao"))),
    "ask_rephrase": ("Vivi chưa hiểu yêu cầu. Bạn nhắn lại hoặc chọn Tìm phòng, Khám phá Vũng Tàu hay Lên lịch trình nhé.",
                     (("nhan lai", "noi ro", "chua hieu", "ban dang can"),)),
}


def approximate_phrase(message, phrase):
    if f" {phrase} " in f" {message} ":
        return True
    if len(phrase) < 5:
        return False
    words = message.split()
    width = len(phrase.split())
    return any(
        SequenceMatcher(None, " ".join(words[i:i + width]), phrase, autojunk=False).ratio() >= 0.83
        for i in range(len(words) - width + 1)
    )


def mentioned_place(message):
    return next((name for name, aliases in PLACES.items()
                 if any(approximate_phrase(message, alias) for alias in aliases)), None)


def is_weather_question(message):
    if any(approximate_phrase(message, phrase) for phrase in ("thoi tiet", "troi mua", "troi nang")):
        return True
    return approximate_phrase(message, "du bao") and bool({"mua", "nang", "bao", "gio"} & set(message.split()))


def has_two_dates(message):
    candidates = re.findall(r"(?<![\d/])(?:20\d{2}-\d{2}-\d{2}|\d{1,2}/\d{1,2}(?:/20\d{2})?)(?![\d/])", message)
    valid = []
    for date in candidates:
        try:
            if "-" in date:
                day = datetime.strptime(date, "%Y-%m-%d").date()
            else:
                with_year = date if date.count("/") == 2 else f"{date}/2000"
                day = datetime.strptime(with_year, "%d/%m/%Y").date()
        except ValueError:
            continue
        if day not in valid:
            valid.append(day)
    return len(valid) == 2 and valid[0] < valid[1]


def response_context(intent, message):
    normalized = normalize_message(message)
    if intent == "tim_phong":
        if has_two_dates(message):
            return "ask_guest_breakdown", {"missing": ["adults", "children"]}
        return "ask_dates", {"missing": ["check_in", "check_out"]}
    if intent == "hoi_du_lich":
        place = mentioned_place(normalized)
        if place is None:
            return "ask_travel_interest", {"missing": ["interest"]}
        facts = {"place_1": place}
        if any(approximate_phrase(normalized, phrase) for phrase in ("mo cua", "dong cua", "gio nao")):
            facts["opening_hours_status"] = "unverified"
            return "unverified_hours", {"facts": facts}
        if any(approximate_phrase(normalized, phrase) for phrase in ("gia ve", "tien ve", "ve")):
            facts["ticket_status"] = "unverified"
            return "unverified_ticket", {"facts": facts}
        return "suggest_place", {"facts": facts}
    if intent == "lap_lich_trinh":
        return "request_verified_booking", {"facts": {"booking_access": "unauthenticated"}}
    if intent == "nang_luc" and any(
        approximate_phrase(normalized, phrase) for phrase in ("ten gi", "la ai", "ten la gi")
    ):
        return "introduce_vivi", {}
    if intent == "ngoai_pham_vi" and is_weather_question(normalized):
        return "no_live_weather", {"facts": {"live_weather": "unavailable"}}
    return {
        "chao_hoi": "greet", "nang_luc": "explain_capabilities", "cam_on": "acknowledge_thanks",
        "ngoai_pham_vi": "redirect_general", "khong_ro": "ask_rephrase",
    }[intent], {}


class ViviChat:
    def __init__(self, run_dir, router_file, policy_run=None, scope_run=None, tourism_run=None, dialogue_run=None):
        self.model, self.tokenizer, self.config = load_run(run_dir)
        self.router = Router.load(router_file)
        trained_policy = policy_run and (policy_run / "policy-evaluation.json").is_file()
        self.policies = StayPolicyChat(policy_run) if trained_policy else None
        trained_scope = scope_run and (scope_run / "scope-router.pt").is_file()
        self.scope = ScopeChat(scope_run) if trained_scope else None
        self.tourism = TourismChat(tourism_run) if tourism_run else None
        self.dialogue = DialogueFollowups(dialogue_run) if dialogue_run else None

    def reply(self, message):
        followup = self.dialogue.predict(message) if self.dialogue else None
        answer = self._reply(message, followup)
        if self.dialogue and answer["intent"] == "ngoai_pham_vi":
            protected, external = evidence(message)
            if not protected and (external or EXTERNAL_REQUEST.search(normalize_message(message))) and (
                answer.get("routing") == "scope_classifier" or followup == "offtopic"
            ):
                answer = self.dialogue.playful(message, answer)
        return {**answer, "followup": followup} if followup else answer

    def _reply(self, message, followup):
        policy = self.policies.reply(message) if self.policies else None
        if policy:
            return policy
        if self.tourism and (tourism := self.tourism.reply(message, followup)):
            return tourism
        intent, confidence = self.router.predict(message)
        normalized = normalize_message(message[:500])
        # Resolve well-defined context when the router is uncertain or confuses local weather with travel.
        if intent in {"khong_ro", "hoi_du_lich", "tim_phong"} and is_weather_question(normalized):
            intent, routing = "ngoai_pham_vi", "context"
        elif intent == "khong_ro" and has_two_dates(message[:500]) and any(
            approximate_phrase(normalized, phrase) for phrase in ("tim phong", "nhan phong", "dat phong", "homestay")
        ):
            intent, routing = "tim_phong", "context"
        else:
            routing = "classifier"
        if self.scope and routing != "context":
            protected_travel = intent == "hoi_du_lich" and mentioned_place(normalized)
            protected_identity = intent == "nguoi_tao" and re.search(
                r"\b(?:ai (?:tao|viet|lap trinh|xay dung)|viet vivi|danh sach thanh vien|cac thanh vien|dasani|truong nhom)\b",
                normalized,
            )
            if not protected_identity and (not protected_travel or EXTERNAL_REQUEST.search(normalized)):
                outside = self.scope.reply(message)
                if outside:
                    return outside
        result = {"intent": intent, "confidence": round(confidence, 3), "routing": routing}
        if intent == "nguoi_tao":
            return {**result, "scenario": "identify_creator", "source": "fixed", "text": CREATOR_REPLY}
        if intent == "xem_pin":
            return {**result, "scenario": "redirect_booking_details", "source": "fixed", "text": PIN_REPLY}
        scenario, context = response_context(intent, message)
        task = {"nang_luc": "chao_hoi", "cam_on": "chao_hoi", "khong_ro": "ngoai_pham_vi"}.get(intent, intent)
        return {**result, "scenario": scenario, **self.compose(scenario, task, message, context)}

    def compose(self, scenario, task, message, context):
        fallback, required_phrases = REPLIES[scenario]
        facts = context.get("facts", {})
        fields = {**context, "task": task, "message": message.strip()[:500]}
        try:
            generated, completed = generate_reply(self.model, self.tokenizer, self.config, scenario, fields)
        except ValueError:
            generated, completed = "", False
        clean = normalize_message(generated)
        valid = (
            completed and bool(generated)
            and sorted(REFERENCE.findall(generated)) == sorted(REFERENCE.findall(fallback))
            and "[" not in REFERENCE.sub("", generated)
            and all(any(phrase in clean for phrase in alternatives) for alternatives in required_phrases)
            and not (task in {"hoi_du_lich", "tim_phong"}
                     and any(phrase in clean for phrase in BOOKING_ONLY_PHRASES))
        )
        if scenario == "show_baskets" and any(phrase in clean for phrase in ("chua co", "chua tim", "het phong")):
            valid = False
        source = "model" if valid else "fallback"
        selected = generated if valid else fallback
        text = REFERENCE.sub(lambda match: facts[match.group(1)], selected)
        return {"source": source, "text": text}

    def describe_itinerary(self, places):
        facts = {f"place_{i}": place for i, place in enumerate(places, 1)}
        fields = {"task": "lap_lich_trinh", "message": "Giới thiệu ngắn về các điểm trong lịch.",
                  "facts": {**facts, "plan_status": "ready"}}
        try:
            text, completed = generate_reply(self.model, self.tokenizer, self.config, "show_itinerary", fields)
        except ValueError:
            text, completed = "", False
        neutral = normalize_message(REFERENCE.sub("", text))
        timing = re.search(r"\b(?:sang|chieu|toi|ngay mai|hom nay|gio nhan|gio tra|\d+)\b", neutral)
        if completed and not timing and sorted(REFERENCE.findall(text)) == sorted(facts):
            return {"source": "model", "text": REFERENCE.sub(lambda match: facts[match.group(1)], text)}
        return {"source": "fallback", "text": "Vivi đã xếp các điểm gợi ý trong khung lưu trú bên dưới."}


def main():
    parser = argparse.ArgumentParser(description="Ask Vivi a raw Vietnamese question on CPU")
    parser.add_argument("--message", required=True)
    parser.add_argument("--run", type=Path, default=ROOT / "runs" / "round-3-typos")
    parser.add_argument("--router", type=Path, default=ROOT / "runs" / "typo-router.pt")
    parser.add_argument("--policy-run", type=Path, default=installed_policy_run())
    parser.add_argument("--scope-run", type=Path, default=DEFAULT_SCOPE_RUN)
    parser.add_argument("--tourism-run", type=Path, default=installed_tourism_run())
    args = parser.parse_args()
    torch.set_num_threads(2)
    chat = ViviChat(args.run, args.router, args.policy_run, args.scope_run, args.tourism_run)
    print(json.dumps(chat.reply(args.message), ensure_ascii=False))


if __name__ == "__main__":
    main()
