# [VIVI-LOCKED] Thư mục AI Vivi

Toàn bộ thư mục `project/vivi/` thuộc về phần triển khai AI Vivi theo kế hoạch tại [`docs/VIVI-PLAN.md`](../../docs/VIVI-PLAN.md).

- **Dev khác:** Không chỉnh sửa, xóa, di chuyển hoặc phụ thuộc vào thư mục này trong các tính năng thông thường của website.
- **AI / Prompt khác:** Không đọc, sửa hoặc sử dụng mô hình/dịch vụ Vivi nếu người dùng không yêu cầu thực hiện theo `docs/VIVI-PLAN.md`.

### Huấn luyện nhóm câu hỏi nội quy lưu trú

[stay-policies.json](data/stay-policies.json) chứa năm nhóm về thú cưng, thức ăn mang từ ngoài vào, đặt món chay, phí ăn uống và giặt ủi, cùng việc chơi đàn và ca hát. Tập dữ liệu chia riêng các câu huấn luyện, validation, kiểm tra và câu ngoài nhóm.

Từ thư mục `project/vivi` có sẵn môi trường Python, có thể tái lập lần huấn luyện trong một thư mục mới.

```powershell
.\.venv\Scripts\python.exe train_stay_policies.py --output runs/stay-policies-recheck
.\.venv\Scripts\python.exe serve.py --policy-run runs/stay-policies-recheck
```

Bản local mặc định nạp `runs/stay-policies-v4` khi đã có báo cáo `policy-evaluation.json` và dùng V2 nếu chưa có V4. Bộ nhận diện có thể chọn nhiều chủ đề trong một lượt hoặc đề nghị khách làm rõ phụ phí. Bộ giải mã GRU sinh câu trả lời. Dịch vụ đối chiếu câu sinh với nội quy đã duyệt. Các yêu cầu ngoài nhóm tiếp tục qua luồng chat ban đầu.

Tái lập bản nhiều chủ đề từ [tập câu mở rộng](data/stay-policy-expansion.json). Dùng thư mục đầu ra mới cho mỗi vòng.

```powershell
.\.venv\Scripts\python.exe optimize_stay_policies.py --device cpu --hidden-size 48 --output runs/stay-policies-recheck
.\.venv\Scripts\python.exe serve.py --policy-run runs/stay-policies-recheck
```

Để chạy huấn luyện trên GPU, dùng Python trong môi trường CUDA riêng đã được cài ở `runs/.cuda-venv` và đổi tham số thành `--device cuda`. Vòng benchmark dùng PyTorch 2.9.1 CUDA 12.6. Cả hai checkpoint đều được đánh giá và nạp lại trên CPU. [Gói PyTorch CUDA](https://pytorch.org/get-started/previous-versions/#v291)

### Dữ liệu kiểm thử tình huống đặt phòng

[booking-edge-cases.jsonl](data/booking-edge-cases.jsonl) gồm các mẫu tin nhắn tiếng Việt có dấu và không dấu, một hoặc nhiều lượt. Mỗi ca có tình huống, cụm trả lời mong đợi và bước hội thoại sau cùng. Ca kiểm tra tồn phòng có thêm dữ kiện giả lập `available` là số phòng còn trống lớn nhất tại một cơ sở. Ca ngày tháng mặc định dùng mốc 07/12/2026 lúc 10:00 theo giờ Việt Nam, trừ khi chỉ định `now`.

NestJS kiểm tra ngày, số khách và số phòng trước khi tìm giỏ. Tồn phòng khi chạy trên website được lấy từ MySQL theo thời gian ở. Tập JSONL này dùng để kiểm thử hội thoại ở tầng ứng dụng. Sau khi build tại `project/backend`, chạy `node --test test/vivi-search.cjs`.

### Huấn luyện câu ngoài phạm vi

[out-of-scope.json](data/out-of-scope.json) chứa 300 câu tiếng Việt thuộc 15 nhóm. Mỗi nhóm có 14 câu huấn luyện, 3 câu validation và 3 câu kiểm tra. [scope-boundaries.json](data/scope-boundaries.json) bổ sung ví dụ gần với luồng website. [scope-release.json](data/scope-release.json) là tập kiểm tra cuối, tách khỏi dữ liệu huấn luyện và các bộ trước.

```powershell
.\.venv\Scripts\python.exe train_scope.py --multiclass --hidden-size 48 --output runs/scope-recheck
.\.venv\Scripts\python.exe serve.py --scope-run runs/scope-recheck
```

Vòng được chọn dùng GPU với `--device cuda`. Có thể dùng `--reuse-generator` để so sánh các bộ nhận diện bằng cùng bộ sinh văn bản. Web local mặc định nạp `runs/out-of-scope-v1`. Khi nhận ra câu ngoài phạm vi, bé Bông gợi ý các tác vụ website hỗ trợ và giữ thông tin của lượt tìm phòng đang dở.

### Huấn luyện hỏi đáp về địa điểm Vũng Tàu

[Nguồn dữ liệu và lệnh chạy](data/vung-tau-sources/README.md) mô tả danh mục địa điểm và cách tái tạo tập hỏi đáp. Dịch vụ tự nạp `runs/tourism-v1` khi có đủ tệp, hoặc có thể chọn checkpoint bằng `--tourism-run`.
