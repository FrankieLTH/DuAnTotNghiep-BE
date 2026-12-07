# [VIVI-LOCKED] Thư mục AI Vivi

Toàn bộ thư mục `project/vivi/` thuộc về phần triển khai AI Vivi theo kế hoạch tại [`docs/VIVI-PLAN.md`](../../docs/VIVI-PLAN.md).

- **Dev khác:** Không chỉnh sửa, xóa, di chuyển hoặc phụ thuộc vào thư mục này trong các tính năng thông thường của website.
- **AI / Prompt khác:** Không đọc, sửa hoặc sử dụng mô hình/dịch vụ Vivi nếu người dùng không yêu cầu thực hiện theo `docs/VIVI-PLAN.md`.

### Chạy bé Bông từ trọng số đã huấn luyện

Nhánh AI chứa hai checkpoint dùng cho sinh câu, tokenizer và bộ nhận diện ý định đã huấn luyện trên CPU. Các file mặc định của `serve.py` nằm trong `runs/round-2-conditioned` và `runs/round-3-typos`, cùng `runs/typo-router.pt`.

Từ thư mục `project/vivi`, tạo môi trường Python 3.12, cài thư viện và chạy dịch vụ.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-cpu.txt
.\.venv\Scripts\python.exe serve.py
```

Dùng cấu hình MySQL và Redis local hiện có của backend. Đặt hai biến sau trong `project/backend/.env` khi cần bật bé Bông.

```dotenv
VIVI_ENABLED=true
VIVI_MODEL_URL=http://127.0.0.1:18082
```

Từ `project/backend`, chạy `npm ci`, `npm run build` rồi `node --require ./register-paths.cjs ./dist/backend/src/main.js`. Từ `project/frontend`, chạy `npm ci` và `npm run dev`.

### Dữ liệu kiểm thử tình huống đặt phòng

[booking-edge-cases.jsonl](data/booking-edge-cases.jsonl) gồm các mẫu tin nhắn tiếng Việt có dấu và không dấu, một hoặc nhiều lượt. Mỗi ca có tình huống, cụm trả lời mong đợi và bước hội thoại sau cùng. Ca kiểm tra tồn phòng có thêm dữ kiện giả lập `available` là số phòng còn trống lớn nhất tại một cơ sở. Ca ngày tháng mặc định dùng mốc 07/12/2026 lúc 10:00 theo giờ Việt Nam, trừ khi chỉ định `now`.

NestJS kiểm tra ngày, số khách và số phòng trước khi tìm giỏ. Tồn phòng khi chạy trên website được lấy từ MySQL theo thời gian ở. Tập JSONL này dùng để kiểm thử hội thoại ở tầng ứng dụng. Sau khi build tại `project/backend`, chạy `node --test test/vivi-search.cjs`.
