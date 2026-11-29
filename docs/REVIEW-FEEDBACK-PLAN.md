# Phân tích góp ý hội đồng & kế hoạch xử lý

Cập nhật: 2026-11-29. Tài liệu này tổng hợp hiện trạng code (kèm file:line) và hướng giải quyết cho 9 góp ý.

## 0. Kết luận nhanh

Dự án đã có đủ luồng đặt phòng, thanh toán PayOS, PIN, tra cứu và admin. Góp ý của hội đồng chủ yếu rơi vào 3 nhóm:

1. **Chặn dữ liệu sai & đồng bộ tồn kho**: ngày quá khứ, đổi phòng không kiểm tra trùng, phòng dự phòng.
2. **Hoàn thiện luồng khách**: tự tạo tài khoản lần đầu, prefill lần sau, tra cứu báo "không có đơn" ngay.
3. **Hoàn thiện admin & dọn tính năng mô phỏng**: thống kê thật, các màn hình đang local-state, bỏ/hiện các chức năng xoá–khoá, chế độ demo thanh toán 2.000đ.

Trước khi code cần chốt 4 quyết định ở mục 4.

## 1. Chi tiết từng góp ý

### 1.1. Tìm kiếm chặn ngày quá khứ

**Hiện trạng**
- `SearchBookingBar.tsx:291-299` và `:314-322`: hai `<input type="date">` không có `min`, không chặn quá khứ.
- `SearchBookingBar.tsx:128-131`: chỉ kiểm tra `checkOut <= checkIn`; ngày nhận trong quá khứ + ngày trả sau vẫn qua.
- `rooms.controller.ts:87` (`options`) và `:134,145` (`rooms/baskets`): chỉ kiểm tra định dạng và thứ tự, không so với hôm nay.
- `RoomDetailPage.tsx:106-109` có guard cho availability, nhưng `checkInDate` lấy thẳng từ URL (`:64-65`) nên có thể bypass lịch.
- `customer-bookings.service.ts:219-229`: nếu ngày nhận quá khứ, backend **âm thầm đổi** thành hôm nay rồi mới lưu → giá/ngày khách thấy khác đơn thật.
- `CheckoutPage.tsx:124-135`: ngày sai cũng bị tự sửa thay vì báo lỗi.

**Hướng giải quyết**
- Frontend: thêm `min={todayStr}` cho 2 input ngày; validate `checkIn >= today` trước khi submit; không tự sửa ngày.
- Backend: tạo helper dùng chung `assertStayDates(checkIn, checkOut, stayType)` (so với `bangkokDateString(new Date())`, check-out > check-in, số đêm tối đa) và gọi ở `options`, `baskets`, `recommendations`, `createGuestBooking`, admin hold.
- `createGuestBooking`: trả `400` khi ngày quá khứ thay vì clamp; nếu muốn giữ clamp thì phải trả về ngày đã điều chỉnh để FE hiển thị lại.
- Test: quá khứ → 400; hôm nay → OK; check-out bằng check-in → tùy `daytime`.

**File chính**: `SearchBookingBar.tsx`, `SearchResultPage.tsx`, `rooms.controller.ts`, `customer-bookings.service.ts`.
**Effort**: S (0.5–1 ngày). **Ưu tiên**: P0.

### 1.2. Đổi phòng và kiểm tra trùng ngày

**Hiện trạng (nghiêm trọng)**
- Admin UI gửi `new_room_id` tới `/admin/bookings/:id/edit-details` nhưng backend **không có route này** (`adminService.ts:967-990`; `admin.controller.ts:617-631` chỉ có `PUT bookings/:id`).
- Vì `editBookingDetails` bắt mọi lỗi rồi ghi localStorage simulator, UI vẫn báo "Đã cập nhật thành công" nhưng DB không đổi (`adminService.ts:992-1074`).
- Check trùng phòng trước khi lưu cũng chạy trên dữ liệu giả (`BookingsScreen.tsx:395`; `adminService.ts:928-937`).
- `editBooking` backend không nhận `room_id`; chỉ đổi `room_types_id`, còn `room_id` cũ vẫn gắn với phòng của loại cũ (`admin-booking.service.ts:884-979`, đặc biệt `:944-948`).
- Yêu cầu `change_room` phía khách chỉ kiểm tra loại phòng cùng chi nhánh và sức chứa, **không kiểm tra trống/trùng ngày** (`customer-management.service.ts:97-101`). Admin cũng không duyệt được `change_room` (`:216`: chỉ cancel/refund được approve) và không có luồng nghiệp vụ riêng.
- Auto-assign phòng có lỗi cột: dùng `room_types_id` trong khi schema là `room_type_id` (`auto-room-assignment.service.ts:74,183`); thiếu filter `is_hidden/deleted_at/housekeeping/room_blocks`; có thể gán cùng một phòng cho 2 dòng của cùng booking.

**Hướng giải quyết**
- Tạo một service chuẩn `changeRoom(bookingId, bookingRoomId, newRoomId, actor)` chạy trong transaction:
  1. lock booking + booking_rooms + candidate room;
  2. kiểm tra phòng thuộc đúng chi nhánh/loại, `status='available'`, không hidden/deleted, housekeeping clean;
  3. kiểm tra `room_blocks` giao thời gian;
  4. gọi `inventory.available(..., excludeBookingId=bookingId)` để chắc chắn không trùng booking khác;
  5. cập nhật `booking_rooms.room_id` (và pricing snapshot nếu đổi loại), ghi audit, phát realtime.
- Admin: thêm route `PUT /admin/bookings/:id/change-room` (hoặc `PATCH booking-rooms/:id/room`) và nối UI; bỏ simulator fallback ở production (fail rõ ràng).
- Khách: khi tạo request `change_room`, kiểm tra availability theo ngày; khi admin duyệt, gọi cùng service `changeRoom`.
- Sửa auto-assignment: đúng cột `room_type_id`, thêm filter hidden/deleted/housekeeping/blocks, dùng set `used` để không gán trùng.
- Test: trùng ngày → 409; phòng bảo trì; booking nhiều phòng; khác chi nhánh; race condition.

**File chính**: `admin-booking.service.ts`, `admin.controller.ts`, `auto-room-assignment.service.ts`, `customer-management.service.ts`, `adminService.ts`, `BookingsScreen.tsx`.
**Effort**: M–L (2–3 ngày). **Ưu tiên**: P0.

### 1.3. Mỗi loại thêm 1 phòng luôn trống (phòng dự phòng)

**Hiện trạng**
- Không có khái niệm phòng dự phòng. `Room` chỉ có `status`, `is_hidden`, `note`, `room_group_id`, `deleted_at`, `housekeeping` (`room.entity.ts:144-237`).
- `is_hidden` loại phòng khỏi mọi query bán; `status='maintenance'` cũng loại khỏi inventory; `room_blocks` là cơ chế chặn theo thời gian.
- `availability.service.ts:49-58` và `room-inventory.service.ts:16-17` chỉ lấy phòng `is_hidden=0`, `status='available'`.

**Hướng giải quyết (chọn 1)**
- **A. Thêm cột `rooms.is_spare` (khuyến nghị nếu được đổi schema)**: seed 1 phòng spare/loại; loại spare khỏi mọi query bán; admin được phép chọn spare khi đổi phòng; thêm toggle trong admin. Rõ nghĩa, dễ kiểm soát.
- **B. Không đổi schema**: cấu hình `RESERVE_ROOMS_PER_TYPE=1`, trừ 1 phòng khỏi số bán được trong availability. Đơn giản nhưng không có phòng vật lý cụ thể để đổi.
- **C. Data-only**: tạo phòng `is_hidden=1`, `note='SPARE'`; loại khỏi bán nhưng phải mở riêng đường admin chọn phòng hidden khi đổi. Ít xâm lấn schema nhưng dễ rối.

**File chính**: `room.entity.ts`, `availability.service.ts`, `room-inventory.service.ts`, migration/seed, admin room UI.
**Effort**: A: M; B/C: S–M. **Ưu tiên**: P1.

### 1.4. Bỏ chức năng xoá, mã khoá và ổ khoá

**Hiện trạng**
- Toàn backend chỉ có 3 DELETE: ẩn loại phòng (`admin.controller.ts:177`), soft-delete phòng (`:271`), xoá block bảo trì (`:417`). Không có DELETE cho lock/PIN/voucher/staff.
- UI xoá phòng: `RoomsScreen.tsx:357-369,1037-1044`; không có UI xoá loại phòng.
- Lock/PIN phần lớn **mô phỏng**: `locks.service.ts:28-70` tạo PIN random + `cloud_pw_id` giả; `remoteUnlock` giả lập (`:143-157`); `admin-lock-pin.service.ts` ghi DB thật nhưng không đồng bộ thiết bị, `resendPinEmail` không gửi mail (`:166-196`).
- `AccessCodesScreen.tsx` hoàn toàn local-state (`:76-241`), không gọi API; các endpoint lock-pin thật không được UI dùng.
- PIN khách (`customer-management.service.ts:119-192`) đọc DB thật nhưng có fallback PIN giả (`:179`).

**Cần chốt phạm vi** (xem mục 4). Các phương án:
1. Chỉ bỏ **nút xoá** (phòng) và giữ "Ẩn/Hiện" — ít rủi ro nhất.
2. Bỏ **màn hình quản lý khoá/PIN giả lập** (AccessCodes, cột khoá, assign lock, remote unlock) + nút xoá; giữ PIN khách như demo có nhãn "mô phỏng".
3. Bỏ toàn bộ PIN/khóa — sẽ mất điểm nhấn self check-in của đồ án; không khuyến nghị.

**Effort**: 1: S; 2: S–M; 3: M. **Ưu tiên**: P2 (sau khi chốt).

### 1.5. Kiểm tra book, đổi phòng

**Hiện trạng**
- Thiếu route `edit-details` và `cancel-paid-refund` → rơi vào simulator (`adminService.ts:990,2482`).
- Không có test cho đổi phòng/trùng ngày; test hiện có chủ yếu PayOS/account.
- Một số màn hình admin còn fallback localStorage che lỗi API.

**Hướng giải quyết**
- Bổ sung integration test: tạo booking → đổi phòng → trùng ngày/maintenance → hủy; admin giữ chỗ; auto-assign.
- Implement hoặc bỏ hẳn 2 route thiếu; không để simulator báo thành công giả.
- Kiểm tra lại totals/paid/remaining sau đổi phòng.

**Effort**: M. **Ưu tiên**: P0/P1.

### 1.6. Khách đặt lần đầu tự tạo tài khoản, lần sau tự điền thông tin

**Hiện trạng**
- Khi xác thực OTP purpose `booking`, backend tự tạo `CUSTOMER` nếu email chưa tồn tại (`customer-auth.service.ts:166-171`) nhưng **chưa kích hoạt**: không password, `email_verified_at`/`account_created_at` NULL.
- Login yêu cầu password + `email_verified_at` (`customer-account.service.ts:125`), nên tài khoản này chưa dùng được.
- Không có email mời đặt mật khẩu sau booking; chỉ có đăng ký thủ công cùng email (`customer-account.service.ts:59-96`). Admin "resend invite" chỉ ghi audit log, không gửi mail (`admin-customer.service.ts:405-421`).
- Prefill hiện chỉ chạy khi có token account/lookup (`CheckoutPage.tsx:257-272`); khách vừa OTP trong checkout không được điền lại; khách đi cùng không bao giờ được prefill.

**Hướng giải quyết**
- Sau `completeCheckout` lần đầu: tạo token đặt mật khẩu one-time, gửi email "Tạo mật khẩu" (tái dùng cơ chế code đăng ký hiện có hoặc thêm `POST /customer/auth/set-password/request|confirm`); khi đặt mật khẩu thì set `password_hash`, `email_verified_at`, `account_created_at`.
- Thêm trang tạo mật khẩu + link đăng nhập.
- Prefill: sau OTP verify trong checkout, gọi `/customer/me` và điền booker; thêm endpoint trả thông tin booker/khách lần trước (hoặc lưu defaults trên Customer) để prefill khách đi cùng.
- Bảo mật: token TTL, rate limit, không gửi mật khẩu trong email.

**Effort**: M (2–3 ngày). **Ưu tiên**: P1.

### 1.7. Tra cứu email chưa có đơn thì báo không có liền

**Hiện trạng**
- `requestOtp` cố tình trả cùng một response cho mọi email (chống dò email) — `customer-auth.service.ts:74-127`.
- `verifyOtp`: email không tồn tại → `has_bookings:false, customer:null` (`:172-175`); email tồn tại → trả session, **không bao giờ** trả `has_bookings` (`:177,195`).
- Frontend chỉ hiện banner "chưa có đơn" khi `!data.customer` (`CustomerAccountPage.tsx:71-80,104-109`). Khách đã có Customer row nhưng 0 đơn sẽ thấy danh sách rỗng, không phải thông báo ngay.

**Hướng giải quyết**
- Backend: tính `has_bookings` bằng `EXISTS` trên `BOOKINGS`/email và trả về trong `verifyOtp`.
- Frontend: nếu `has_bookings === false` → hiện ngay "Email này chưa có đơn đặt phòng" (sau OTP).
- Nếu yêu cầu "báo liền khi nhập email": thêm endpoint pre-check có rate limit; đánh đổi là lộ email tồn tại (phá chống enumeration). Cần chốt.

**Effort**: S (0.5 ngày). **Ưu tiên**: P0/P1.

### 1.8. Giá phòng thực tế nhưng khi thanh toán set 2.000đ

**Hiện trạng**
- Amount PayOS lấy từ `booking.total_price` trừ ví (`payments.service.ts:59,69`); mọi check so `state.amount`/`amountPaid` với payment/total (`:63,127,158-161,210`).
- Nếu ép gateway thu 2.000 mà payment.amount vẫn thật → fail check `:127`. Nếu ép cả payment.amount = 2.000 → `customerNetPaid` không đủ total, booking không confirmed, PIN không mở, refund/ledger/display lệch (chi tiết trong báo cáo khảo sát).

**Hướng giải quyết (khuyến nghị: demo mode có cờ)**
- Env `PAYOS_DEMO_MODE=true`, `PAYOS_DEMO_AMOUNT=2000`.
- Giữ `booking.total_price` thật; khi tạo link, `payment.amount = demo amount`; lưu `provider_data.real_amount`, `demo=true`; retry/consistency dùng demo amount.
- Khi PAID: đánh dấu payment paid; ghi transaction theo `real_amount` với `payment_method='payos_demo'` (để confirmed/PIN/refund hoạt động), hoặc ghi 2.000 + bút toán demo riêng — tùy cách hạch toán.
- UI checkout hiện tổng thật + banner "Demo: PayOS thu 2.000đ".
- Admin thống kê tách doanh thu demo/real (hoặc loại demo).
- Test: create link, webhook PAID, confirm, PIN, refund.

**Effort**: M (1–2 ngày). **Ưu tiên**: P0 (demo). **Cần chốt hạch toán**.

### 1.9. Hoàn thành thống kê & các phần chưa làm bên admin

**Hiện trạng**
- Dashboard: KPI/chart/checkout/branch table hardcode; chỉ refund là API thật (`DashboardScreen.tsx:51-126`); backend `getDashboardStats` không có route và số liệu bịa (`admin.service.ts:30-58`).
- Vouchers: local-state (`VouchersScreen.tsx:44-128`); backend có endpoint nhưng update thiếu `code/max_discount/hours` (`admin-catalog-staff.service.ts:129-161`).
- Staff: local-state; backend chỉ GET/PUT, thiếu create/reset-password/block (`admin.controller.ts:1065-1081`).
- AccessCodes: local-state; endpoint lock-pin thật không dùng (`AccessCodesScreen.tsx:76-241`).
- AuditLogs: local-state; endpoint GET thật không dùng (`AdminPage.tsx:44-142`; `admin.controller.ts:1083-1103`).
- Booking: thiếu route `edit-details`, `cancel-paid-refund` → simulator.
- Static: Support/Locations/Vouchers; AdminLayout branch list + đổi mật khẩu giả lập.

**Hướng giải quyết & thứ tự**
1. **Dashboard thật**: thêm `GET /admin/stats?from&to&branch` (doanh thu, số booking theo trạng thái, công suất, top loại phòng, series tháng); nối Dashboard; bỏ số hardcode.
2. **Vouchers**: nối API, bổ sung field còn thiếu; test tạo/sửa/tắt.
3. **AuditLogs**: nối `GET /admin/audit-logs` + filter.
4. **Staff**: thêm create/reset-password/block; nối UI.
5. **Bookings**: implement hoặc bỏ `edit-details`/`cancel-paid-refund`.
6. **AccessCodes**: nối lock-pin API hoặc bỏ theo mục 1.4.
7. **Static pages/AdminLayout**: cập nhật nội dung/API; bỏ simulator.

**Effort**: Dashboard M, Vouchers M, Staff M, Audit S, missing routes M. **Ưu tiên**: P2.

## 2. Roadmap đề xuất

**Phase 1 — P0, 2–3 ngày**
- 1.1 chặn ngày quá khứ (FE+BE).
- 1.7 tra cứu báo không có đơn.
- 1.8 demo PayOS 2.000.
- 1.2 đổi phòng + sửa auto-assign.
- Test trùng ngày/đổi phòng.

**Phase 2 — P1, 3–4 ngày**
- 1.6 tự tạo tài khoản + prefill.
- 1.3 phòng dự phòng.
- 1.5 bổ sung test booking/đổi phòng.

**Phase 3 — P2, 3–5 ngày**
- 1.9 dashboard thật, Vouchers, AuditLogs, Staff.
- Implement/bỏ route thiếu; tắt simulator fallback ở production.

**Phase 4 — P3, 1 ngày**
- 1.4 dọn xoá/khoá/PIN theo quyết định.
- Static pages, AdminLayout.

## 3. Rủi ro

- **Schema**: 1.3 và 1.6 có thể cần cột/bảng mới; trước đây DB được chốt. Cần xác nhận với giảng viên trước khi migrate.
- **Simulator fallback**: nhiều màn admin tự ghi localStorage khi API lỗi, khiến demo "thành công giả". Nên tắt ở production hoặc chỉ bật khi dev.
- **Chống dò email vs UX**: báo "không có đơn" ngay khi nhập email sẽ lộ email tồn tại.
- **Hạch toán demo 2.000**: nếu ghi nhận doanh thu thật sẽ sai số liệu; nếu chỉ ghi 2.000 thì refund/PIN/confirm phải xử lý riêng.
- **Test coverage**: thiếu test cho đổi phòng/trùng ngày; nên viết trước khi sửa.

## 4. Quyết định cần chốt

1. **Phạm vi "bỏ xoá, mã khoá, ổ khoá"**: (a) chỉ bỏ nút xoá; (b) bỏ UI quản lý khoá/PIN giả lập, giữ PIN khách demo; (c) bỏ toàn bộ PIN/khóa.
2. **Phòng dự phòng**: cho phép migration thêm `rooms.is_spare` (A), hay chỉ config giữ 1 phòng/loại không schema (B/C)?
3. **Thanh toán 2.000**: ghi nhận doanh thu thật với tag demo (khuyến nghị) hay chỉ ghi 2.000 và loại khỏi thống kê?
4. **Tra cứu**: báo "không có đơn" ngay khi nhập email (UX, lộ email tồn tại) hay sau OTP (giữ chống dò)?


---

## 5. Trạng thái triển khai (cập nhật 2026-11-29)

| # | Góp ý | Trạng thái | Bằng chứng |
|---|---|---|---|
| 1 | Chặn ngày quá khứ | **Xong** | SearchBookingBar `min` + validate; backend options/baskets/recommendations 400; test past 400 / future 200. Commit `24b3b40a`, timezone `0f4adb24`. |
| 2 | Đổi phòng + trùng ngày | **Xong** | API `PUT /admin/bookings/:id/edit-details` + `/change-room`; transaction check branch/type/hidden/status/block/overlap. Test `npm run test:room-change` PASS; maintenance 409, sai loại 400, trống 200, overlap 409. Commit `24b3b40a`. |
| 3 | Phòng dự phòng | **Xong phần code/data local** | `scripts/add-spare-rooms.cjs` tạo 1 phòng hidden/loại; đã tạo 24 phòng local. Server cần chạy `npm run db:spare-rooms` sau deploy. |
| 4 | Bỏ xoá/mã khoá/ổ khoá | **Xong phần UI** | Ẩn nút xoá phòng, menu AccessCodes, cột TTLock/battery/PIN, mục thu hồi chìa khoá. Giữ PIN khách (self check-in). Commit `24b3b40a`, `4cdfece7`. |
| 5 | Kiểm tra book/đổi phòng | **Xong test** | `project/backend/test/room-change.cjs` + `npm run test:room-change`. |
| 6 | Tài khoản lần đầu + prefill | **Xong (passwordless)** | OTP booking set `email_verified_at`; CheckoutPage prefill tên/SĐT sau OTP; Customer row lưu profile. Commit `b6fc126e`. |
| 7 | Tra cứu báo không có đơn ngay | **Xong** | `POST /customer/auth/lookup/check` trước khi gửi OTP; frontend hiện empty state ngay. Test: email có 2 đơn → true, email 0 đơn → false. Commit `b6fc126e`. |
| 8 | Giá thật, PayOS set 2.000 | **Xong code, chờ deploy** | `PAYOS_DEMO_MODE/AMOUNT`; PayOS thu 2.000, ledger ghi giá trị thật tag `payos_demo`. Server `.env` cần thêm 2 biến khi deploy. |
| 9 | Thống kê + admin chưa làm | **Codex đang làm Phase 3A/3B** | 3A: `/api/admin/dashboard-stats` đã verify trả đủ revenue/booking/occupancy/series/branches. 3B: Vouchers/Staff/AuditLogs. |

**Deploy đang chặn**: PC ở mạng 172.16.11.x, server `192.168.2.53:2222` không reachable; `pi.tulen.site` trả 530. Khi phone/Termux/QEMU/tunnel online:
1. Thêm `PAYOS_DEMO_MODE=true`, `PAYOS_DEMO_AMOUNT=2000` vào `.env` server.
2. `cd project/backend && npm run db:spare-rooms`.
3. Chạy `deploy-vm.sh` như skill `/deploy`.
4. Test: đặt phòng, PayOS 2.000, tra cứu email, đổi phòng trùng/không trùng, prefill khách cũ.

**Lưu ý báo cáo**: PIN/khóa vẫn mô phỏng (không gọi TTLock Cloud API); AccessCodes/lock CRUD đã ẩn khỏi UI. Nên ghi rõ trong phần giới hạn.

- [2026-11-29] Claude: Spare-room workflow verified locally: unhide SP-1-1 (room id 37) → change booking room → 200, room_id=37 → hide again. Room-change test PASS; lookup-check true/false PASS; dashboard-stats API verified.

- [2026-11-29] Claude: npm run test:review PASS 10/10 (past-date, future-date, lookup true/false, spare swap, room-change). Checklist demo: docs/DEMO-CHECKLIST.md.

- [2026-11-29] Claude: PIN email delivery implemented + tested (HTTP 201, lock_pin sent, audit SEND_LOCK_PIN_EMAIL, real email to plus alias). Vouchers seeded 3 rows; npm run test:admin PASS 5/5 (create/update/reset/block staff). npm run test:review PASS 10/10. PIN rule: after payment AND documents passed; if paid first, sent on admin approval.

- [2026-11-29] Claude: Voucher customer flow done: `/customer/vouchers`, `/customer/vouchers/apply`, `PUT/DELETE /customer/bookings/:id/voucher`; CheckoutPage voucher box; VouchersPage dynamic. `npm run test:voucher` PASS 6/6. Usage count increments on confirmed payment. Admin edit pending with voucher is an edge to guard later.
