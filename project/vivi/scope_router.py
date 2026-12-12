# [VIVI-LOCKED] Nhận diện yêu cầu ngoài phạm vi và sinh lời chuyển hướng.

import re
import unicodedata
from pathlib import Path

import torch

from model import generate_reply, load_run
from policy_router import policy_classifier
from router import feature_vector
from typos import normalize_message


ROOT = Path(__file__).resolve().parent
DEFAULT_SCOPE_RUN = ROOT / "runs" / "out-of-scope-v1"
SCOPE_INTENT = "ngoai_pham_vi"
SCOPE_ROUTING = "scope_classifier"
SCOPE_SCENARIO = "redirect_general"
APPROVED_REDIRECT = (
    "Bé Bông có thể giúp bạn tìm phòng, tìm hiểu thông tin lưu trú và lên lịch đi chơi ở Vũng Tàu. "
    "Bạn muốn mình hỗ trợ phần nào ạ?"
)
SITE_CONTEXT = re.compile(
    r"\b(?:dat (?:[a-z]+ ){0,2}phong|tim (?:[a-z]+ ){0,2}phong|phong trong|"
    r"gia phong|gio phong|da dat phong|don (?:dat|cu|hang)|(?:chi tiet|tra cuu|huy) don|"
    r"nhan phong|tra phong|check in|check out|ma pin|ma cua|otp|len lich di choi|vung tau|"
    r"bai truoc|bai sau|bach dinh|bai dua|nghinh phong|"
    r"homestay|le tan|nguoi lon|bao nhieu be|nhap lai ngay|"
    r"chi nhanh|co so trien nui|hoan tien|voucher|payos|vi tai khoan)\b",
)
EXTERNAL_CUES = re.compile(
    r"\b(?:bai toan|giai toan|phuong trinh|phan so|dao ham|tich phan|tam giac|"
    r"code|python|javascript|react|css|java|sql|laptop|android|iphone|bluetooth|pdf|png|"
    r"ngu phap|tu vung|tieng (?:anh|duc|nhat|han|thai|phap)|cau tieng|diem yeu|cv|phong van|"
    r"tap gym|chay bo|chay tiep suc|luan luu|luat|bong chuyen|bong ro|cau long|da bong|co vua|co caro|bong ban|"
    r"cong thuc|thuc don|mi tron|luoc trung|sinh to|nau (?:mi|chao|sup)|tu quan ao|hat giong|"
    r"tieng vang|anh sang|he mat troi|thai duong he|tai tao|thuy trieu|phan xa|khuc xa|tuan hoan|"
    r"xem phim|ke chuyen|cau do|viet (?:tho|email|tin nhan|tieu luan)|youtube|tu hoc|"
    r"doi lich hop|goi dien|quyen sach|o nha|balo|tai nghe|day sac|phan cung|gia dinh mua|ban lam viec)\b",
)
EXTERNAL_REQUEST = re.compile(
    r"\b(?:(?:viet|tao|lap trinh|lam|sua) (?:giup minh )?(?:code|ma nguon|"
    r"doan ma|ham python|trang web|ung dung)|(?:viet|tao|dich) (?:bai tho|loi chuc|truyen ngan)|"
    r"(?:lap|len|xep) (?:ke hoach|lich(?: trinh)?) (?:tap gym|tap chay|tu hoc))\b",
)
VAGUE_REFERENCE = re.compile(r"\b(?:cai (?:nay|do|kia)|chuyen do|vay thoi|day the nao)\b")


def scope_fields(message):
    return {"task": SCOPE_INTENT, "message": message[:500].strip()}


def comparable(text):
    return " ".join(unicodedata.normalize("NFC", text).split())


def scope_text(message):
    text = normalize_message(message[:500])
    return re.sub(r"^(?:(?:vivi|be bong)(?: oi)?|ai oi)\s+", "", text)


def evidence(message):
    text = scope_text(message)
    external = bool(EXTERNAL_CUES.search(text))
    vague = not external and (len(text.split()) <= 2 or VAGUE_REFERENCE.search(text))
    protected = bool(vague or (SITE_CONTEXT.search(text) and not EXTERNAL_REQUEST.search(text)))
    return protected, external


def outside_probability(logits, website_index):
    if website_index is None:
        return logits.flatten().sigmoid()
    return 1 - logits.softmax(dim=-1)[..., website_index]


class ScopeChat:
    def __init__(self, run_dir):
        self.model, self.tokenizer, self.config = load_run(run_dir)
        checkpoint = torch.load(run_dir / "scope-router.pt", map_location="cpu", weights_only=True)
        labels = checkpoint.get("labels")
        self.website_index = labels.index("website") if labels else None
        self.classifier = policy_classifier(len(labels) if labels else 1, checkpoint["hidden_size"])
        self.classifier.load_state_dict(checkpoint["state_dict"])
        self.classifier.eval()
        self.threshold = checkpoint["threshold"]
        self.evidence_threshold = checkpoint.get("evidence_threshold")

    @torch.inference_mode()
    def score(self, message):
        text = scope_text(message)
        if not re.search(r"[a-z]", text):
            return 0.0
        return outside_probability(self.classifier(feature_vector(text)), self.website_index).item()

    def reply(self, message):
        confidence = self.score(message)
        protected, external = evidence(message) if self.evidence_threshold is not None else (False, False)
        threshold = self.evidence_threshold if external else self.threshold
        if protected or confidence < threshold:
            return None
        try:
            text, completed = generate_reply(
                self.model, self.tokenizer, self.config, SCOPE_SCENARIO, scope_fields(message),
            )
        except ValueError:
            text, completed = "", False
        valid = completed and comparable(text) == comparable(APPROVED_REDIRECT)
        return {
            "intent": SCOPE_INTENT,
            "scenario": SCOPE_SCENARIO,
            "routing": SCOPE_ROUTING,
            "confidence": round(confidence, 3),
            "source": "model" if valid else "fallback",
            "text": text if valid else APPROVED_REDIRECT,
        }
