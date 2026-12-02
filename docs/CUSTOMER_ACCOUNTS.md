# Tài khoản khách hàng không mật khẩu

Cập nhật: 2026-11-29. Luồng này thay thế đăng nhập/đăng ký bằng mật khẩu phía khách.

## Luồng chính

- Khách nhập email đã dùng để đặt phòng; hệ thống gửi OTP 6 số qua email.
- OTP xác thực xong:
  - email đã có tài khoản → mở phiên tài khoản;
  - email chưa có tài khoản → mở phiên tra cứu, chỉ xem được các đơn thuộc email đó.
- Không có mật khẩu khách hàng. Mật khẩu STAFF/admin vẫn giữ nguyên và tách biệt.
- Tài khoản khách được tạo sau khi đơn đầu tiên đã thanh toán, qua popup “Bạn có muốn đăng ký tài khoản luôn không?”.
- Nếu khách đã bỏ qua popup, trang tra cứu vẫn hiện thẻ **“Tạo tài khoản từ đơn đã thanh toán”** ở chế độ lookup để tạo sau, không cần thanh toán lại.
- Tài khoản luôn thuộc về **người đặt** (booker), kể cả khi đặt hộ người khác. Nếu người đặt không lưu trú, ngày sinh/giấy tờ để trống và họ tự điền trong hồ sơ.

## Trang tài khoản

`/tra-cuu` (và `/account`) dùng chung một trang:

1. **Đơn đặt phòng** — danh sách, lọc trạng thái, mở chi tiết, tiếp tục thanh toán.
2. **Ưu đãi** — các voucher đang chạy từ `GET /api/customer/vouchers`; bấm “Dùng cho đơn mới” lưu mã cho checkout.
3. **Thông tin cá nhân** — họ tên, email chỉ đọc, số điện thoại, ngày sinh, loại giấy tờ, số giấy tờ.

Khi đã đăng nhập, checkout tự điền họ tên, email, số điện thoại, ngày sinh và giấy tờ vào người đặt/slot đầu tiên nếu còn trống. Khách vẫn sửa được.

## API

| Method | Endpoint | Quyền | Ghi chú |
|---|---|---|---|
| POST | `/api/customer/auth/otp/request` | public | `purpose`: `lookup` hoặc `booking` |
| POST | `/api/customer/auth/otp/verify` | public | Tự trả scope `account` nếu email đã kích hoạt |
| POST | `/api/customer/account/activate` | lookup/account | Body `{ booking_id }`; đơn phải đã có payment `paid` |
| GET | `/api/customer/me` | lookup/account | Trả profile + `has_account` + giấy tờ |
| PUT | `/api/customer/me` | account | Cập nhật hồ sơ; không có mật khẩu |

Các endpoint mật khẩu cũ `/api/customer/auth/login|register|forgot-password|reset-password|change-password|...` đã bị xoá.

## Database

Chạy một lần trên database hiện có:

```powershell
mysql -u <user> -p <database> < database/add_customer_identity.sql
```

Script thêm 3 cột nullable vào bảng `customer`: `date_of_birth`, `id_type`, `id_number`. Không đổi bảng khác, chạy lại an toàn.

## Kiểm tra

```powershell
# Tại project/backend
npm run test:account
npm run test:admin-customers
npm run test:review
npm run test:voucher
npm run test:admin

# Tại project/frontend
npx tsc --noEmit
npm run build
```

`test:account` dùng MySQL/Redis local, chặn email trong bộ nhớ và kiểm tra: OTP-only, tạo tài khoản từ đơn đã thanh toán, giấy tờ prefill, không lưu password, đăng nhập lại bằng OTP, idempotent, chặn đơn chưa thanh toán và đơn của người khác.

## Postman

Bộ request mẫu: `docs/postman/DuAnTotNghiep-User-API.postman_collection.json` (kèm README trong cùng thư mục).

## Ghi chú vận hành

- Backend mặc định cổng 3002; Vite 5173 proxy `/api` về backend.
- Popup tạo tài khoản chỉ hiện sau khi thanh toán thành công và chỉ một lần cho mỗi đơn trong phiên.
- Không đổi mật khẩu STAFF/admin, không đổi PayOS, không đổi cấu trúc bảng khác.

## Quản trị tài khoản khách (admin)

Trang `/admin` → **Khách hàng** có đủ CRUD nghiệp vụ:

- **Thêm**: tạo hồ sơ khách chưa kích hoạt (chưa có mật khẩu).
- **Xem**: thông tin liên hệ, ngày sinh, giấy tờ, loại tài khoản và lịch sử booking thật.
- **Sửa**: họ tên, email, SĐT, ngày sinh, loại/số giấy tờ.
- **Ẩn / Hiện**: xóa mềm — ẩn tài khoản sẽ chặn đăng nhập/tra cứu mới nhưng giữ toàn bộ booking, thanh toán và audit log.
- **Chặn / Mở khóa**: khóa tạm thời có lý do.

`account_type` được xác định bằng `account_created_at + email_verified_at`, không còn dựa vào `password_hash`.

Test: `npm run test:admin-customers` (11 checks).
