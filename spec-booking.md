# Spec: Booking, Customer, Check-in & Service Enhancements — V1

> **Phạm vi:** Áp dụng cho **cả Client và Admin** (`project/frontend`, `project/backend`, `project/shared`).

---

## 1. Assumptions (Các giả định đang áp dụng)

1. **Kiến trúc hiện tại:** Frontend React + TypeScript + Vite (`project/frontend`), Backend NestJS + TypeORM + MySQL (`project/backend`), logic/types dùng chung tại `project/shared`.
2. **Múi giờ tính tuổi:** Tuổi của khách luôn được tính tại **ngày check-in** theo múi giờ Việt Nam (`Asia/Ho_Chi_Minh`, `utils/bangkokDate.ts`).
3. **Ngôn ngữ giao diện:** Toàn bộ UI Client và Admin dùng tiếng Việt, giữ nguyên hệ thống giao diện hiện tại (`Tailwind CSS`, `components/ui/*`, `components/admin/AdminUI.tsx`).
4. **Dữ liệu & Migration:** Các trường dữ liệu mới (ví dụ: lý do chặn khách, trạng thái giấy tờ/tick giấy khai sinh, định mức dịch vụ bao gồm) sẽ được bổ sung an toàn vào MySQL/TypeORM mà không làm mất dữ liệu hiện có.

---

## 2. Capability Map (Phân rã các module theo Client & Admin)

| Module ID | Phạm vi | Mục liên quan | Trách nhiệm chính |
| :--- | :---: | :---: | :--- |
| `search-room-filter` | Client | Mục 3 | Tự động tăng số phòng gợi ý khi tăng số người, vẫn cho phép user tự tăng/giảm thủ công. |
| `child-occupancy-and-surcharge` | Client + Shared + Backend | Mục 5 | Quy tắc 1 người lớn (≥ 15 tuổi) kèm tối đa 2 trẻ; 1 trẻ < 10 tuổi miễn phí (không tính sức chứa), trẻ còn lại tính 50% phụ thu (có tính sức chứa). |
| `guest-identity-and-checkin` | Client + Admin + Backend | Mục 4 | CCCD (≥ 15 tuổi) / Mã định danh (< 15 tuổi) 12 số; không bắt buộc lúc đặt; bắt buộc đủ lúc check-in Admin; tick *"đã xem"* giấy khai sinh; 3 trạng thái giấy tờ. |
| `included-vs-extra-services` | Client + Admin + Backend | Mục 8 | Phân biệt dịch vụ **ĐÃ BAO GỒM** (theo định mức người) và **KHÔNG BAO GỒM** (tính thêm phụ phí) ở cả cấu hình phòng, đặt phòng và chi tiết booking. |
| `admin-customer-management` | Admin + Backend | Mục 1, Mục 2 | Hiển thị lý do chặn khách hàng và xem chi tiết từng đơn đặt trong lịch sử đặt của khách. |
| `admin-reviews` | Admin + Backend | Mục 6 | Thêm mục xem đánh giá khách hàng trong Admin. |
| `real-world-simulation` | Client + Admin + Backend | Mục 7 | Giả lập & kiểm thử các tình huống thực tế end-to-end cho toàn bộ các rule trên. |

---

## 3. Chi tiết yêu cầu theo từng mục

### Mục 1 & Mục 2: Quản lý khách hàng trong Admin (`admin-customer-management`)
* **Phạm vi:** Admin (`CustomersScreen.tsx`, `adminBackofficeService.ts`, `AdminModule` / `CustomerModule`).
* **Yêu cầu Mục 1 — Hiển thị lý do chặn:**
  * Khi Admin chặn tài khoản khách hàng, bắt buộc/cho phép nhập **lý do chặn**.
  * Trong bảng danh sách và drawer/modal chi tiết khách hàng tại `CustomersScreen.tsx`, hiển thị rõ **Lý do chặn** (và thời điểm/người chặn nếu có).
* **Yêu cầu Mục 2 — Xem chi tiết đơn đặt theo lịch sử đặt của khách:**
  * Trong phần lịch sử đặt phòng của khách hàng tại `CustomersScreen.tsx`, mỗi đơn đặt trước đó cho phép click để mở **Chi tiết đơn đặt** (thông tin phòng, thời gian lưu trú, danh sách khách & giấy tờ, dịch vụ đi kèm, thanh toán/hoàn tiền, trạng thái đơn).
* **Acceptance Criteria:**
  * Chặn 1 khách với lý do `"Hủy phòng nhiều lần"` → reload trang vẫn thấy hiển thị đúng lý do `"Hủy phòng nhiều lần"` ở mục Quản lý khách hàng.
  * Mở khách hàng có lịch sử đặt → bấm vào 1 mã booking cũ → hiển thị đầy đủ chi tiết đơn đặt đó.

### Mục 3: Bộ lọc tìm kiếm thông minh (`search-room-filter`)
* **Phạm vi:** Client (`SearchBookingBar.tsx`, `QuickBookingBar.tsx`, `FixedTopBookingBar.tsx`, `RoomFilterBar.tsx`).
* **Yêu cầu:**
  * Khi user tăng tổng số người (hoặc số người có tính sức chứa theo Mục 5), bộ lọc tự động tăng **số phòng** gợi ý cho phù hợp.
  * User **vẫn có thể tự bấm `+` / `-`** để tăng hoặc giảm số phòng theo nhu cầu riêng (không bị khóa cứng).
* **Acceptance Criteria:**
  * Tăng số người từ 2 → 5 (phòng chuẩn 2 người) → số phòng tự nhảy lên 3.
  * User bấm giảm số phòng từ 3 → 2 → hệ thống giữ nguyên số 2 cho đến khi user thay đổi lại.

### Mục 4: CCCD / Mã định danh & Kiểm soát Check-in (`guest-identity-and-checkin`)
* **Phạm vi:** Client (`CheckoutPage.tsx`, `GuestSlotItem.tsx`, `BookingDetailPage.tsx`, `CustomerBookingDetail.tsx`), Admin (`BookingsScreen.tsx`), Backend (`BookingsModule`, `AdminModule`).
* **Quy tắc phân loại & định dạng:**
  * Khách **≥ 15 tuổi** (tính tại ngày check-in): dùng **CCCD (9 đến 12 số)**.
  * Khách **< 15 tuổi** (tính tại ngày check-in): dùng **Mã định danh (9 đến 12 số)**.
  * Định dạng hợp lệ khi có nhập: đúng 9 đến 12 chữ số (`^\d{9,12}$`).
* **Trạng thái giấy tờ của mỗi khách:**
  * `Chưa có` | `Đã nhập` | `Đã xác minh tại quầy`.
* **Luồng Client (lúc đặt phòng & xem đơn):**
  * Không bắt buộc nhập giấy tờ lúc đặt phòng. Nếu để trống → trạng thái là `Chưa có`.
  * Nếu user đã nhập → bắt buộc đúng 12 số; sai định dạng phải báo lỗi rõ ràng và không cho đặt. Nhập đúng → trạng thái là `Đã nhập`.
  * Hiển thị trạng thái giấy tờ của từng khách trong chi tiết booking phía Client.
* **Luồng Admin (lúc check-in):**
  * Bắt buộc đủ giấy tờ hợp lệ cho **mọi khách** trong booking trước khi cho phép check-in.
  * Nếu có khách thiếu hoặc sai định dạng → **chặn check-in** và báo rõ khách nào bị lỗi (ví dụ: `"Khách 1 thiếu CCCD"`).
  * **Ngoại lệ trẻ < 15 tuổi chưa có mã định danh:** Cho phép dùng **giấy khai sinh**, Admin kiểm tra thực tế và tick **"Đã xem giấy khai sinh"** → trạng thái chuyển thành `Đã xác minh tại quầy` và cho phép check-in.
* **Acceptance Criteria (theo đúng ví dụ yêu cầu):**
  * Đặt phòng 2 khách (1 người 30 tuổi, 1 bé 8 tuổi) không nhập giấy tờ → đặt được.
  * Admin bấm check-in khi người 30 tuổi chưa có CCCD → bị chặn, báo rõ `"Khách 1 thiếu CCCD"`.
  * Sau khi nhập đủ CCCD 12 số cho người 30 tuổi, bé 8 tuổi chưa có mã định danh được Admin tick `"Đã xem"` giấy khai sinh → check-in thành công.

### Mục 5: Quy tắc người lớn kèm trẻ em, sức chứa & phụ thu (`child-occupancy-and-surcharge`)
* **Phạm vi:** `project/shared/helpers/*`, Client (`RoomFilterBar`, `SearchBookingBar`, `RoomBookingSidebar`, `CheckoutPage`, `GuestSlotItem`), Backend (`BookingsModule`, `RoomsModule`).
* **Quy tắc nghiệp vụ:**
  1. Mỗi người lớn (**≥ 15 tuổi** tại ngày check-in) được kèm **tối đa 2 trẻ** (< 15 tuổi). Vượt quá tỷ lệ này → báo lỗi và không cho đặt.
  2. Trong tối đa 2 trẻ đi kèm mỗi người lớn:
     * **1 trẻ dưới 10 tuổi** đầu tiên: **Miễn phí** và **KHÔNG tính vào sức chứa phòng**.
     * **Trẻ còn lại** (trẻ thứ 2 < 10 tuổi hoặc trẻ 10–14 tuổi): tính **50% phụ thu/người theo loại phòng** và **CÓ tính vào sức chứa phòng**.
* **Acceptance Criteria:**
  * 1 người lớn + 1 bé 8 tuổi → sức chứa tính = 1, phụ thu trẻ em = 0đ.
  * 1 người lớn + 2 bé (8 tuổi và 12 tuổi) → bé 8 tuổi miễn phí (không tính sức chứa), bé 12 tuổi tính 50% phụ thu (tính sức chứa → tổng sức chứa = 2).
  * 1 người lớn + 3 trẻ → báo lỗi vượt quá 2 trẻ / 1 người lớn.

### Mục 6: Thêm mục xem đánh giá trong Admin (`admin-reviews`)
* **Phạm vi:** Admin (`AdminLayout.tsx`, `AdminPage.tsx`, màn hình mới `ReviewsScreen.tsx`, `adminService.ts`), Backend (`AdminModule`).
* **Yêu cầu:**
  * Thêm tab/menu **Đánh giá** trong thanh điều hướng Admin.
  * Hiển thị danh sách đánh giá từ khách hàng: số sao, nội dung, tên khách, phòng/chi nhánh, mã booking, thời gian đánh giá, bộ lọc theo số sao / chi nhánh / tìm kiếm.
* **Acceptance Criteria:**
  * Admin mở mục **Đánh giá** thấy toàn bộ đánh giá hiện có từ DB, lọc được theo chi nhánh hoặc số sao.

### Mục 7: Giả lập xử lý các tình huống thực tế (`real-world-simulation`)
* **Phạm vi:** Client + Admin + Backend.
* **Yêu cầu:**
  * Xây dựng bộ kịch bản giả lập & kiểm thử xử lý các tình huống thực tế phát sinh trong vận hành homestay:
    1. Đặt phòng thiếu CCCD → Admin chặn check-in → bổ sung CCCD + tick giấy khai sinh cho trẻ < 15 tuổi → check-in thành công.
    2. Đặt phòng có trẻ < 10 tuổi (miễn phí, không tính sức chứa) vs trẻ thứ 2 / trẻ 10–14 tuổi (50% phụ thu, tính sức chứa) vs vượt quá 2 trẻ/người lớn.
    3. Khách chọn dịch vụ vượt định mức bao gồm trong giá phòng → tự động tách phần miễn phí và phần phụ phí.
    4. Khách bị Admin chặn có lý do → kiểm tra hiển thị lý do và hành vi tương ứng.
    5. Hủy phòng / hoàn tiền theo mốc > 2 ngày (50%) vs < 2 ngày (0%) và giải phóng phòng.

### Mục 8: Phân biệt dịch vụ ĐÃ BAO GỒM vs KHÔNG BAO GỒM (`included-vs-extra-services`)
* **Phạm vi:** Client (`RoomDetailPage`, `RoomBookingSidebar`, `CheckoutPage`, `ServicesSection`, `BookingDetailPage`), Admin (`RoomsScreen`, `BookingsScreen`), Backend (`RoomsModule`, `BookingsModule`).
* **Yêu cầu:**
  * Phân tách rõ 2 nhóm dịch vụ:
    1. **Đã bao gồm trong giá phòng:** Ví dụ *Ăn sáng miễn phí cho tối đa N khách theo định mức phòng*.
    2. **Không bao gồm / Phụ phí vượt định mức:** Các dịch vụ chọn thêm hoặc số lượng vượt quá định mức miễn phí của phòng phải hiển thị đơn giá và cộng vào tổng tiền.
* **Acceptance Criteria:**
  * Trên Client (chi tiết phòng, checkout, chi tiết đơn) và Admin (chi tiết phòng, chi tiết đơn) hiển thị tách biệt rõ: **Đã bao gồm (định mức N người)** vs **Phụ phí / Dịch vụ thêm**.

---

## 4. Tech Stack & Commands

* **Frontend:** React 18.2, TypeScript 5.2, Vite 5.2, Tailwind CSS 3.4, Axios, Socket.IO Client
* **Backend:** NestJS 10, TypeORM 0.3, MySQL 8 (port `3306` local / `3307` Docker), Jest
* **Shared:** `project/shared`
* **Commands:**
  * Dev (BE + FE): `npm run dev --prefix project`
  * Build FE: `npm run build --prefix project/frontend`
  * Lint FE: `npm run lint --prefix project/frontend`
  * Build BE: `npm run build --prefix project/backend`
  * Test BE: `npm test --prefix project/backend`

---

## 5. Project Structure

```text
project/
├── shared/
│   ├── constants.ts
│   ├── interfaces/index.ts
│   └── helpers/
│       ├── roomSuggestion.ts
│       ├── baskets.ts
│       └── pricing.ts
├── backend/src/
│   ├── entities/               # User, Customer, Room, Booking, Review...
│   └── modules/
│       ├── bookings/
│       ├── rooms/
│       ├── customer/
│       └── admin/
└── frontend/src/
    ├── components/
    │   ├── home/SearchBookingBar.tsx
    │   ├── ui/QuickBookingBar.tsx
    │   ├── ui/FixedTopBookingBar.tsx
    │   ├── room-list/RoomFilterBar.tsx
    │   ├── room-detail/RoomBookingSidebar.tsx
    │   ├── checkout/GuestSlotItem.tsx
    │   ├── CustomerBookingDetail.tsx
    │   └── admin/screens/
    │       ├── CustomersScreen.tsx
    │       ├── BookingsScreen.tsx
    │       ├── RoomsScreen.tsx
    │       └── ReviewsScreen.tsx (mới)
    └── pages/
        ├── RoomDetailPage.tsx
        ├── CheckoutPage.tsx
        └── BookingDetailPage.tsx
```

---

## 6. Code Style & Testing Strategy

* Logic nghiệp vụ thuần túy (tính tuổi tại ngày check-in, sức chứa trẻ em, phụ thu 50%, validate CCCD 12 số, tách dịch vụ bao gồm/vượt định mức) đặt ở `project/shared/helpers/` để cả Frontend và Backend dùng chung, tránh lệch công thức.
* Mọi thay đổi API/Entity đều có test kiểm chứng (Jest ở Backend + script test kịch bản thực tế cho Mục 7) và verify build/lint trước khi hoàn tất.

---

## 7. Boundaries

* **Always:** Đồng bộ logic giữa `shared`, `backend`, `frontend`; verify build (`tsc && vite build`, `nest build`) sau khi sửa.
* **Ask first:** Thay đổi cấu trúc bảng MySQL (thêm cột/bảng mới) hoặc thay đổi công thức tính giá đang áp dụng với dữ liệu cũ.
* **Never:** Xóa dữ liệu đang có trong DB `duanmoi`, bỏ qua test đang fail, hoặc commit `.env` chứa thông tin thật.

---

## 8. Out of Scope (Deferred)

* Tích hợp cổng quét OCR CCCD bằng camera (chỉ nhập tay 12 số / xác minh tại quầy).
* Gửi thông báo qua Zalo OA (giữ nguyên qua Email SMTP / hiển thị trên web).

---

## 9. Open Questions (Cần bạn xác nhận trước khi sang bước Plan)

1. **Mục 5 (Cách tính 50% phụ thu):** *"50% phụ thu/người theo loại phòng"* được tính theo **50% của đơn giá phụ thu thêm người (`extra_guest_fee`)** của loại phòng đó, hay **50% của (giá phòng / sức chứa chuẩn)**?
2. **Mục 7 (Hình thức giả lập tình huống thực tế):** Bạn muốn giả lập dưới dạng **bộ script test tự động** (chạy kiểm tra toàn bộ các case thực tế trên API/DB) hay muốn có thêm **giao diện/nút giả lập tình huống** ngay trên web để demo bảo vệ đồ án?
3. **Mục 8 (Dịch vụ bao gồm):** Hiện tại mỗi loại phòng sẽ cấu hình dịch vụ bao gồm trực tiếp trong Admin (khi tạo/sửa loại phòng) hay dùng quy tắc mặc định (ví dụ: ăn sáng miễn phí theo sức chứa tiêu chuẩn của phòng)?
