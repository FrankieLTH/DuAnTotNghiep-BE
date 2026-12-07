# bé Bông

Nhánh `AI` chứa mã trợ lý bé Bông, widget React/CSS, ảnh, dữ liệu mẫu, mô hình đã huấn luyện, kiểm thử và tài liệu.

## Tích hợp vào website

[Bản vá `ai-feature.patch`](integration/ai-feature.patch) chứa toàn bộ thay đổi của tính năng, gồm các điểm nối với app, đặt phòng và tra cứu đơn. Bản vá được tạo từ mốc `ha/5.12` (`218b2b41`).

Trong repo đầy đủ, đứng trên nhánh cần tích hợp và bảo đảm cây làm việc sạch. Dùng một đường dẫn checkout chưa tồn tại.

```powershell
git fetch origin
git worktree add --detach ../be-bong-ai origin/AI
git am -3 ../be-bong-ai/integration/ai-feature.patch
```

Sau khi áp dụng bản vá, xem [cách chạy bé Bông](project/vivi/README.md) và [kế hoạch triển khai](docs/VIVI-PLAN.md).
