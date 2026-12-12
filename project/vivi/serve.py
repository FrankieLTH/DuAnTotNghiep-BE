# ============================================================================
# [VIVI-LOCKED] Khu vực code thuộc về AI Vivi (xem docs/VIVI-PLAN.md).
# KHÔNG chỉnh sửa, xóa hoặc sử dụng nếu không làm theo VIVI-PLAN.md.
# ============================================================================

import argparse
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import torch

from chat import ROOT, ViviChat
from scope_router import DEFAULT_SCOPE_RUN
from stay_policies import installed_policy_run
from tourism import installed_tourism_run


ROOM_SCENARIOS = {
    "ask_dates": {"missing": ["check_in", "check_out"]},
    "ask_guest_breakdown": {"missing": ["adults", "children"]},
    "ask_child_ages": {"missing": ["child_ages"]},
    "show_baskets": {"facts": {"room_status": "available"}},
    "no_baskets": {"facts": {"room_status": "no_match"}},
}


class ModelServer(ThreadingHTTPServer):
    def __init__(self, port, chat, rooms):
        super().__init__(("127.0.0.1", port), ModelHandler)
        self.chat = chat
        self.rooms = rooms


class ModelHandler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(5)

    def send_json(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format, *args):
        # Application messages are never written to request logs.
        return

    def do_GET(self):
        if self.path == "/health":
            self.send_json(200, {"ready": True})
        else:
            self.send_json(404, {"error": "not found"})

    def do_POST(self):
        if self.path not in ("/reply", "/room-reply", "/itinerary-reply"):
            self.send_json(404, {"error": "not found"})
            return
        if self.headers.get_content_type() != "application/json":
            self.send_json(415, {"error": "expected JSON"})
            return
        try:
            length = int(self.headers.get("Content-Length", ""))
            if not 0 < length <= 4096:
                raise ValueError("invalid length")
            payload = json.loads(self.rfile.read(length))
            if self.path == "/itinerary-reply":
                places = payload["places"]
                if not isinstance(places, list) or not 1 <= len(places) <= 2:
                    raise ValueError("invalid places")
                if not all(isinstance(place, str) and 1 <= len(place.strip()) <= 100 for place in places):
                    raise ValueError("invalid place name")
                self.send_json(200, self.server.rooms.describe_itinerary(places))
                return
            message = payload["message"]
            if not isinstance(message, str) or not 0 < len(message.strip()) <= 500:
                raise ValueError("invalid message")
            if self.path == "/room-reply":
                scenario = payload["scenario"]
                context = ROOM_SCENARIOS[scenario]
        except (KeyError, TypeError, ValueError, TimeoutError):
            self.send_json(400, {"error": "invalid request"})
            return
        if self.path == "/reply":
            self.send_json(200, self.server.chat.reply(message))
        else:
            self.send_json(200, self.server.rooms.compose(scenario, "tim_phong", message, context))


def main():
    parser = argparse.ArgumentParser(description="Run Vivi inference on local loopback")
    parser.add_argument("--port", type=int, default=18082)
    parser.add_argument("--run", type=Path, default=ROOT / "runs" / "round-3-typos")
    parser.add_argument("--room-run", type=Path, default=ROOT / "runs" / "round-2-conditioned")
    parser.add_argument("--router", type=Path, default=ROOT / "runs" / "typo-router.pt")
    parser.add_argument("--policy-run", type=Path, default=installed_policy_run())
    parser.add_argument("--scope-run", type=Path, default=DEFAULT_SCOPE_RUN)
    parser.add_argument("--tourism-run", type=Path, default=installed_tourism_run())
    parser.add_argument("--dialogue-run", type=Path)
    args = parser.parse_args()
    torch.set_num_threads(2)
    chat = ViviChat(args.run, args.router, args.policy_run, args.scope_run, args.tourism_run, args.dialogue_run)
    with ModelServer(args.port, chat, ViviChat(args.room_run, args.router)) as server:
        print(f"Vivi model ready on http://127.0.0.1:{args.port}", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    main()
