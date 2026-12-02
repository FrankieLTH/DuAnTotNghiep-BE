# Checklist demo & giới hạn kỹ thuật

Cập nhật: 2026-11-29. Dùng cùng `docs/REVIEW-FEEDBACK-PLAN.md`.

## 1. Trước khi demo

- [ ] Điện thoại/Termux online, `sshd` chạy, QEMU tmux `vm` chạy, cloudflared tmux `tunnel` chạy.
- [ ] PC cùng LAN hoặc Cloudflare Access đã login: `ssh duanmoi-lan` / `ssh duanmoi`.
- [ ] Server `.env` có:
  - `PAYOS_DEMO_MODE=true`
  - `PAYOS_DEMO_AMOUNT=2000`
- [ ] Đã chạy `cd project/backend && npm run db:spare-rooms` trên server (tạo phòng SPARE hidden).
- [ ] Đã chạy `database/add_customer_identity.sql` trên DB server (3 cột nullable cho tài khoản khách).
- [ ] Deploy commit mới nhất bằng `deploy-vm.sh`.
- [ ] `curl http://127.0.0.1:3000/api/apartments` và `curl http://127.0.0.1/` trả 200.
- [ ] `grep -c ERROR /tmp/backend.log` không tăng bất thường.

## 2. Luồng demo gợi ý

1. **Tìm kiếm chặn quá khứ**: chọn ngày nhận trước hôm nay → ô ngày `min` chặn + API trả 400 nếu gọi thẳng.
2. **Đặt phòng**: chọn 2 đêm → giá thị trường hiển thị đúng → sang bước thanh toán.
3. **PayOS demo**: bấm thanh toán → PayOS thu **2.000đ**; sau webhook đơn chuyển `confirmed`, PIN khách hiển thị theo điều kiện.
4. **Tra cứu email chưa có đơn**: nhập email lạ → báo ngay “Email này chưa có đơn đặt phòng” (không gửi OTP).
5. **Khách quay lại**: đặt lần 2 bằng email cũ → OTP → form tự điền tên/SĐT từ hồ sơ.
   - **Tài khoản sau thanh toán đầu tiên**: thanh toán xong → popup “Bạn có muốn đăng ký tài khoản luôn không?”. Bấm “Để sau”/ra ngoài/Escape → đóng, không hỏi lại trong phiên.
   - Bấm “Tạo tài khoản” → sang tab Thông tin cá nhân, họ tên/SĐT/ngày sinh/CCCD đã điền sẵn; sửa nếu cần rồi bấm “Xác nhận thông tin”.
   - Đăng xuất → nhập lại email + OTP → vào tài khoản, thấy 3 tab Đơn/Ưu đãi/Hồ sơ; không có mật khẩu.
   - Đặt phòng khi đã đăng nhập → thông tin người đặt và slot đầu tự điền từ hồ sơ.
6. **Đổi phòng (admin)**:
   - Chọn phòng bảo trì → 409.
   - Chọn sai loại → 400.
   - Chọn phòng đã có khách trùng ngày → 409.
   - Chọn phòng trống cùng loại → 200.
7. **Phòng dự phòng**: Admin → Phòng → bấm **Hiện** phòng `SP-*` (SPARE) → đổi booking sang phòng đó → bấm **Ẩn** lại.
8. **Dashboard admin** (Phase 3A): doanh thu, booking, công suất, series, chi nhánh lấy từ DB thật; không còn hardcode.
9. **Vouchers/Staff/AuditLogs** (Phase 3B): kiểm tra dữ liệu lấy từ API, không phải local-state.
10. **Khách hàng (admin)**: thêm → sửa họ tên/SĐT/ngày sinh/CCCD → ẩn/hiện → chặn/mở khóa; lịch sử booking hiển thị số tiền thật.

## 3. Test tự động

```powershell
cd project/backend
npm run test:account       # tài khoản không mật khẩu + tạo từ đơn đã thanh toán (12 checks)
npm run test:review        # past-date + lookup + spare room + room-change (10 checks)
npm run test:room-change   # riêng đổi phòng
npm run test:voucher
npm run test:admin
npm run test:admin-customers
```

Kỳ vọng: tất cả `PASS`, exit code 0.

## 4. Giới hạn cần nói rõ khi bảo vệ

- **TTLock mô phỏng**: không gọi TTLock Cloud API; PIN sinh ngẫu nhiên, `cloud_pw_id` fake. UI quản lý khóa/AccessCodes đã ẩn theo góp ý; PIN khách vẫn giữ để demo self check-in.
- **PayOS demo**: thu 2.000đ nhưng ledger ghi giá trị booking thật với `payment_method='payos_demo'`; không sửa `BOOKINGS.total_price`.
- **Tra cứu email**: `lookup/check` báo ngay để đúng UX, có rate limit IP/email; đánh đổi là lộ việc email đã từng đặt phòng. Nếu cần chống dò email tuyệt đối, bỏ bước pre-check và chỉ báo sau OTP.
- **Schema local**: DB dev dùng một số bảng số ít (`transaction`, `customer`); `compat.sql` thêm view/cột tương thích. Không đổi schema mới.
- **Phòng dự phòng**: là phòng vật lý `is_hidden=1`, không bán online; admin phải Hiện → đổi → Ẩn.
- **Deploy**: server hiện offline; các bước deploy nằm trong skill `/deploy` và mục 5 của `REVIEW-FEEDBACK-PLAN.md`.

## 5. Việc còn lại sau demo

- Commit/push Phase 3A/3B của Codex (hiện chưa commit).
- Chạy `db:spare-rooms` trên server.
- Thêm `PAYOS_DEMO_MODE/AMOUNT` vào `.env` server.
- Chạy lại `test:review` trên server sau deploy.

- PIN email: admin issue/resend sends real email after payment + verification passed. Tested to quanpipi1999+pin-test@gmail.com (B102). Vouchers seeded 3 (WELCOME10/WEEKEND15/EARLY20). Admin staff create/update/reset/block tested with `npm run test:admin`.

- Chạy `database/update_vung_tau_locations.sql` trên DB server (đổi tên chi nhánh + staff Vũng Tàu; email manager giữ nguyên làm login ID).

- Chạy `database/fix_room_prices.sql` trên DB server (id=1 đang 1000 -> 600000; giữ 770k/800k).
- Chạy `npm run db:seed-vouchers` trên server (3 voucher mẫu).
- Chạy `npm run db:spare-rooms` trên server (24 phòng SPARE hidden).

- Voucher khách: dùng trang Ưu đãi & Voucher → chọn mã (WELCOME10/WEEKEND15/EARLY20) → chọn phòng → bước thanh toán mã tự điền/áp dụng; server kiểm tra hạn/lượt/đơn tối thiểu; bỏ mã hoàn lại tổng. Test `npm run test:voucher` 6/6 PASS.
