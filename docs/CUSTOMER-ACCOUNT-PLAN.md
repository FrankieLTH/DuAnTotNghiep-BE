# Kế hoạch: Tài khoản khách hàng không mật khẩu

Cập nhật: 2026-11-29
Trạng thái: **IMPLEMENTED 2026-11-29 — backend + frontend đã sửa; chưa commit, chưa deploy.**
Phạm vi: tài khoản khách hàng, đăng nhập email + OTP, prefill khi đặt phòng, popup tạo tài khoản sau thanh toán đầu tiên.

## 0. Tóm tắt để đọc nhanh

Mục tiêu là bỏ hoàn toàn mật khẩu ở phía khách:

1. Khách đăng nhập / tra cứu bằng email và mã OTP sẵn có.
2. Nếu email đã có tài khoản, OTP mở tài khoản; nếu chưa, OTP mở chế độ tra cứu booking.
3. Trang tài khoản có 3 phần: đơn đặt phòng, mã khuyến mãi đang chạy, thông tin cá nhân.
4. Khi đã đăng nhập, checkout tự điền họ tên, số điện thoại, email, ngày sinh và giấy tờ.
5. Sau khi khách vãng lai thanh toán đơn đầu tiên, hiện popup giữa màn hình. Chọn “Có” sẽ tạo tài khoản từ dữ liệu đơn vừa đặt và đưa khách đến trang thông tin cá nhân đã điền sẵn để kiểm tra, sửa và xác nhận.

**Đã chốt ngày 2026-11-29:** chọn **phương án A** — thêm 3 cột nullable vào `customer`; xoá toàn bộ mật khẩu phía khách (không dùng chung với STAFF/admin); tài khoản luôn là của người đặt, kể cả khi đặt hộ.

### Kết quả triển khai 2026-11-29

Đã làm, chưa commit/deploy:

- **Database**: `database/add_customer_identity.sql` thêm `date_of_birth`, `id_type`, `id_number` vào `customer`; cập nhật `database/duanmoi_schema.sql`; đã chạy local.
- **Backend**:
  - `customer-auth.service.ts`: OTP tự trả scope `account` nếu `account_created_at` có; phiên account dùng `av` thay vì `password_hash`/`cv`; profile trả giấy tờ + `has_account`.
  - `customer-account.service.ts`: còn duy nhất `activateFromBooking`, kiểm tra đơn thuộc khách + payment `paid`, idempotent, copy dữ liệu người đặt/PRIMARY guest.
  - `customer-management.service.ts`: `PUT /me` nhận ngày sinh/giấy tờ, validate và trả profile mới.
  - `customer.dto.ts`/`customer.controller.ts`: thêm `ActivateAccountDto`, `POST /account/activate`; xoá toàn bộ DTO/route mật khẩu khách.
  - `auth.controller.ts`/`auth.service.ts`: xoá `/auth/register`, `/auth/login` cũ; giữ `/auth/admin/login` và mật khẩu STAFF.
  - `customer-profile.service.ts`: hàm dùng chung `toCustomerProfile`.
  - NEW `test/account.cjs` + `npm run test:account`; xoá test mật khẩu cũ.
- **Frontend**:
  - `CustomerAccessForm.tsx`: chỉ còn email + OTP; không còn mật khẩu.
  - `CustomerAccountPage.tsx`: 3 tab đơn/ưu đãi/hồ sơ; bỏ tab mật khẩu.
  - `CustomerProfileForm.tsx`: thêm ngày sinh, loại giấy tờ, số giấy tờ; nhãn “Xác nhận thông tin” khi vào từ popup.
  - `CheckoutPage.tsx`: bỏ đăng nhập mật khẩu; dùng scope trả về; prefill danh tính vào slot đầu.
  - `BookingDetailPage.tsx` + NEW `AccountRegistrationPrompt.tsx`: popup sau thanh toán, đóng khi bấm ngoài/Escape/“Để sau”.
  - `App.tsx`: điều hướng sang tab hồ sơ sau khi tạo tài khoản.
  - `CustomerAccountPage.tsx`: thêm thẻ “Tạo tài khoản từ đơn đã thanh toán” cho khách lookup đã bỏ qua popup; bấm là tạo tài khoản từ đơn paid gần nhất và mở 3 tab.
  - `customerService.ts`, `customer-account.css`, `Navbar.tsx` (nhãn “Tài khoản”).
- **Kiểm thử**:
  - `npm run test:account` PASS 12 checks.
  - `npm run test:review` PASS 10; `npm run test:voucher` PASS 6; `npm run test:admin` PASS 5.
  - `npx tsc --noEmit` backend/frontend pass; `npm run build` frontend pass.
  - Chrome headless: đã kiểm tra trang OTP, 3 tab tài khoản, form hồ sơ prefill, tab voucher, popup sau thanh toán và luồng bấm “Tạo tài khoản” → tab hồ sơ.
- **Chưa làm**: commit, push, deploy; chưa chạy PayOS thật end-to-end trên trình duyệt.

## 1. Hiện trạng code liên quan

### 1.1. Dữ liệu khách hàng

- `project/backend/src/entities/user.entity.ts:54-94`: bảng `CUSTOMER` chỉ có `full_name`, `email`, `phone`, `password_hash`, `account_created_at`, `email_verified_at`, ví và trạng thái. **Không có `date_of_birth`, `id_type`, `id_number`.**
- `database/duanmoi_schema.sql:230-246`: xác nhận cấu trúc thật của bảng `customer` cũng không có 3 cột giấy tờ.
- `project/backend/src/entities/booking.entity.ts:290-327`: `BookingGuest` đã có `full_name`, `date_of_birth`, `doc_type`, `doc_number`, `guest_type` (PRIMARY là người đứng tên đặt).
- `customer-bookings.service.ts:198`: khi hoàn tất checkout, người đặt được lưu thành `GuestType.PRIMARY`; người đi cùng là `ADDITIONAL`.
- `customer-bookings.service.ts:152`: dữ liệu người đặt được đọc lại từ `checkout_data.booker`; đây là nguồn prefill hiện tại.

### 1.2. OTP và phiên đăng nhập

- `customer-auth.service.ts:75`: OTP chỉ nhận `purpose` là `lookup` hoặc `booking`.
- `customer-auth.service.ts:154-209`: xác thực OTP; với `booking` sẽ tự tạo `Customer` nếu email chưa có, và luôn trả scope `lookup`.
- `customer-auth.service.ts:211-227`: `issueSession` gắn `cv` cho scope `account`.
- `customer-auth.service.ts:229-249`: scope `account` **bắt buộc có `password_hash`**, `email_verified_at` và `cv` khớp. Vì vậy tài khoản không mật khẩu hiện không thể đăng nhập.
- `customer-auth.service.ts:228`: `profile()` chỉ trả thông tin liên hệ cơ bản, chưa có giấy tờ và chưa có cờ `has_account`.

### 1.3. Trang tài khoản và checkout

- `project/frontend/src/components/CustomerAccessForm.tsx`: toàn bộ luồng đăng nhập / đăng ký / quên mật khẩu / đặt lại mật khẩu bằng mật khẩu.
- `project/frontend/src/pages/CustomerAccountPage.tsx:113-133`: hai tab “Khách vãng lai · Email + OTP” và “Khách có tài khoản · Đăng nhập”; tab tài khoản dùng `CustomerAccessForm` (mật khẩu). Tab thông tin cá nhân còn render `CustomerPasswordForm`.
- `project/frontend/src/pages/CheckoutPage.tsx:251-293`: khối đăng nhập tài khoản bằng email + mật khẩu (`handleAccountLogin`).
- `CheckoutPage.tsx:257-272`: khi có token account, chỉ prefill họ tên, email, số điện thoại.
- `CheckoutPage.tsx:370-389`: xác thực OTP đặt phòng, chỉ prefill họ tên/số điện thoại/email; chưa điền ngày sinh và giấy tờ vào slot người ở.
- `CheckoutPage.tsx:154-208`: slot đầu tiên là người đặt (`is_booker: true`), các slot sau là người đi cùng.

### 1.4. Sau thanh toán

- `project/frontend/src/pages/BookingDetailPage.tsx:30-45`: xử lý `payment_return`, gọi `paymentService.status`, hiển thị thông báo thanh toán thành công.
- `BookingDetailPage.tsx:74`: nút “Kiểm tra thanh toán” cũng đưa về cùng luồng `payment_return=1`.
- Đây là vị trí tự nhiên để hiện popup sau khi thanh toán thành công.

### 1.5. Voucher

- `project/backend/src/modules/customer/voucher.service.ts`: đã có `listPublic` trả các voucher đang hiệu lực.
- `customer.controller.ts:17-20`: đã có `GET /customer/vouchers` và `POST /customer/vouchers/apply`.
- `project/frontend/src/services/customerService.ts:52`: đã có `listVouchers`.
- Trang tài khoản chỉ cần thêm một tab hiển thị danh sách này, không cần API mới.

### 1.6. Design system hiện có

- `project/frontend/src/pages/customer-account.css`: các class `ca-container`, `ca-panel`, `ca-form`, `ca-tabs`, `ca-profile-layout`, `ca-booking`, `ca-button`, `ca-notice`, `ca-alert`.
- Biến màu: nền `#faf6f0`, giấy `#fff`, chữ `#241c18`, chữ phụ `#71675e`, đường kẻ `#e6ded4`, nhấn `#a64729`; tiêu đề dùng serif (Georgia).
- Quy tắc cho phần mới: dùng lại các class và biến này; **không thêm icon/emoji mới**, không dùng gradient hay card “AI-style”; giữ mật độ chữ và khoảng trắng như các trang hiện tại.

## 2. Quyết định đã chốt: lưu ngày sinh và giấy tờ ở đâu?

**Chốt: phương án A.** Thêm 3 cột nullable vào `customer`; đây là thay đổi schema duy nhất và đã được owner duyệt. Phương án B bên dưới chỉ giữ làm phương án dự phòng, không triển khai.

Ràng buộc cũ trong `context.md` là “không thêm schema mới nếu chưa được duyệt”; owner đã duyệt A. Có 2 phương án để so sánh:

### Phương án A — thêm 3 cột nullable vào bảng `customer` (đề xuất)

Thêm:

```sql
ALTER TABLE customer
  ADD COLUMN date_of_birth DATE NULL,
  ADD COLUMN id_type ENUM('cccd','passport') NULL,
  ADD COLUMN id_number VARCHAR(50) NULL;
```

Ưu điểm:

- Hồ sơ tài khoản độc lập với từng đơn; sửa thông tin không làm thay đổi đơn cũ.
- `GET /me` và prefill đơn giản, không phải join `booking_guests`.
- Không có trường hợp “khách đặt hộ người khác thì mất giấy tờ của chính khách”.

Nhược điểm:

- Phải chạy migration trên database local và server; cần bạn duyệt vì trước đó đã chốt không đổi schema.
- Chỉ 3 cột nullable, không ảnh hưởng dữ liệu cũ.

### Phương án B — không đổi schema, lấy từ đơn gần nhất

- `GET /me` đọc `booking_guests` của đơn mới nhất thuộc khách, lấy bản ghi `guest_type = PRIMARY` (người đặt có lưu trú).
- `PUT /me` cập nhật chính bản ghi `booking_guests` đó.
- Khi tạo tài khoản, giữ nguyên dữ liệu đã có trong đơn, không copy sang bảng khác.

Ưu điểm:

- Không đổi schema, đúng ràng buộc hiện tại.
- Dữ liệu giấy tờ vẫn nằm trong đơn — nơi vốn đã lưu giấy tờ.

Nhược điểm:

- Sửa hồ sơ sẽ sửa bản ghi người ở của đơn gần nhất, kể cả đơn đã hoàn tất. Về nghiệp vụ, sửa giấy tờ của đơn đã trả phòng là không lý tưởng.
- Nếu khách đặt hộ người khác và không lưu trú, đơn không có bản ghi PRIMARY của khách; hồ sơ giấy tờ sẽ trống và không có chỗ để cập nhật.
- Nếu đơn cũ bị retention xoá/ẩn giấy tờ, hồ sơ cũng mất theo.

**Đề xuất:** chọn **A** nếu bạn cho phép thêm 3 cột nullable; đây là cách sạch và ít lỗi biên nhất. Nếu tuyệt đối giữ nguyên schema, chọn **B**; luồng người dùng vẫn chạy được nhưng có các giới hạn trên.

## 3. Luồng đích

### 3.1. Đăng nhập / tra cứu bằng email + OTP

Một luồng duy nhất, không còn mật khẩu:

1. Khách nhập email.
2. Hệ thống gọi `lookupCheck`; nếu email chưa từng có đơn, báo ngay “Email này chưa có đơn đặt phòng” (giữ hành vi hiện tại).
3. Nếu có đơn, gửi OTP qua email (dùng `purpose: 'lookup'` sẵn có).
4. Khách nhập 6 số.
5. Server xác thực OTP, sau đó:
   - nếu `customer.account_created_at` đã có → phát phiên `account`;
   - nếu chưa → phát phiên `lookup` như hiện tại.
6. Frontend lưu token theo đúng scope trả về:
   - `account` → `localStorage` (giữ đăng nhập);
   - `lookup` → `sessionStorage` (chỉ trong phiên tra cứu).
7. Trang tài khoản:
   - scope `account`: hiện 3 tab;
   - scope `lookup`: chỉ hiện danh sách đơn đã tra cứu, kèm lời mời tạo tài khoản sau khi thanh toán đơn đầu tiên.

Không thêm purpose OTP mới; tận dụng đúng cách xác thực đang có.

### 3.2. Trang tài khoản khách hàng

Khi đã có phiên `account`:

**Tab 1 — Đơn đặt phòng**
- Giữ nguyên danh sách, bộ lọc trạng thái, phân trang và nút mở chi tiết hiện tại.
- Không đổi API.

**Tab 2 — Ưu đãi đang chạy**
- Gọi `GET /customer/vouchers`.
- Mỗi mã hiển thị: mã, tiêu đề, mức giảm, đơn tối thiểu, hạn dùng.
- Nút “Dùng cho đơn mới”: lưu mã vào `sessionStorage.pending_voucher_code` rồi chuyển sang danh sách phòng; checkout hiện đã tự áp mã này.
- Không dùng emoji/icon; chỉ dùng chữ và đường kẻ.

**Tab 3 — Thông tin cá nhân**
- Họ tên, email (chỉ đọc), số điện thoại, ngày sinh, loại giấy tờ (CCCD/hộ chiếu), số giấy tờ.
- Nút lưu gọi `PUT /customer/me`.
- Khi vào từ popup tạo tài khoản: hiện thông báo “Tài khoản đã được tạo. Vui lòng kiểm tra và xác nhận thông tin.”; nút đổi thành “Xác nhận thông tin”. Lưu thành công là xác nhận.
- Bỏ hoàn toàn phần đổi mật khẩu.

### 3.3. Checkout khi đã đăng nhập

- Bỏ khối đăng nhập bằng mật khẩu ở `CheckoutPage.tsx:861-882`.
- Giữ một ô email + nút “Gửi mã OTP” như hiện tại. Khi xác thực:
  - server trả `scope: 'account'` nếu email có tài khoản;
  - frontend lưu token theo scope, đặt `bookingScope` theo scope trả về.
- Nếu là tài khoản:
  - điền họ tên, email, số điện thoại vào người đặt;
  - điền ngày sinh, loại giấy tờ, số giấy tờ vào slot người ở đầu tiên nếu khách chọn “Tôi sẽ ở lại homestay”;
  - không ghi đè nếu khách đã sửa tay;
  - hiện thông báo ngắn “Thông tin đã được điền từ tài khoản. Bạn có thể sửa nếu cần.”
- Nếu chỉ là lookup: giữ prefill họ tên/số điện thoại như hiện tại.

### 3.4. Popup sau thanh toán đầu tiên

Điều kiện hiện popup:

- URL có `payment_return=1` (hoặc bấm “Kiểm tra thanh toán”).
- `paymentService.status` trả ít nhất một payment `paid`.
- Khách của đơn chưa có tài khoản (`has_account = false`).
- Chưa từng đóng popup cho đơn này trong phiên hiện tại.

Nội dung popup:

- Hộp chữ nhật giữa màn hình, nền trắng, viền `--ca-rule`, bo góc 12px, tiêu đề serif.
- Tiêu đề: **“Bạn có muốn đăng ký tài khoản luôn không?”**
- Nội dung ngắn: “Thông tin từ đơn vừa thanh toán sẽ được điền sẵn để bạn kiểm tra lại. Bạn có thể sửa trước khi xác nhận.”
- Hai nút: “Để sau” (nút phụ) và “Tạo tài khoản” (nút chính).
- Bấm “Để sau”, bấm ra ngoài hộp, hoặc nhấn Escape đều đóng popup.
- Đóng popup ghi nhớ trong `sessionStorage` theo `booking_id` để không làm phiền lại.

Khi chọn “Tạo tài khoản”:

1. Gọi `POST /customer/account/activate` với `booking_id`.
2. Server kiểm tra đơn thuộc khách, đã có payment `paid`, tài khoản chưa tồn tại.
3. Server tạo tài khoản từ dữ liệu đơn:
   - họ tên/số điện thoại từ `checkout_data.booker`, fallback `Customer`;
   - ngày sinh/giấy tờ từ bản ghi PRIMARY của đơn (nếu khách có lưu trú).
4. Server trả token `account` và profile đầy đủ.
5. Frontend lưu token, chuyển đến trang tài khoản, tab thông tin cá nhân, với thông báo xác nhận.
6. Khách kiểm tra; nếu đúng bấm “Xác nhận thông tin”; nếu sai sửa rồi bấm lưu.

Trường hợp khách đặt hộ người khác và không lưu trú: tài khoản vẫn được tạo bằng họ tên/số điện thoại/email; ngày sinh và giấy tờ để trống, khách tự bổ sung trong trang thông tin. Không lấy giấy tờ của người đi cùng làm giấy tờ của chủ tài khoản.

## 4. Thiết kế backend

### 4.1. Chọn scope khi xác thực OTP

Sửa `customer-auth.service.ts`:

- `verifyOtp` sau khi xác thực thành công:
  - tìm `Customer` theo email (giữ logic tạo customer cho `purpose=booking` như hiện tại);
  - nếu `customer.account_created_at` có giá trị → `issueSession(customer, 'account', hasBookings)`;
  - ngược lại → `issueSession(customer, 'lookup', hasBookings)`.
- Không cần thêm purpose `account`.
- Với tài khoản đã có, đảm bảo `email_verified_at` có giá trị (OTP đã chứng minh email); nếu thiếu thì set thời điểm hiện tại.

### 4.2. Phiên tài khoản không mật khẩu

Sửa `customer-auth.service.ts`:

- Thêm `accountVersion(customer)` = HMAC của `customer.id` + `account_created_at` (dùng `digest` sẵn có).
- `issueSession`:
  - scope `account`: thêm claim `av = accountVersion(customer)`;
  - scope `lookup`: giữ nguyên.
- `authenticate`:
  - scope `account`: yêu cầu `account_created_at`, `email_verified_at`, `payload.av === accountVersion(customer)`;
  - **bỏ điều kiện `password_hash` và `cv`** cho account;
  - scope `lookup`: giữ nguyên.
- Token account cũ (dựa trên `cv`) sẽ hết hiệu lực; khách đăng nhập lại bằng OTP. Chấp nhận được vì TTL chỉ 2 giờ.
- Các endpoint mật khẩu cũ vẫn dùng `credentialVersion`/`cv`; không đụng để tránh vỡ luồng cũ nếu còn dùng.

### 4.3. Profile trả thêm giấy tờ và cờ tài khoản

Tạo `project/backend/src/modules/customer/customer-profile.service.ts`:

- `read(customerId)`:
  - Phương án A: đọc 3 cột mới trên `Customer`.
  - Phương án B: đọc bản ghi `BookingGuest` PRIMARY của đơn mới nhất; fallback `checkout_data.guests` có `is_booker`.
- `update(customerId, data)`:
  - Phương án A: update 3 cột.
  - Phương án B: update bản ghi PRIMARY của đơn mới nhất; nếu không có, trả lỗi nghiệp vụ rõ ràng.
- `toProfile(customer)` trả:
  ```ts
  {
    id, full_name, email, phone,
    date_of_birth: string | null,
    id_type: 'cccd' | 'passport' | null,
    id_number: string | null,
    has_account: boolean,
    account_created_at, email_verified_at,
    wallet_balance, wallet_available
  }
  ```
- `CustomerAuthService.profile` gọi service này; nếu phương án B thì hàm `profile` chuyển thành async và `issueSession`/`me` await.

Định dạng ngày sinh trả về là `YYYY-MM-DD` (dùng helper Bangkok, không dùng ISO UTC để tránh lệch ngày).

### 4.4. API tạo tài khoản từ đơn

Thêm vào `customer.controller.ts`:

```http
POST /api/customer/account/activate
Authorization: Bearer <lookup hoặc account token>
Content-Type: application/json

{ "booking_id": 29 }
```

Xử lý trong `customer-account.service.ts`:

1. Lấy customer từ `req.customerSession.customer` (guard hiện tại).
2. Tìm booking theo `id` và `customer_id`; không thấy → 404/403.
3. Nếu `customer.account_created_at` đã có → trả phiên account mới, `activated: false` (idempotent).
4. Kiểm tra có payment `paid` thuộc booking (hoặc booking đã confirmed do thanh toán). Không có → 409 “Đơn chưa được thanh toán”.
5. Trong transaction, khoá customer:
   - set `account_created_at = now`, `email_verified_at = now`;
   - set `full_name`, `phone` từ `checkout_data.booker` nếu có;
   - Phương án A: copy `date_of_birth`, `id_type`, `id_number` từ PRIMARY guest nếu có;
   - Phương án B: không copy; dữ liệu đã nằm trong đơn.
6. Phát phiên `account`, trả profile đầy đủ.

Không cho phép tạo tài khoản nếu chưa có booking đã thanh toán. Đây là điểm khác với đăng ký mở.

### 4.5. API cập nhật hồ sơ

Mở rộng `UpdateCustomerProfileDto`:

```ts
full_name: string;
phone: string;
date_of_birth?: string;   // YYYY-MM-DD
id_type?: 'cccd' | 'passport';
id_number?: string;
```

Validate:

- `date_of_birth` không ở tương lai; tuổi hợp lệ (>= 0, <= 120).
- `id_type` chỉ `cccd` hoặc `passport`.
- `cccd`: 9 hoặc 12 chữ số.
- `passport`: 6–15 ký tự chữ/số.
- Nếu `id_number` có thì `id_type` phải có; nếu `id_type` có thì `id_number` phải có.

`PUT /customer/me` vẫn chỉ cho scope `account` (helper `account(req)` hiện tại). Sau khi tạo tài khoản, frontend đã có token account nên gọi được.

### 4.6. Endpoint `GET /customer/me`

- Trả profile mới, gồm `has_account`.
- Thêm header `Cache-Control: no-store` vì có PII.
- Với scope `lookup`, vẫn trả profile của khách (không có quyền sửa).

### 4.7. Voucher

Không đổi backend. Trang tài khoản dùng `GET /customer/vouchers` sẵn có.

## 5. Thiết kế frontend

### 5.1. `CustomerAccessForm.tsx` — rút gọn còn email + OTP

- Xoá toàn bộ state/mode `login | register | forgot | verify | reset`.
- Chỉ còn:
  - email, mã OTP, cooldown, busy, error, notice;
  - gọi `lookupCheck` trước khi gửi mã (giữ thông báo “chưa có đơn” tức thì);
  - `requestOtp(email, 'lookup')`;
  - `verifyOtp(email, 'lookup', code)`;
  - `onAuthenticated(data)` với `data.scope`.
- Copy:
  - “Email đã dùng để đặt phòng”
  - “Nếu email đã có tài khoản, hệ thống sẽ mở tài khoản của bạn. Nếu chưa, bạn vẫn xem được các đơn đã đặt.”
  - “Mã có hiệu lực 5 phút, chỉ dùng một lần.”
- Không còn liên kết “Quên mật khẩu”, “Tạo tài khoản”, “Đổi mật khẩu”.

### 5.2. `CustomerAccountPage.tsx`

- Bỏ `accountAction`, `CustomerPasswordForm`, hai tab lookup/account.
- Khi chưa có `profile`: render `CustomerAccessForm`.
- Khi có `profile`:
  - nếu scope `lookup`: danh sách đơn đã tra cứu + thông báo “Bạn đang tra cứu với tư cách khách. Tài khoản được tạo sau khi thanh toán đơn đầu tiên.”;
  - nếu scope `account`: 3 tab `bookings | vouchers | profile`.
- `section` khởi tạo từ:
  - `window.history.state?.accountSection`;
  - query `?section=profile`;
  - mặc định `bookings`.
- `welcome` đọc từ state/query; hiện `ca-notice` và truyền xuống `CustomerProfileForm` để đổi nhãn nút.
- Tab vouchers:
  - fetch `customerService.listVouchers()` khi mở tab;
  - render danh sách, không icon;
  - nút “Dùng cho đơn mới” lưu `pending_voucher_code` và gọi `onBookRoom()`.
- Tab profile: `CustomerProfileForm` với đầy đủ trường.
- Giữ `logout`, `list`, `detail`, `continueBooking`, `onResumeCheckout` như hiện tại.

### 5.3. `CustomerProfileForm.tsx`

- Thêm state `dateOfBirth`, `idType`, `idNumber`.
- Layout dùng `ca-profile-layout` và `ca-form`.
- Trường:
  - Họ và tên (bắt buộc)
  - Email đã xác thực (readOnly)
  - Số điện thoại
  - Ngày sinh (`type="date"`, `max={today}`)
  - Loại giấy tờ (`select`: CCCD / Hộ chiếu)
  - Số giấy tờ
- Helper text ngắn, không icon.
- Nút:
  - bình thường: “Lưu thông tin”;
  - khi `welcome`: “Xác nhận thông tin”.
- Sau lưu: `onSaved(data.customer)`, notice “Đã lưu thông tin tài khoản.” hoặc “Đã xác nhận thông tin tài khoản.”
- Nếu ngày sinh/giấy tờ trống, cho phép lưu; không bắt buộc.

### 5.4. `CheckoutPage.tsx`

- Xoá state `accountEmail`, `accountPassword`, `accountBusy`, `accountError`, `accountLoginOpen` và `handleAccountLogin`.
- Xoá khối UI đăng nhập mật khẩu.
- `handleVerifyOtp`:
  - dùng `data.scope` để lưu token và set `bookingScope`;
  - nếu `data.scope === 'account'`, set `accountProfile(data.customer)`;
  - prefill người đặt như hiện tại;
  - prefill slot đầu nếu `isStaying` và slot đang trống:
    - `full_name`, `date_of_birth`, `id_type`, `id_number`.
- Effect `isStaying` hiện tại: bổ sung điền giấy tờ từ `accountProfile` khi slot 1 trống.
- Effect `me` khi mount: nếu profile có ngày sinh/giấy tờ, prefill slot 1 (chỉ khi trống).
- Không ghi đè dữ liệu khách đã nhập.
- Khi `bookingScope === 'account'`, thông báo “Thông tin đã được điền từ tài khoản. Bạn có thể sửa nếu cần.”; không hiện lại nút đăng nhập.

### 5.5. `BookingDetailPage.tsx` + popup

Tạo `project/frontend/src/components/AccountRegistrationPrompt.tsx`:

- Props: `open`, `busy`, `error`, `onClose`, `onConfirm`.
- Dùng `role="dialog"`, `aria-modal="true"`, `aria-labelledby`.
- `useEffect`:
  - Escape đóng;
  - khoá scroll body khi mở;
  - focus nút chính; trả focus khi đóng.
- Overlay dùng `onMouseDown` và so `event.target === event.currentTarget` để đóng khi bấm ra ngoài.
- Nội dung và nút như mục 3.4.
- CSS mới trong `customer-account.css`, dùng biến `--ca-*`.

Sửa `BookingDetailPage.tsx`:

- Thêm state `showAccountPrompt`, `activating`, `activationError`.
- Trong effect xử lý `payment_return`, ghi nhận `paid`.
- Sau khi có `booking` và `paid`:
  - gọi `customerService.me(activeScope)`;
  - nếu `!customer.has_account` và chưa có `sessionStorage['account_prompt_' + id]` → mở popup.
- `onConfirm`:
  - gọi `customerService.activateAccount(id, activeScope)`;
  - lưu token account;
  - set sessionStorage;
  - gọi prop `onAccountCreated()`.
- `onClose`: set sessionStorage, đóng popup.
- Nếu activation lỗi: hiện lỗi trong popup, không đóng.

### 5.6. `App.tsx`

- Truyền prop mới `onAccountCreated` vào `BookingDetailPage`.
- Handler:
  - set `bookingScope('account')`;
  - `setCurrentView('my-account')`;
  - `window.history.pushState({ customerScope: 'account', accountSection: 'profile', accountWelcome: true }, '', '/tra-cuu')`;
  - scroll top.
- `CustomerAccountPage` đọc state này để mở tab profile và hiện welcome.
- Không đổi route hiện có; `/tra-cuu` vẫn là trang tài khoản/tra cứu.

### 5.7. `customerService.ts`

- Mở rộng `CustomerProfile`:
  ```ts
  date_of_birth?: string | null;
  id_type?: 'cccd' | 'passport' | null;
  id_number?: string | null;
  has_account?: boolean;
  ```
- `verifyOtp`: lưu token theo `data.scope`, không luôn lưu `lookup`.
- Thêm:
  ```ts
  activateAccount: (bookingId: number, scope: CustomerScope) =>
    forScope(scope).post('/account/activate', { booking_id: bookingId })
      .then(({ data }) => {
        saveCustomerToken(data.access_token, 'account');
        return data;
      });
  ```
- `updateProfile` nhận thêm 3 trường giấy tờ.

### 5.8. `Navbar.tsx`

- Đổi nhãn nút “Tra cứu” thành “Tài khoản” (hoặc “Tài khoản & tra cứu”) để phản ánh phạm vi mới.
- Không thêm icon mới; giữ icon hiện có hoặc bỏ icon nếu muốn gọn hơn. Đề xuất bỏ icon kính lúp ở nút này để tránh cảm giác chỉ tra cứu, nhưng đây là thay đổi nhỏ, có thể giữ nguyên.

## 6. Hợp đồng API tóm tắt

| Method | Endpoint | Quyền | Mục đích |
|---|---|---|---|
| POST | `/api/customer/auth/otp/request` | public | Gửi OTP `lookup` hoặc `booking` (không đổi) |
| POST | `/api/customer/auth/otp/verify` | public | Xác thực OTP; tự chọn scope `account` nếu đã có tài khoản |
| POST | `/api/customer/account/activate` | lookup/account | Tạo tài khoản từ đơn đã thanh toán |
| GET | `/api/customer/me` | lookup/account | Profile + `has_account` + giấy tờ |
| PUT | `/api/customer/me` | account | Cập nhật họ tên, SĐT, ngày sinh, giấy tờ |
| GET | `/api/customer/bookings` | lookup/account | Lịch sử đơn (không đổi) |
| GET | `/api/customer/vouchers` | public | Voucher đang chạy (không đổi) |

## 7. Bảo mật và trường hợp biên

- **Không lưu mật khẩu mới.** Tài khoản tạo từ đơn có `password_hash = NULL`.
- **OTP là yếu tố xác thực duy nhất.** Mã 6 số, TTL 5 phút, tối đa 5 lần thử, rate limit IP/email hiện có.
- **Token lookup không được sửa hồ sơ.** `PUT /me` vẫn yêu cầu scope `account`.
- **Activation phải kiểm tra quyền sở hữu đơn:** `booking.customer_id === customer.id`; không nhận `booking_id` của người khác.
- **Activation phải kiểm tra thanh toán:** chỉ khi có payment `paid`; không cho tạo tài khoản từ đơn chưa trả tiền.
- **Idempotent:** nếu tài khoản đã tồn tại, trả phiên account mới thay vì tạo trùng.
- **Transaction + khoá customer** khi activation để tránh 2 tab tạo 2 lần.
- **PII:** không log số giấy tờ; `GET /me` đặt `Cache-Control: no-store`; không trả giấy tờ của người đi cùng.
- **Tài khoản bị khoá/ẩn:** `authenticate` và activation đều kiểm tra `is_blocked`/`is_hidden`.
- **Khách đặt hộ, không lưu trú:** không lấy giấy tờ của người khác; hồ sơ để trống phần giấy tờ và khách tự điền.
- **Phương án B:** cập nhật hồ sơ sẽ sửa bản ghi PRIMARY của đơn gần nhất. Cần ghi rõ trong UI “Thông tin giấy tờ gắn với đơn gần nhất” và không cho sửa nếu đơn đã bị retention xoá.
- **Token account cũ:** sẽ bị từ chối sau khi đổi `cv` → `av`; khách đăng nhập lại bằng OTP.
- **Không đụng file Codex đang giữ:** `AdminPage.tsx`, `AuditLogsScreen.tsx`, `VouchersScreen.tsx` (admin), `StaffScreen.tsx`, `BookingsScreen.tsx`, `adminService.ts`, `admin.controller.ts`, `admin-booking.service.ts`.

## 8. Các phase thực hiện

| Phase | Nội dung | Thời lượng |
|---|---|---|
| 0 | Chốt phương án A/B; backup file; xác nhận không đụng file Codex | 0.5 giờ |
| 1 | Backend: profile service, DTO, scope OTP, phiên account không mật khẩu, `GET /me` | 4–6 giờ |
| 2 | Backend: `POST /account/activate`, kiểm tra thanh toán/quyền sở hữu, idempotent | 3–4 giờ |
| 3 | Frontend: `CustomerAccessForm` OTP-only, trang tài khoản 3 tab, form hồ sơ | 5–7 giờ |
| 4 | Frontend: checkout bỏ mật khẩu, prefill đầy đủ | 3–4 giờ |
| 5 | Frontend: popup sau thanh toán, điều hướng profile, CSS | 3–4 giờ |
| 6 | Test tự động + kiểm thử tay + cập nhật `context.md`/docs | 3–4 giờ |

Tổng dự kiến: **21–29 giờ làm việc** (khoảng 2.5–3.5 ngày), tùy phương án A/B và mức độ polish. Có thể làm Phase 1–2 trước, Phase 3–5 sau để có bản chạy thử sớm.

## 9. Kiểm thử

### 9.1. Test tự động

Tạo `project/backend/test/account.cjs` + script `npm run test:account`:

1. Email có tài khoản + OTP `lookup` → trả `scope: 'account'`, token gọi được `/me`.
2. Email khách vãng lai + OTP `lookup` → trả `scope: 'lookup'`, không có quyền `PUT /me`.
3. Token account không cần password vẫn authenticated.
4. Activation từ booking đã thanh toán → 201/200, `account_created_at` có, `password_hash` null.
5. Activation từ booking chưa thanh toán → 409.
6. Activation với booking của khách khác → 403/404.
7. Activation lần 2 → idempotent, không tạo trùng.
8. `PUT /me` cập nhật ngày sinh/giấy tờ; `GET /me` trả lại đúng.
9. Prefill: profile trả đủ họ tên, SĐT, email, ngày sinh, giấy tờ.
10. Voucher public vẫn trả danh sách đang chạy.

Chạy lại hồi quy:

- `npm run test:review` (10/10)
- `npm run test:admin` (5/5)
- `npm run test:voucher` (6/6)
- `npx tsc --noEmit` backend/frontend
- `npm run build` frontend

### 9.2. Kiểm thử tay

1. Khách mới đặt phòng, thanh toán demo, quay về trang chi tiết → popup hiện đúng một lần.
2. Bấm ra ngoài / Escape / “Để sau” → popup đóng, không hiện lại trong phiên.
3. Bấm “Tạo tài khoản” → chuyển đến tab thông tin cá nhân, các trường đã điền từ đơn.
4. Sửa một trường sai rồi lưu → dữ liệu mới được giữ; đăng xuất, đăng nhập lại bằng OTP → thấy dữ liệu mới.
5. Đăng xuất, vào trang tài khoản, nhập email + OTP → vào đúng tài khoản, không hỏi mật khẩu.
6. Đặt phòng khi đã đăng nhập → họ tên, SĐT, email, ngày sinh, CCCD tự điền; sửa được.
7. Đặt phòng khi chưa đăng nhập → vẫn dùng OTP đặt phòng như cũ.
8. Kiểm tra mobile 375px: popup, tab, form không tràn; nút dễ bấm.
9. Kiểm tra keyboard: Tab trong popup, Escape đóng, focus quay lại nút mở.
10. Đảm bảo không còn màn hình nào hỏi mật khẩu khách hàng.

## 10. Tiêu chí hoàn thành

- Không còn trường mật khẩu trong luồng khách hàng.
- Email + OTP mở được tài khoản đã tạo; email chưa có tài khoản vẫn tra cứu được đơn.
- Trang tài khoản có đơn đặt phòng, voucher đang chạy, thông tin cá nhân.
- Checkout tự điền đủ 5 nhóm thông tin khi đã đăng nhập.
- Popup sau thanh toán hoạt động đúng; “Có” tạo tài khoản và dẫn đến profile đã điền sẵn; “Không”/bấm ngoài đóng.
- Hồ sơ lưu được ngày sinh/giấy tờ; lần đặt sau prefill lại đúng.
- Không sửa file admin của Codex; không deploy khi chưa được duyệt.
- Đã chọn A: chỉ thêm 3 cột nullable vào `customer`, có script SQL rõ ràng; không đổi bảng khác.
- Không còn endpoint/UI mật khẩu phía khách; mật khẩu STAFF/admin giữ nguyên.

## 11. Ngoài phạm vi

- Không làm đăng ký mở (không cần đơn đã thanh toán) — theo đúng yêu cầu là tạo tài khoản sau đơn đầu tiên.
- Không làm đăng nhập mạng xã hội, OTP SMS, sinh trắc học.
- Không xoá tài khoản, không đổi email trong tài khoản.
- Không sửa admin, không sửa PayOS, không đổi giá/booking.
- Không thêm icon/emoji mới; không làm lại design system.

## 12. Quyết định của owner (đã chốt 2026-11-29)

1. **Ngày sinh/CCCD:** chọn **A** — thêm 3 cột nullable vào `customer`.
2. **Mật khẩu phía khách:** mật khẩu khách hàng (`CUSTOMER.password_hash`) **không dùng chung** với mật khẩu STAFF/admin (`STAFF.password_hash`). Vì vậy xoá toàn bộ luồng mật khẩu phía khách: không còn UI, endpoint `/api/customer/auth/login|register|...`, các DTO và service method liên quan. Giữ nguyên mật khẩu STAFF/admin.
3. **Khách đặt hộ:** tài khoản luôn là của **người đặt** (booker), không phải người được đặt hộ. Nếu người đặt không lưu trú và đơn không có giấy tờ của họ, ngày sinh/giấy tờ để trống và người đặt tự điền trong hồ sơ.

Mình triển khai theo đúng thứ tự phase, cập nhật `context.md` sau từng phần và không đụng các file Codex đang giữ. Mục 12 nằm ở cuối file này; nếu mở `context.md` sẽ không thấy.
