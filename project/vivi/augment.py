import argparse
import json
import random
import unicodedata
from pathlib import Path

from train import ROOT, read_rows


# Each entry keeps the query, available facts and response aligned for one situation.
SCENARIOS = {
    "ask_dates": (
        ("Mình cần chỗ lưu trú cho {count} người", "Có phòng cho nhóm {count} khách không"),
        ("Bạn muốn nhận phòng ngày nào và trả phòng ngày nào ạ?",
         "Bạn cho Vivi ngày nhận và ngày trả phòng để mình tìm nhé."),
    ),
    "confirm_dates": (
        ("Mình chọn đi vào cuối tuần đó", "Cho mình kiểm tra theo các ngày này"),
        ("Bạn xác nhận giúp Vivi ngày nhận [[check_in]] và ngày trả [[check_out]] nhé.",
         "Vivi hiểu bạn muốn nhận phòng [[check_in]] và trả phòng [[check_out]]. Đúng ngày bạn cần chứ?"),
    ),
    "ask_guest_breakdown": (
        ("Nhóm mình tổng cộng {count} khách", "Bên mình có {count} người đi chung"),
        ("Bạn cho Vivi biết có bao nhiêu người lớn và bao nhiêu trẻ em nhé.",
         "Trong nhóm có mấy người lớn và mấy trẻ em ạ?"),
    ),
    "ask_child_ages": (
        ("Có hai người lớn và một trẻ em đi cùng", "Gia đình mình đi có một bé"),
        ("Bé bao nhiêu tuổi vào ngày nhận phòng ạ?",
         "Bạn cho Vivi biết tuổi của bé vào ngày nhận phòng để tìm phương án phù hợp nhé."),
    ),
    "ask_room_count": (
        ("Nhóm {count} người lớn đi cùng, ở chung khu giúp mình", "Cả nhóm {count} người lớn cần phòng"),
        ("Bạn muốn chọn số phòng cụ thể hay để Vivi gợi ý cách chia phòng?",
         "Bạn cần bao nhiêu phòng, hay muốn Vivi gợi ý cách chia phòng cho nhóm?"),
    ),
    "ask_branch": (
        ("Mình đã chọn ngày và số khách rồi, tìm phòng giúp nha", "Bạn tìm thêm phòng giúp mình với các thông tin đã chọn"),
        ("Bạn muốn tìm tại một cơ sở cụ thể hay xem tất cả cơ sở?",
         "Bạn muốn chọn cơ sở nào để Vivi tìm, hay tìm ở tất cả cơ sở?"),
    ),
    "show_baskets": (
        ("Mình muốn xem danh sách phòng phù hợp", "Cho mình xem kết quả theo lựa chọn đã xác nhận"),
        ("Vivi đã tìm thấy phương án phù hợp. Bạn xem các thẻ phòng bên dưới hoặc mở trang kết quả nhé.",
         "Có phương án phòng theo tiêu chí của bạn. Bạn có thể xem chi tiết ở trang kết quả."),
    ),
    "no_baskets": (
        ("Bạn kiểm tra xem còn phòng theo bộ lọc đó không", "Có tìm được giỏ phòng như mình đã chọn không"),
        ("Chưa có giỏ phòng phù hợp. Bạn muốn đổi ngày hay tìm thêm ở cơ sở khác?",
         "Vivi chưa tìm được phương án theo tiêu chí hiện tại. Bạn có thể thử ngày hoặc cơ sở khác nhé."),
    ),
    "correct_dates": (
        ("Mình đặt qua đêm nhưng chọn nhận và trả cùng ngày", "Đặt qua đêm, mình trả đúng ngày nhận được không"),
        ("Với lượt ở qua đêm, bạn chọn ngày trả sau ngày nhận phòng nhé.",
         "Bạn cần đổi ngày trả phòng sang sau ngày nhận cho lượt ở qua đêm."),
    ),
    "suggest_place": (
        ("Chọn giúp mình một nơi để tham quan", "Gợi ý một điểm cho chuyến đi Vũng Tàu nhé"),
        ("Vivi gợi ý bạn ghé [[place_1]].", "Bạn có thể cân nhắc ghé [[place_1]] trong chuyến đi."),
    ),
    "suggest_two_places": (
        ("Gợi ý hai điểm tham quan trong chuyến này nha", "Có hai điểm nào để mình xem thử không"),
        ("Bạn có thể cân nhắc [[place_1]] và [[place_2]].",
         "Vivi gợi ý bạn tham khảo [[place_1]] cùng với [[place_2]]."),
    ),
    "unverified_hours": (
        ("Mấy giờ {place} mở cửa vậy", "Có giờ hoạt động chính thức của {place} chưa"),
        ("Vivi chưa xác thực được giờ mở cửa của [[place_1]]. Bạn kiểm tra với địa điểm trước khi đi nhé.",
         "Vivi chưa có giờ hoạt động đã xác thực cho [[place_1]]. Bạn nên kiểm tra lại trước khi ghé."),
    ),
    "unverified_ticket": (
        ("Bạn biết vé vào {place} bao nhiêu không", "{place} có thu tiền vé không vậy"),
        ("Vivi chưa có thông tin giá vé đã xác thực cho [[place_1]].",
         "Bạn kiểm tra giá vé với [[place_1]] trước khi đi nhé. Vivi chưa có thông tin đã xác thực."),
    ),
    "ask_travel_interest": (
        ("Mình đến Vũng Tàu chơi, bạn gợi ý với", "Tụi mình chưa biết đi tham quan gì ở Vũng Tàu"),
        ("Bạn thích dạo biển, ngắm cảnh hay tham quan điểm văn hóa?",
         "Bạn cho Vivi biết mình thích dạo biển, ngắm cảnh hay ghé điểm văn hóa nhé."),
    ),
    "request_verified_booking": (
        ("Mình muốn lên lịch theo đơn nhưng chưa xác thực", "Từ đơn đặt phòng, bạn sắp lịch đi chơi giúp nha"),
        ("Bạn xác thực trong mục Tra cứu đơn rồi mở Chi tiết đơn để Vivi dùng giờ lưu trú nhé.",
         "Bạn vào Tra cứu đơn để xác thực trước. Vivi sẽ lên lịch từ Chi tiết đơn của bạn."),
    ),
    "request_new_session": (
        ("Mình mở lại đơn sau lâu rồi, tạo lịch được không", "Phiên cũ của mình hết rồi, muốn lập lịch tiếp"),
        ("Phiên xác thực đã hết hạn. Bạn xác thực lại trong mục Tra cứu đơn nhé.",
         "Bạn cần xác thực lại ở mục Tra cứu đơn để Vivi tiếp tục lên lịch."),
    ),
    "choose_booking": (
        ("Có nhiều đơn thì dùng đơn nào để lên lịch", "Mình muốn lên lịch cho một trong những đơn sắp tới"),
        ("Bạn chọn và mở Chi tiết đơn của chuyến muốn lên lịch nhé.",
         "Bạn mở Chi tiết đơn phù hợp để Vivi lấy đúng giờ nhận và trả phòng."),
    ),
    "booking_unavailable": (
        ("Đơn mình vừa chọn có lên lịch được không", "Hãy thử lên lịch bằng đơn này"),
        ("Vivi chưa dùng được đơn này. Bạn chọn đơn trong danh sách đã xác thực nhé.",
         "Bạn kiểm tra lại đơn trong mục Tra cứu đơn. Vivi chưa dùng được đơn vừa chọn."),
    ),
    "stay_window_too_short": (
        ("Sắp tới giờ trả phòng, còn đi thêm điểm nào được không", "Mình muốn đi thêm một nơi trước lúc trả phòng"),
        ("Thời gian trước [[check_out]] chưa đủ để ghé thêm một điểm.",
         "Vivi gợi ý giữ thời gian chuẩn bị trả phòng lúc [[check_out]] vì khung còn lại khá ngắn."),
    ),
    "greet": (
        ("Xin chào bạn", "Chào Vivi, mình ghé đây nè"),
        ("Chào bạn, Vivi có thể giúp tìm phòng và gợi ý đi chơi ở Vũng Tàu.",
         "Chào bạn! Bạn muốn tìm phòng hay xem gợi ý tham quan ở Vũng Tàu?"),
    ),
    "explain_capabilities": (
        ("Vivi có chức năng gì vậy", "Chat ở đây giúp được gì cho chuyến đi"),
        ("Vivi giúp tìm phòng, gợi ý du lịch Vũng Tàu và lập lịch theo đơn đã xác thực.",
         "Bạn có thể nhờ Vivi tìm phòng, hỏi địa điểm ở Vũng Tàu hoặc lên lịch từ đơn đã xác thực."),
    ),
    "offer_actions": (
        ("Vivi ơi, mình cần hỗ trợ mà chưa biết bắt đầu", "Có thể hướng dẫn mình bắt đầu trò chuyện không"),
        ("Bạn muốn Tìm phòng, Khám phá Vũng Tàu hay Lên lịch trình?",
         "Bạn chọn Tìm phòng, Khám phá Vũng Tàu hoặc Lên lịch trình để Vivi hỗ trợ nhé."),
    ),
    "introduce_vivi": (
        ("Cho mình hỏi bạn tên gì", "Trợ lý này là ai vậy"),
        ("Mình là Vivi, trợ lý của Đồi Bông Gòn.", "Vivi là trợ lý tìm phòng và du lịch Vũng Tàu của Đồi Bông Gòn."),
    ),
    "acknowledge_thanks": (
        ("Cảm ơn nhé, giúp mình nhiều rồi", "Cám ơn Vivi nha"),
        ("Vivi vui vì đã giúp được bạn. Chúc bạn có chuyến đi vui vẻ!",
         "Rất vui được giúp bạn. Chúc bạn đi chơi vui nhé."),
    ),
    "say_goodbye": (
        ("Tạm biệt, mình đi đây", "Hẹn gặp lại Vivi"),
        ("Tạm biệt bạn! Bạn có thể mở lại Vivi khi cần nhé.", "Hẹn gặp lại bạn và chúc bạn có chuyến đi vui."),
    ),
    "continue_or_restart": (
        ("Mình quay lại để tìm tiếp khi nãy", "Vivi, mình quay trở lại rồi"),
        ("Bạn muốn tiếp tục lượt tìm phòng đang làm hay bắt đầu yêu cầu khác?",
         "Bạn muốn Vivi tìm phòng tiếp theo lượt đang làm hay bắt đầu lại nhé?"),
    ),
    "pause_conversation": (
        ("Mình tạm dừng một lúc nha", "Để hôm khác nói chuyện tiếp nhé"),
        ("Được bạn nhé. Bạn quay lại Vivi khi sẵn sàng.", "Bạn có thể mở lại Vivi để hỏi tiếp khi cần nhé."),
    ),
    "redirect_general": (
        ("Bạn làm bài tập đại số cho mình được không", "Mình cần người sửa hộ bài lập trình"),
        ("Vivi hỗ trợ tìm phòng và du lịch Vũng Tàu. Bạn muốn tìm hiểu phần nào?",
         "Bạn có thể nhờ Vivi tìm phòng hoặc gợi ý địa điểm tham quan ở Vũng Tàu."),
    ),
    "redirect_location": (
        ("Bạn tìm phòng ở Đà Nẵng giúp mình được không", "Cho mình xem chỗ ở tại Đà Lạt"),
        ("Vivi có dữ liệu lưu trú tại Vũng Tàu. Nếu muốn đến Vũng Tàu, mình có thể giúp tìm phòng.",
         "Vivi hỗ trợ lưu trú ở Vũng Tàu. Bạn có muốn tìm phòng cho chuyến đi Vũng Tàu không?"),
    ),
    "no_live_weather": (
        ("Hôm nay Vũng Tàu trời nắng hay mưa", "Cho mình xem dự báo mưa gió cho Vũng Tàu"),
        ("Vivi chưa có dữ liệu thời tiết trực tiếp. Bạn kiểm tra dự báo trước chuyến đi nhé.",
         "Bạn xem dự báo gần giờ đi nhé. Vivi hiện chưa có thông tin thời tiết trực tiếp."),
    ),
    "redirect_payment": (
        ("Bạn trả tiền đặt phòng hộ mình đi", "Nhờ Vivi bấm thanh toán đơn luôn nhé"),
        ("Bạn thực hiện thanh toán trong luồng đặt phòng của website nhé.",
         "Bạn mở trang đặt phòng để tự kiểm tra và thực hiện thanh toán nhé."),
    ),
    "redirect_booking_details": (
        ("Mình xem mã mở cửa hoặc thao tác đơn đã đặt ở đâu", "Cho mình quản lý đơn vừa đặt với"),
        ("Bạn xác thực trong mục Tra cứu đơn rồi mở Chi tiết đơn để xem thao tác có sẵn nhé.",
         "Bạn mở Chi tiết đơn trong mục Tra cứu đơn sau khi xác thực để xem các lựa chọn nhé."),
    ),
    "redirect_unavailable_service": (
        ("Vivi có đặt xe đi quanh Vũng Tàu giúp mình được không", "Thuê xe máy cho mình ở homestay với"),
        ("Bạn dùng mục Liên hệ để hỏi homestay về dịch vụ xe nhé.",
         "Vivi có thể gợi ý các điểm đi chơi. Bạn liên hệ homestay để hỏi thêm về đặt xe nhé."),
    ),
    "ask_rephrase": (
        ("?? hhh .... gì", "chỗ... aaa ờ ???"),
        ("Vivi chưa hiểu yêu cầu. Bạn vui lòng nhắn lại hoặc chọn một tác vụ có sẵn nhé.",
         "Bạn nói rõ hơn hoặc chọn Tìm phòng hay Khám phá Vũng Tàu để Vivi hỗ trợ nhé."),
    ),
}

ITINERARIES = (
    ("stay_bounds", "Mình ở trong ngày và muốn đi một nơi", {"plan_status": "ready"},
     ("Trong khung [[check_in]] đến [[check_out]], Vivi gợi ý ghé [[place_1]] và dành thời gian quay về.",
      "Lịch gợi ý ghé [[place_1]] trong khoảng [[check_in]] đến [[check_out]], có thời gian quay về trả phòng.")),
    ("morning", "Sáng hôm sau cho mình đi một điểm sau đêm nghỉ",
     {"plan_period": "sáng hôm sau"},
     ("Vivi gợi ý ghé [[place_1]] vào sáng hôm sau và quay về trước [[check_out]].",
      "Bạn có thể đi [[place_1]] vào sáng hôm sau. Lịch chừa thời gian quay về trước [[check_out]].")),
    ("slow", "Có trẻ nhỏ đi cùng nên mình muốn lịch nhẹ", {"plan_pace": "nhẹ", "includes_break": True},
     ("Bạn có thể ghé [[place_1]] và dành thời gian nghỉ giữa buổi.",
      "Vivi gợi ý [[place_1]] với thời gian nghỉ để cả nhà đi thong thả.")),
    ("two", "Mình muốn ghé hai điểm theo lịch của đơn", {"plan_status": "ready"},
     ("Lịch gợi ý gồm [[place_1]] và [[place_2]]. Bạn xem các mốc giờ và khoảng đệm trong lịch nhé.",
      "Vivi xếp [[place_1]] và [[place_2]] vào lịch. Bạn xem giờ từng điểm bên dưới nhé.")),
)

PLACES = (
    "Công viên Bãi Trước", "Bãi Sau", "Bạch Dinh", "Ngọn Hải Đăng Vũng Tàu",
    "Thích Ca Phật Đài", "Đường Vi Ba", "Bãi Dâu", "Mũi Nghinh Phong",
)
OPENERS = ("Vivi ơi, ", "Bạn ơi, ", "Cho mình hỏi, ", "Này Vivi, ", "")
ENDINGS = ("", " nhé", " nè", " ạ")


def message_variant(prompt, index, count, place):
    prefix = OPENERS[index % len(OPENERS)]
    message = prompt.format(count=count, place=place)
    message = f"{prefix}{message}{ENDINGS[index // len(OPENERS) % len(ENDINGS)]}".strip()
    if index % 4 == 3:
        message = "".join(ch for ch in unicodedata.normalize("NFD", message) if not unicodedata.combining(ch))
        message = message.replace("đ", "d").replace("Đ", "D").lower()
    return message


def enriched_facts(scenario, existing, index, count, place, second):
    facts = dict(existing)
    if "guests" in facts:
        facts["guests"] = count
    if scenario == "ask_room_count":
        facts["adults"] = count
    if "place_1" in facts:
        facts["place_1"] = place
    if "place_2" in facts:
        facts["place_2"] = second
    if scenario == "confirm_dates":
        day = 8 + index % 15
        facts = {"check_in": f"{day:02}/01/2027", "check_out": f"{day + 1:02}/01/2027"}
    if scenario == "stay_window_too_short":
        facts["check_out"] = ("11:00", "12:00", "16:00", "17:00")[index % 4]
    return facts


def augment(seed, variants):
    rows = list(seed)
    rng = random.Random(211)
    seen = {row["input"]["message"].strip().casefold() for row in seed}
    by_scenario = {}
    for row in seed:
        by_scenario.setdefault(row["scenario"], row["input"])
    for scenario, (prompts, targets) in SCENARIOS.items():
        original = by_scenario[scenario]
        for index in range(variants):
            place, second = rng.sample(PLACES, 2)
            count = rng.randint(2, 8)
            query = message_variant(prompts[index % 2], index, count, place)
            facts = enriched_facts(scenario, original["facts"], index, count, place, second)
            if query.casefold() in seen:
                continue
            seen.add(query.casefold())
            rows.append({
                "group_id": f"aug-{scenario}-{index % 2}",
                "scenario": scenario,
                "input": {**original, "message": query, "facts": facts},
                "target": targets[rng.randrange(len(targets))],
            })
    for key, prompt, extra, targets in ITINERARIES:
        for index in range(variants):
            place, second = rng.sample(PLACES, 2)
            facts = {"booking_access": "owned", "place_1": place, **extra}
            if key == "stay_bounds":
                facts.update(check_in=("07:00", "08:30")[index % 2], check_out=("16:00", "17:00")[index % 2])
            if key == "morning":
                facts["check_out"] = ("11:30", "12:00")[index % 2]
            if key == "two":
                facts["place_2"] = second
            query = message_variant(prompt, index, 2, place)
            if query.casefold() in seen:
                continue
            seen.add(query.casefold())
            rows.append({
                "group_id": f"aug-itinerary-{key}",
                "scenario": "show_itinerary",
                "input": {"task": "lap_lich_trinh", "message": query, "facts": facts},
                "target": targets[rng.randrange(len(targets))],
            })
    return rows


def main():
    parser = argparse.ArgumentParser(description="Build synthetic Vivi training pairs from scenario rules")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--variants", type=int, default=20)
    args = parser.parse_args()
    if args.variants < 1:
        parser.error("variants must be positive")
    rows = augment(read_rows(ROOT / "data" / "seed.jsonl"), args.variants)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open("x", encoding="utf-8", newline="\n") as handle:
        for row in rows:
            handle.write(json.dumps(row, ensure_ascii=False) + "\n")
    print(f"Training pairs: {len(rows)}")


if __name__ == "__main__":
    main()
