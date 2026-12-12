# Quy tắc bảo vệ code AI Vivi (`[VIVI-LOCKED]`)

> **QUAN TRỌNG DÀNH CHO AI ASSISTANT & DEVELOPER:**
> Toàn bộ phần mã nguồn của trợ lý **AI Vivi** (đang triển khai theo `docs/VIVI-PLAN.md`, đã hoàn thành đến Bước 3/4) được đánh dấu bằng `[VIVI-LOCKED]`.
> **KHÔNG** chỉnh sửa, xóa, tái cấu trúc, bật (`VIVI_ENABLED=true`) hoặc sử dụng/gọi tới các module, API, component của Vivi trong các prompt/tác vụ thông thường, **TRỪ KHI** người dùng yêu cầu rõ ràng là làm việc với **Vivi** hoặc thực hiện theo **`docs/VIVI-PLAN.md`**.

## Danh sách file & khu vực được khóa (`[VIVI-LOCKED]`)

### 1. Thư mục & file riêng của Vivi (không đụng tới)
- `project/vivi/**` (toàn bộ mô hình PyTorch, script train/serve, dữ liệu và runs)
- `project/backend/src/modules/ai/**` (`ai.controller.ts`, `ai.module.ts`, `ai.service.ts`, `vivi.dto.ts`, `vivi-search.ts`, `vivi-itinerary.ts`, `vivi-itinerary-schedule.ts`, `vivi-itinerary-preferences.ts`)
- `project/backend/test/vivi-search.cjs`
- `project/backend/test/vivi-itinerary.cjs`
- `project/frontend/src/components/home/AIChatWidget.tsx`
- `project/frontend/src/components/home/ViviItinerary.tsx`

### 2. Điểm nối trong file dùng chung (giữ nguyên các khối `[VIVI-LOCKED:START]` ... `[VIVI-LOCKED:END]`)
- `project/backend/.env.example` (`VIVI_ENABLED`, `VIVI_MODEL_URL`)
- `project/backend/src/modules/customer/customer-bookings.service.ts` (method `itineraryStays`)
- `project/backend/src/modules/customer/customer.module.ts` (export `CustomerBookingsService` cho `AIModule`)
- `project/frontend/src/App.tsx` (import `AIChatWidget`, state `viviEnabled`, `tripRequest`, prop `onPlanTrip`, component `<AIChatWidget />`)
- `project/frontend/src/pages/BookingDetailPage.tsx` (prop `onPlanTrip`)
- `project/frontend/src/components/CustomerBookingDetail.tsx` (prop `onPlanTrip` và nút `Lên lịch đi chơi với Vivi`)
