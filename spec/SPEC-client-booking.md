# Spec: Client Booking & Search Enhancements — V1

> **Phạm vi:** Chỉ áp dụng cho phía **Client** (`project/frontend` phần khách hàng và logic dùng chung ở `project/shared`). **Không động vào Admin** (`components/admin/*`, `AdminPage.tsx`).

---

## 1. Assumptions (Các giả định đang áp dụng)

1. **Giữ nguyên Admin:** Mọi yêu cầu chỉ dành cho Admin (Mục 1, Mục 2, Mục 6, và màn hình check-in của Admin trong Mục 4) đều nằm ngoài phạm vi triển khai lần này.
2. **Backend API & Schema:** Nếu một rule phía Client cần dữ liệu từ Backend (ví dụ: trạng thái giấy tờ khách, định mức dịch vụ bao gồm theo loại phòng, hoặc công thức phụ thu trẻ em 50%), Backend chỉ cần cung cấp/đồng bộ dữ liệu qua API hiện có — không thay đổi giao diện Admin.
3. **Ngôn ngữ & Giao diện:** Toàn bộ UI phía Client dùng tiếng Việt, giữ nguyên design system hiện tại (`Tailwind CSS`, `components/ui/*`).
4. **Múi giờ tính tuổi:** Tuổi của khách được tính tại **ngày check-in** theo múi giờ Việt Nam (`Asia/Ho_Chi_Minh`, đã có `utils/bangkokDate.ts`).

---

## 2. Phân loại 8 yêu cầu theo phạm vi Client-only

| Mục | Nội dung tóm tắt | Phạm vi | Ghi chú |
| :---: | :--- | :---: | :--- |
| **1** | Quản lý khách hàng hiển thị lý do chặn | **Out of Scope (Admin)** | Thuộc `CustomersScreen.tsx` (Admin). *(Xem Open Questions nếu muốn hiển thị lý do khi khách bị chặn đăng nhập ở Client)* |
| **2** | Quản lý khách hàng hiển thị chi tiết đơn đặt theo lịch sử trước đó | **Out of Scope (Admin)** | Thuộc `CustomersScreen.tsx` (Admin). Client đã có `MyAccountPage` / `CustomerAccountPage`. |
| **3** | Bộ lọc tìm kiếm: tăng số người tự động tăng số phòng phù hợp, vẫn cho user tự tăng/giảm | **IN SCOPE (Client)** | `SearchBookingBar`, `QuickBookingBar`, `FixedTopBookingBar`, `RoomFilterBar`. |
| **4** | CCCD (>= 15 tuổi) / Mã định danh (< 15 tuổi) 12 số; không bắt buộc lúc đặt nhưng nhập phải đúng 12 số; hiển thị trạng thái giấy tờ | **IN SCOPE (Client)** *(chỉ phần đặt phòng & xem booking)* | `CheckoutPage`, `GuestSlotItem`, `BookingDetailPage`, `CustomerBookingDetail`. Phần check-in & tick "đã xem" giấy khai sinh thuộc Admin (Out of Scope). |
| **5** | 1 người lớn (>= 15 tuổi) kèm tối đa 2 trẻ; 1 trẻ < 10 tuổi miễn phí (không tính sức chứa), trẻ còn lại tính 50% phụ thu (có tính sức chứa) | **IN SCOPE (Client)** | `RoomFilterBar`, `SearchBookingBar`, `RoomBookingSidebar`, `CheckoutPage`, `GuestSlotItem`, `project/shared/helpers/*`. |
| **6** | Admin thêm mục xem đánh giá | **Out of Scope (Admin)** | Chỉ thuộc Admin. |
| **7** | Giả lập xử lý các tình huống thực tế | **IN SCOPE (Client — cần làm rõ)** | Bộ test kịch bản/tình huống thực tế phía Client cho các rule 3, 4, 5, 8 (và luồng thanh toán/hủy phòng). |
| **8** | Phân biệt dịch vụ ĐÃ BAO GỒM trong giá phòng (theo định mức người) vs KHÔNG BAO GỒM (tính thêm phụ phí) | **IN SCOPE (Client)** | `RoomDetailPage`, `RoomBookingSidebar`, `CheckoutPage`, `ServicesSection`, `BookingDetailPage`. |

---

## 3. Objective & Functional Requirements (Chi tiết phần Client)

### Module A: Bộ lọc tìm kiếm & Tự động gợi ý số phòng (`search-room-filter` — Mục 3)
* **Mục tiêu:** Khi khách hàng tăng tổng số người (hoặc người lớn / trẻ em có tính sức chứa), bộ lọc tìm kiếm tự động tăng số phòng đề xuất phù hợp; nhưng **không khóa cứng**, khách vẫn có thể tự bấm `+` / `-` để tăng hoặc giảm số phòng theo ý muốn.
* **Hành vi chi tiết:**
  * Khi user thay đổi số khách (người lớn / trẻ em) ở `SearchBookingBar`, `QuickBookingBar`, `FixedTopBookingBar`, `RoomFilterBar`:
    * Hệ thống tự tính số phòng tối thiểu/phù hợp dựa trên sức chứa hiệu dụng (có tính quy tắc miễn phí trẻ < 10 tuổi ở Mục 5) và cập nhật giá trị số phòng nếu user chưa chỉnh tay thấp hơn/cao hơn, hoặc tự động điều chỉnh theo mức tăng.
    * Nếu user tự bấm chỉnh số phòng thủ công (`manualRoomsOverride`), hệ thống tôn trọng lựa chọn của user; khi user tiếp tục thay đổi số người, chỉ tự động điều chỉnh lại nếu cần thiết (hoặc có chỉ báo rõ khi số phòng < sức chứa yêu cầu).
* **Acceptance Criteria:**
  * Tăng số người từ 2 lên 5 (với sức chứa chuẩn 2 người/phòng) → số phòng tự gợi ý tăng lên 3.
  * User bấm giảm số phòng từ 3 xuống 2 → hệ thống cho phép giảm, không tự nhảy ngược lại ngay lập tức.

### Module B: Quy tắc trẻ em, sức chứa & phụ thu (`child-occupancy-and-surcharge` — Mục 5)
* **Mục tiêu:** Áp dụng đúng quy tắc đi kèm trẻ em và tính sức chứa/phụ thu ngay trên giao diện tìm phòng, chọn phòng và checkout phía Client.
* **Quy tắc nghiệp vụ:**
  1. **Tỷ lệ kèm:** Mỗi người lớn (từ 15 tuổi trở lên tại ngày check-in) được kèm **tối đa 2 trẻ em** (dưới 15 tuổi). Nếu vượt quá tỷ lệ `children <= adults * 2`, hiển thị thông báo lỗi rõ ràng và chặn tiếp tục đặt phòng.
  2. **Miễn phí & Phụ thu:** Trong tối đa 2 trẻ đi kèm mỗi người lớn:
     * **1 trẻ dưới 10 tuổi** đầu tiên cho mỗi người lớn: **Miễn phí** và **KHÔNG tính vào sức chứa phòng**.
     * **Trẻ còn lại** (trẻ thứ 2 dưới 10 tuổi, hoặc trẻ từ 10 đến dưới 15 tuổi): tính **50% phụ thu/người theo loại phòng** và **CÓ tính vào sức chứa phòng**.
* **Acceptance Criteria:**
  * 1 người lớn + 1 trẻ 8 tuổi → tổng sức chứa tính = 1, phụ thu trẻ em = 0đ.
  * 1 người lớn + 2 trẻ (8 tuổi và 12 tuổi) → bé 8 tuổi miễn phí (không tính sức chứa), bé 12 tuổi tính 50% phụ thu (có tính sức chứa → tổng sức chứa tính = 2).
  * 1 người lớn + 3 trẻ → báo lỗi vượt quá giới hạn tối đa 2 trẻ / 1 người lớn.

### Module C: Giấy tờ tùy thân CCCD / Mã định danh (`guest-identity-client` — Mục 4)
* **Mục tiêu:** Chuẩn hóa nhập liệu và hiển thị trạng thái giấy tờ cho từng khách ở luồng đặt phòng & xem chi tiết booking phía Client.
* **Quy tắc nghiệp vụ:**
  1. **Phân loại theo tuổi tại ngày check-in:**
     * Khách **>= 15 tuổi**: nhãn hiển thị là **CCCD (12 số)**.
     * Khách **< 15 tuổi**: nhãn hiển thị là **Mã định danh (12 số)** (kèm ghi chú: *nếu chưa có có thể bổ sung giấy khai sinh khi check-in tại quầy*).
  2. **Validate lúc đặt phòng (`CheckoutPage` / `GuestSlotItem`):**
     * **Không bắt buộc** nhập số giấy tờ lúc đặt phòng.
     * Nếu ô nhập **không trống**, bắt buộc phải đúng **12 chữ số** (`^\d{12}$`). Nhập sai định dạng (thiếu/thừa số, có chữ) → báo lỗi ngay tại slot khách đó và chặn submit.
  3. **Trạng thái giấy tờ hiển thị trên Client (`BookingDetailPage` / `CustomerBookingDetail`):**
     * Hiển thị 1 trong 3 trạng thái cho từng khách: `Chưa có` | `Đã nhập` | `Đã xác minh tại quầy`.
* **Acceptance Criteria:**
  * Đặt phòng gồm 1 người 30 tuổi + 1 bé 8 tuổi mà để trống giấy tờ → đặt thành công, trạng thái giấy tờ của cả 2 hiển thị `Chưa có`.
  * Nhập `12345` vào ô CCCD/Mã định danh → báo lỗi phải đủ 12 chữ số.
  * Nhập đúng `079200001234` → đặt thành công, trạng thái hiển thị `Đã nhập`.

### Module D: Dịch vụ ĐÃ BAO GỒM vs KHÔNG BAO GỒM (`included-vs-extra-services` — Mục 8)
* **Mục tiêu:** Giúp khách hàng nhìn thấy minh bạch dịch vụ nào đã nằm trong giá phòng (theo định mức số người) và phần nào phải trả thêm phụ phí.
* **Hành vi chi tiết:**
  * Tại `RoomDetailPage`, `RoomBookingSidebar`, `CheckoutPage`, và `BookingDetailPage`:
    * Tách rõ 2 nhóm hiển thị:
      1. **Đã bao gồm trong giá phòng** (ví dụ: *Ăn sáng miễn phí cho tối đa N khách theo tiêu chuẩn phòng*).
      2. **Dịch vụ chọn thêm / Phụ phí vượt định mức** (hiển thị đơn giá, số lượng vượt định mức, và thành tiền cộng thêm).
* **Acceptance Criteria:**
  * Khách xem chi tiết phòng thấy rõ badge/danh sách dịch vụ đã bao gồm + định mức người đi kèm.
  * Khi chọn thêm dịch vụ ngoài gói hoặc vượt định mức miễn phí, tổng tiền ở `RoomBookingSidebar` và `CheckoutPage` cộng đúng phần phụ phí và tách dòng rõ ràng.

### Module E: Giả lập tình huống thực tế phía Client (`client-scenario-simulation` — Mục 7)
* **Mục tiêu:** Cung cấp bộ kịch bản test/giả lập tự động (hoặc script kiểm chứng) cho các tình huống đặt phòng thực tế phía Client (tìm kiếm tự tăng phòng, rule trẻ em < 10 tuổi vs 10–14 tuổi, nhập/bỏ trống CCCD 12 số, chọn dịch vụ vượt định mức).

---

## 4. Tech Stack & Commands

* **Frontend:** React 18.2, TypeScript 5.2, Vite 5.2, Tailwind CSS 3.4, Axios, Socket.IO Client
* **Shared Logic:** `project/shared/` (TypeScript helpers & interfaces)
* **Commands (chạy tại `d:\tốt nghiệp\baocao\2.12\project\frontend` hoặc từ root với `--prefix`):**
  * Dev: `npm run dev --prefix project`
  * Build: `npm run build --prefix project/frontend` (`tsc && vite build`)
  * Lint: `npm run lint --prefix project/frontend`
  * Existing Client Test: `npm run test:session --prefix project/frontend`

---

## 5. Project Structure (Client Scope)

```text
project/
├── shared/
│   ├── constants.ts
│   ├── interfaces/index.ts
│   └── helpers/
│       ├── roomSuggestion.ts      # Gợi ý số phòng theo số khách
│       ├── baskets.ts             # Giỏ phòng & phân bổ sức chứa
│       └── pricing.ts             # Helper tính giá
└── frontend/src/
    ├── components/
    │   ├── home/SearchBookingBar.tsx
    │   ├── ui/QuickBookingBar.tsx
    │   ├── ui/FixedTopBookingBar.tsx
    │   ├── room-list/RoomFilterBar.tsx
    │   ├── room-detail/RoomBookingSidebar.tsx
    │   ├── checkout/GuestSlotItem.tsx
    │   └── CustomerBookingDetail.tsx
    └── pages/
        ├── SearchResultPage.tsx
        ├── RoomListPage.tsx
        ├── RoomDetailPage.tsx
        ├── CheckoutPage.tsx
        └── BookingDetailPage.tsx
```

---

## 6. Code Style

* Dùng TypeScript strict types từ `@shared/interfaces` thay vì `any`.
* Tách logic tính toán thuần túy (tính tuổi tại ngày check-in, sức chứa trẻ em, phụ thu 50%, validate CCCD 12 số) vào `project/shared/helpers/` để dùng chung và dễ unit test:

```ts
export function isValidIdentityNumber(value: string): boolean {
  return /^\d{12}$/.test(value.trim());
}
```

---

## 7. Testing Strategy

* Unit test cho các hàm nghiệp vụ thuần túy (Mục 3, 4, 5, 8) bằng Node test script / Jest.
* Kiểm tra build TypeScript (`npm run build --prefix project/frontend`) và lint (`npm run lint --prefix project/frontend`) không có lỗi/warning.
* Chạy kiểm thử luồng client trên trình duyệt thực tế (`http://localhost:5174`).

---

## 8. Boundaries

* **Always:** Validate đầu vào phía Client nhất quán với quy tắc nghiệp vụ; chạy `tsc && vite build` sau khi sửa.
* **Ask first:** Bất kỳ thay đổi nào cần sửa API Backend hoặc Schema Database để phục vụ hiển thị Client (ví dụ: trường `included_services` hoặc `document_status`).
* **Never:** Không chỉnh sửa bất kỳ file nào trong `project/frontend/src/components/admin/*`, `AdminPage.tsx`, `services/admin*.ts`.

---

## 9. Out of Scope (Admin / Deferred)

* **Mục 1:** Hiển thị lý do chặn trong quản lý khách hàng (Admin).
* **Mục 2:** Hiển thị chi tiết đơn đặt theo lịch sử đặt trong quản lý khách hàng (Admin).
* **Mục 4 (phần Admin):** Chặn check-in khi thiếu CCCD/mã định danh tại quầy và nút tick *"đã xem"* giấy khai sinh cho trẻ < 15 tuổi.
* **Mục 6:** Thêm mục xem đánh giá trong Admin.

---

## 10. Open Questions (Cần bạn xác nhận trước khi lập Plan)

1. **Mục 1 (phía Client):** Khi một tài khoản khách bị Admin chặn, phía Client khi khách đó cố đăng nhập hoặc đặt phòng có cần hiển thị **lý do bị chặn** không, hay hoàn toàn bỏ qua Mục 1?
2. **Mục 5 (Phụ thu 50%):** *"50% phụ thu/người theo loại phòng"* được tính là **50% của giá phòng chia theo sức chứa tiêu chuẩn**, hay **50% của mức giá phụ thu thêm người (`extra_guest_fee`)** của loại phòng đó?
3. **Mục 7 (Giả lập tình huống thực tế):** Bạn muốn giả lập dưới dạng **bộ script test tự động** chạy kiểm tra các case (1 người lớn + 2 trẻ, thiếu CCCD, vượt định mức ăn sáng...), hay muốn có **nút/panel giả lập tình huống ngay trên UI Client** để demo?
4. **Mục 8 (Dịch vụ bao gồm):** Hiện tại danh sách dịch vụ nào đã bao gồm (ví dụ ăn sáng miễn phí cho bao nhiêu người) đã có sẵn trong dữ liệu DB/API chưa, hay cần đề xuất cấu hình mặc định?
