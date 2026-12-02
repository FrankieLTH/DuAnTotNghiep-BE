# Postman collection — User & Account API

File: `DuAnTotNghiep-User-API.postman_collection.json`

## Import

1. Postman → **Import** → chọn file JSON này.
2. Mở collection **DuAnTotNghiep - User & Account API**.
3. Kiểm tra biến `baseUrl`:
   - Local: `http://localhost:3002/api`
   - Server: đổi theo domain thật.
4. Chạy folder **00. Admin Auth** trước để lấy `adminToken`.
5. Với khách:
   - Chạy **Customer - Gửi OTP lookup**.
   - Lấy mã 6 số trong email, gán vào biến `otpCode`.
   - Chạy **Customer - Xác thực OTP**. Collection tự lưu `accountToken` hoặc `lookupToken` theo scope trả về.
6. Với tạo tài khoản từ đơn đã thanh toán:
   - Gán `bookingId` là ID đơn đã có payment `paid`.
   - Chạy **Customer - Tạo tài khoản từ đơn đã thanh toán** bằng `lookupToken`; collection tự lưu `accountToken`.

## Biến chính

| Biến | Ý nghĩa |
|---|---|
| `baseUrl` | Gốc API, mặc định `http://localhost:3002/api` |
| `adminEmail`, `adminPassword` | Tài khoản admin local |
| `email` | Email khách dùng để nhận OTP |
| `otpCode` | Mã 6 số trong email |
| `accountToken` | Token scope `account` (tự lưu sau OTP/activate) |
| `lookupToken` | Token scope `lookup` (tự lưu sau OTP) |
| `adminToken` | Token admin (tự lưu sau login) |
| `bookingId` | ID booking dùng cho activate/chi tiết/voucher |
| `customerId` | ID khách cho API admin |
| `duplicateCustomerId` | ID khách trùng khi test merge |
| `staffId` | ID nhân viên cho API admin |
| `voucherCode` | Mã voucher, mặc định `WELCOME10` |

## Lưu ý

- OTP có hiệu lực 5 phút, chỉ dùng một lần; mỗi lần gửi lại thay mã cũ.
- `account/activate` chỉ thành công khi booking thuộc đúng khách và đã có payment `paid`.
- API admin cần `adminToken`; API khách cần `accountToken` hoặc `lookupToken` tùy endpoint.
- Không đưa token thật hoặc mật khẩu server vào file commit.
