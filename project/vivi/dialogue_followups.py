"""Supplemental intent and approved playful replies for Bé Bông."""
import zlib

from router import Router
from typos import normalize_message

PLAYFUL_REPLIES = (
    ("happy", "Bé Bông bật chế độ cười trừ rồi! Hay mình tìm phòng ở Vũng Tàu để đổi gió nhé?"),
    ("happy", "Câu này làm Bé Bông muốn đi học thêm quá. Còn tìm phòng hay gợi ý chỗ đi chơi thì mình giúp được ngay."),
    ("idle", "Bé Bông xin mời bạn chuyển kênh sang Vũng Tàu. Xem vài phòng xinh hoặc lên lịch đi chơi nhé?"),
    ("angry", "Hứ, bạn thử thách Bé Bông nữa rồi! Mình làm hòa bằng một chuyến đi Vũng Tàu nha."),
    ("angry", "Bé Bông sắp bốc khói như ấm nước rồi đấy! Hỏi mình chuyện phòng hoặc Vũng Tàu đi, mình lấy lại phong độ ngay."),
    ("happy", "Môn này Bé Bông xin nhường ghế cho chuyên gia. Đến môn chọn phòng thì cho mình lên bảng nhé!"),
)


class DialogueFollowups:
    def __init__(self, run_dir):
        self.router = Router.load(run_dir / "intent.pt")

    def predict(self, message):
        label, _ = self.router.predict(message)
        return None if label in {"other", "khong_ro"} else label

    @staticmethod
    def playful(message, answer):
        index = zlib.crc32(normalize_message(message).encode("utf-8")) % len(PLAYFUL_REPLIES)
        mood, text = PLAYFUL_REPLIES[index]
        return {**answer, "mood": mood, "style": "playful", "source": "fixed", "text": text}
