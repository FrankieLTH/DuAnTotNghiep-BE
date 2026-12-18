# Kiểm thử Admin từ thiết lập cơ sở đến vận hành chi nhánh

**Thứ tự chạy** — Đăng nhập Admin tổng → kiểm thử thiết lập và giám sát → tạo tài khoản Admin chi nhánh → đăng xuất → đăng nhập bằng tài khoản mới → kiểm thử vận hành → đối soát.

| Thông tin lần chạy | Điền khi kiểm thử |
|---|---|
| Người thực hiện, ngày giờ | … |
| Môi trường, phiên bản, trình duyệt | … |
| Địa chỉ trang quản trị | …/admin |
| Chi nhánh thử A, ID, tiền tố thật | … |
| Chi nhánh đối chứng B, ID | … |
| Email tài khoản mới, ID nhân viên | … |
| Thư mục minh chứng, mã lỗi | … |

**Cách ghi kết quả** — Thay ô `□` bằng **Đạt**, **Lỗi + mã lỗi**, **Bị chặn + lý do** hoặc **Chưa chạy**. Chỉ đánh dấu đạt khi đã kiểm tra kết quả sau khi tải lại trang. Các dòng dưới đây là kịch bản và kết quả mong đợi, chưa phải biên bản đã chạy.

## 0. Chuẩn bị

- Chạy đầy đủ trên local hoặc môi trường thử riêng, có dữ liệu mẫu, hộp thư thử và thanh toán giả lập. Tránh thay đổi giá toàn hệ thống, đóng cơ sở thật, hoàn tiền thật, gộp hồ sơ khách thật hoặc xóa dữ liệu trên VPS đang phục vụ khách.
- Chuẩn bị một tài khoản Admin tổng đang hoạt động, một nhân viên phụ để thử khóa/đổi quyền và một chi nhánh B có booking, khách, đánh giá riêng. Giữ nguyên tài khoản Admin tổng đang dùng.
- Đặt mã lần chạy, ví dụ **QA1801**. Gắn mã này vào tên chi nhánh, hạng phòng, khách và voucher. Dùng email thử duy nhất có thể nhận thư. Không ghi mật khẩu, mã cửa, ảnh giấy tờ hay token vào file hoặc ảnh minh chứng.
- Dùng ngày hiện tại theo giờ Việt Nam làm **D**. Dùng các ngày khác nhau cho từng ca bảo trì, đóng chi nhánh và ngừng phòng. Chuẩn bị đồng hồ thử nếu cần kiểm tra tác vụ chạy theo giờ.
- **A** và **B** trong tài liệu là ký hiệu hai chi nhánh. Ký hiệu **P** trong P101 là tiền tố hệ thống thực sự cấp cho A. Ví dụ được cấp G thì tìm G101.
- Có thể chuẩn bị dữ liệu bằng trang khách hàng hoặc bộ dữ liệu thử sau khi mở bán A. Không cấp thêm quyền vận hành cho Admin tổng để tạo đơn thử.

## 1. Đăng nhập và kiểm thử Admin tổng

### 1.1. Phiên đăng nhập, điều hướng và thống kê

| ID | Thao tác | Kết quả mong đợi | KQ |
|---|---|---|---|
| T01 | Mở /admin ở cửa sổ chưa đăng nhập. Thử bỏ trống, nhập email sai và mật khẩu sai. | Chưa vào được trang quản trị. Có thông báo phù hợp, không lộ thông tin tài khoản. | □ |
| T02 | Đăng nhập đúng bằng Admin tổng, tải lại trang, thu gọn và mở rộng menu. | Vào Thống kê, nhãn **Admin tổng · Thiết lập**. Phiên còn hiệu lực, menu dùng được. | □ |
| T03 | Kiểm tra menu và mở lần lượt từng mục. | Có Thống kê, Giám sát booking, Thiết lập phòng, Quản lý chi nhánh, Khách hàng, Đánh giá khách hàng, Mã giảm giá, Nhân viên & Phân quyền, Nhật ký thao tác. | □ |
| T04 | Chọn tất cả chi nhánh rồi chọn B. Đổi kỳ 7 ngày, tháng, quý, năm và toàn bộ. | Tiêu đề, chỉ số, biểu đồ, phạm vi thời gian đồng bộ. Không giữ số liệu từ bộ lọc trước. | □ |
| T05 | Đối chiếu số đơn, phòng trống, yêu cầu chờ hoàn, tổng thu và hoàn với đơn mẫu cùng kỳ. Thử kỳ trống. | Thu ròng bằng thu trừ hoàn theo cùng phạm vi, kể cả ví. Kỳ trống không lỗi hoặc hiện số liệu cũ. | □ |

### 1.2. Danh mục và hạng phòng

| ID | Thao tác | Kết quả mong đợi | KQ |
|---|---|---|---|
| T06 | Vào **Thiết lập phòng → Loại phòng · Toàn hệ thống**. Chọn một hạng có phòng ở nhiều chi nhánh → Xem chi tiết. Tìm theo tên chi nhánh, mã phòng và từ khóa không khớp. Thử thêm hạng chưa gán. | Hiện giá gốc, tổng số phòng và chi nhánh khớp với thẻ hạng khi chưa lọc. Phòng được nhóm theo chi nhánh và tầng. Có thông báo riêng cho hạng chưa gán và tìm kiếm không khớp. | □ |
| T07 | Thêm tiện ích chung thử, thử tên trùng, sửa tên, ẩn rồi hiện lại. | Tên trùng bị chặn. Danh sách chọn phản ánh trạng thái, không mất liên kết đã gán. | □ |
| T08 | Thử tạo hạng thiếu tên, giá âm, sức chứa sai và tệp ảnh không hợp lệ. | Có thông báo lỗi, không phát sinh hạng hoặc ảnh rác. | □ |
| T09 | Tạo **QA Góc**, 1.000.000 đ/đêm và **QA Chuẩn**, 600.000 đ/đêm. Nhập 1 giường đơn và 2 giường đôi, kiểm tra tự tính 5 người lớn và 5 trẻ em. Điền mô tả, tiện ích, ảnh. | Hai hạng lưu đủ trường, đúng giá gốc và ảnh. Ghi lại sức chứa để thử đặt quá số khách. | □ |
| T10 | Sửa mô tả, thêm và gỡ một ảnh thử. Ẩn rồi hiện lại hạng chưa dùng. | Thay đổi tồn tại sau tải lại. Hạng ẩn không được chọn để gán mới. | □ |
| T11 | Chọn B, mở **Phòng · Theo tầng → Đặc điểm riêng**. Thử thêm, sửa, ẩn, hiện một đặc điểm mẫu. | Danh mục dùng được khi gán phòng. Đặc điểm riêng không tự cộng phụ thu. | □ |

### 1.3. Tạo A và kiểm tra giá khu vực

| ID | Thao tác | Kết quả mong đợi | KQ |
|---|---|---|---|
| T12 | Vào **Quản lý chi nhánh → Tùy chỉnh khu vực**. Ghi bốn tỷ lệ ban đầu, thử nhập sai, hủy. | Không lưu dữ liệu sai. Sau khi hủy, tỷ lệ ban đầu giữ nguyên. | □ |
| T13 | Trên môi trường thử, đặt KV1 +20%, KV2 +10%, KV3 0%, KV4 −10%. | Lưu và mở lại thấy đúng bốn tỷ lệ. | □ |
| T14 | Bấm **Thêm chi nhánh**. Thử thiếu tên, địa chỉ, mã trùng, số phòng âm và tổng 501 phòng. | Chặn cấu hình không hợp lệ trước khi tạo. Không sinh chi nhánh dở dang. | □ |
| T15 | Thử cấu hình 31 tầng × 1 phòng, chuyển trang sau tầng 30. Thử tổng 500 phòng hợp lệ ở bước xem trước, sau đó hủy. | Có thể xem tầng 31 và quay lại không mất dữ liệu. Cho phép tối đa 500 phòng, hủy không tạo bản ghi. | □ |
| T16 | Tạo **QA1801 – Chi nhánh A**, điền địa chỉ, hotline, mã duy nhất, KV1, tầng đầu 1, 3 tầng, 5 phòng mỗi tầng. Kiểm tra tiền tố trước khi lưu. | Tiền tố tiếp nối dãy hiện có và không trùng. Nếu đã có A–F thì gợi ý G. Ghi lại P. | □ |
| T17 | Ở **Loại phòng theo tầng → Mặc định**, chọn 01 và 05, gán QA Góc + Phòng góc. Chọn 02–04, gán QA Chuẩn. Thử chọn tất cả và bỏ chọn. | Đếm đúng vị trí, chỉ thay đổi các ô được gán. Tầng 1–3 kế thừa mặc định. | □ |
| T18 | Chọn riêng tầng 2, đổi 03 sang QA Góc + Ban công riêng. Quay lại mặc định rồi xem từng tầng. | P203 khác P103 và P303. Các tầng 1, 3 không bị sửa theo tầng 2. | □ |
| T19 | Xem trước, quay lại kiểm tra rồi xác nhận tạo một lần. Tìm A và mở chi tiết. | Có 3 tầng, 15 phòng, 7 QA Góc và 8 QA Chuẩn. Mã phòng duy nhất, không tạo trùng khi tải lại. | □ |
| T20 | Sửa hotline và địa chỉ A, lưu, thử ẩn và mở bán lại khi chưa có đơn. Kiểm tra trên trang đặt phòng. | Dữ liệu mới hiển thị đúng. Chi nhánh ẩn không nhận đơn mới. A mở bán được khi đủ điều kiện. | □ |
| T21 | Đổi A lần lượt qua bốn khu vực. Mỗi lần mở sơ đồ, chi tiết P101 và P102, kiểm tra giá gốc ở danh mục. | Giá khớp bảng dưới, không cộng tỷ lệ nhiều lần. Giá gốc giữ nguyên. | □ |
| T22 | Đưa A về KV1, đổi tỷ lệ KV1 thành +15%, tải lại rồi trả về +20%. | P101 lần lượt 1.150.000 và 1.200.000 đ. Chi nhánh ở khu vực khác không đổi. | □ |

| Giá trên ô phòng mỗi đêm | KV1 +20% | KV2 +10% | KV3 0% | KV4 −10% |
|---|---:|---:|---:|---:|
| QA Góc | 1.200.000 | 1.100.000 | 1.000.000 | 900.000 |
| QA Chuẩn | 720.000 | 660.000 | 600.000 | 540.000 |

So sánh giá phòng cơ bản trước voucher, phụ thu, dịch vụ và hệ số theo loại lưu trú.

### 1.4. Sơ đồ, mẫu tầng và thay đổi cơ sở

Dùng các tầng mới để thử thay đổi kết cấu. Giữ nguyên ba tầng đầu cho phần vận hành.

| ID | Thao tác | Kết quả mong đợi | KQ |
|---|---|---|---|
| T23 | Chọn A trong Thiết lập phòng. Xem thứ tự tầng, lọc hạng và trạng thái, bấm P203. | Tầng tăng dần từ trên xuống. Bấm thường mở chi tiết, đúng mã, giá, hạng và ban công. Danh sách phòng cùng hạng có P203 được đánh dấu Đang xem, không lẫn phòng khác hạng. | □ |
| T24 | Bật chọn nhiều, chọn từng ô, cả tầng, bỏ chọn, cuộn trang rồi thoát chế độ chọn. | Bảng gán ở bên phải vẫn thao tác được trên desktop. Chọn cả tầng chỉ xuất hiện khi chọn nhiều. Thoát xong bấm ô lại mở chi tiết. | □ |
| T25 | Tạo mẫu **QA 5 vị trí** theo quy ước 01/05 là Góc, còn lại Chuẩn. Gán thêm rồi bỏ đặc điểm ở một vị trí. | Lưu đúng tên, số vị trí, hạng và đặc điểm từng ô. | □ |
| T26 | Quản lý chi nhánh → sửa sơ đồ A → thêm 2 tầng theo mẫu chung 5 phòng. Xem trước rồi lưu. | Tầng 4 và 5 có 5 phòng mỗi tầng, không kế thừa ngoại lệ P203. Kiểm tra liên kết với mẫu. | □ |
| T27 | Thêm tầng 6 bằng **Tùy chỉnh phòng**, đặt 4 phòng, gán hạng theo vị trí trước khi lưu. | Có lưới gán như lúc tạo A. Tầng 6 có 4 phòng và không làm đổi quy ước 5 phòng. | □ |
| T28 | Tăng tầng 6 từ 4 lên 6 phòng, thử thêm theo dãy. Giảm về 5, chọn đúng P603 để ngừng. | Tự sinh P605, P606. Chỉ P603 ngừng, P604–P606 giữ mã và ID. Không đánh lại số các phòng còn lại. | □ |
| T29 | Mở lịch sử ngừng phòng, khôi phục P603. Thử lên lịch ngừng tương lai cho phòng khác rồi hủy lịch. | Khôi phục đúng phòng. Hủy lịch giữ phòng hoạt động, có lịch sử thao tác. | □ |
| T30 | Thử ẩn tầng 6 ngoài nghiệp vụ lưu trú. Kiểm tra trang khách, hiện lại và kiểm tra số phòng. | Tầng ẩn không được bán. Hiện lại không mất cấu hình. | □ |
| T31 | Gán hạng hàng loạt cho hai phòng tầng 6, thử hủy trước khi xác nhận, sau đó lưu. Thay đặc điểm riêng một phòng. | Hủy không ghi dữ liệu. Lưu chỉ tác động phòng đã chọn. Ô phòng phản ánh giá mới. | □ |
| T32 | Liên kết tầng 4, 5 với cùng mẫu nếu chưa liên kết. Sửa vị trí 02 trên mẫu, lưu phiên bản mới mà chưa áp dụng đồng loạt. | Tầng còn dùng bản cũ hiện **Mẫu đã có phiên bản mới**. Không tự ghi đè tầng tùy chỉnh. | □ |
| T33 | Xem trước cập nhật, hủy. Mở lại và chỉ áp dụng tầng 4, sau đó cập nhật tầng 5. | Hủy giữ nguyên. Nhãn chỉ biến mất ở tầng đã cập nhật. Tầng 2 và 6 giữ cấu hình riêng. | □ |
| T34 | Tách tầng 5 khỏi mẫu, sửa mẫu lần nữa. Mở hai tab cùng xem trước, lưu tab thứ nhất rồi thử lưu bản cũ ở tab thứ hai. | Tầng đã tách không nhận cập nhật. Bản xem trước lỗi thời bị chặn và yêu cầu tải lại. | □ |
| T35 | Mở lịch cơ sở cho ngày không có khách, kiểm tra ngày kết thúc trước ngày bắt đầu, hủy xem trước rồi thử lưu lịch hợp lệ và gỡ lịch. | Chặn khoảng sai. Lịch hợp lệ chặn nhận đơn đúng khoảng, gỡ lịch khôi phục khả năng bán. | □ |

### 1.5. Chuẩn bị đơn thử và kiểm tra giám sát

Tạo các đơn độc lập ở **A** bằng dữ liệu mẫu hoặc trang khách. Ghi mã thật vào bảng. Đơn cần check-in phải ở trong khung giờ cho phép. Dùng ngày tương lai riêng cho từng nhóm bảo trì. Đơn nhánh B dùng để kiểm tra cách ly dữ liệu.

| Ký hiệu | Điều kiện đầu vào | Mã đơn thực tế |
|---|---|---|
| GIU1, GIU2 | Hai đơn chưa thanh toán, còn hạn giữ chỗ | … |
| NHAN | Đã xác nhận, đến hạn nhận, có 2 phòng và khách thử | … |
| DOI | Đã xác nhận, còn phòng trống cùng hạng, đặc điểm, sức chứa | … |
| BT1 | Có phòng thay thế phù hợp suốt kỳ lưu trú và email thử | … |
| BT2, BT3 | Hai đơn đã thanh toán ở hai khoảng khác nhau, không có phòng thay thế đủ đặc điểm. Có số điện thoại thử | … |
| HT1, HT2 | Hai yêu cầu hoàn hợp lệ, một để hoàn và một để từ chối. Ghi số đã thu và số dư ví ban đầu | … |
| HUY | Có yêu cầu hủy chưa xử lý | … |
| XONG | Đã check-out, có đánh giá và dịch vụ | … |
| KHAC | Đơn chỉ thuộc B, khách và đánh giá riêng | … |

| ID | Thao tác | Kết quả mong đợi | KQ |
|---|---|---|---|
| T36 | Mở **Giám sát booking**. Đổi giữa tất cả, A và B. Tìm bằng mã, tên khách, chọn ngày mai, 7 ngày, 30 ngày và khoảng tùy chọn. | Đơn đúng chi nhánh, ngày, khách. Tìm mã không tồn tại có trạng thái rỗng. | □ |
| T37 | Mở từng tab Tất cả, Chờ xử lý, Thành công, Đang lưu trú, Hoàn tất, Đã hủy. Thử phân trang khi đủ dữ liệu. | Đơn đúng trạng thái, số lượng và trang tương ứng. Chờ xử lý có thể trống trước khi báo CSKH. | □ |
| T38 | Mở NHAN và XONG, đối chiếu khách, số điện thoại lúc đặt, chi nhánh, phòng, ngày giờ, dịch vụ, giảm giá, khoản đã trả và lịch sử. | Chi tiết nhất quán với danh sách và dữ liệu thử. Xem đơn không làm thay đổi trạng thái. | □ |
| T39 | Tìm nút đặt tại quầy, nhận/trả phòng, đổi phòng, hủy giữ chỗ, xử lý yêu cầu HT1. | Admin tổng chỉ giám sát các nghiệp vụ này. Không được trực tiếp xác nhận hoàn hoặc thao tác tại quầy. | □ |
| T40 | Xem trước ngừng phòng có đơn tương lai và phòng đang có khách. Kiểm tra danh sách ảnh hưởng rồi hủy. | Cảnh báo xung đột, không ngừng phòng đang lưu trú trái điều kiện. Hủy không đổi phòng, hủy đơn hoặc cộng ví. | □ |
| T41 | Đổi thử giá khu vực trên môi trường riêng sau khi tạo DOI. So sánh đơn đã chốt với báo giá mới rồi trả KV1 về +20%. | Đơn đã chốt giữ giá cũ. Báo giá mới phản ánh tỷ lệ mới. | □ |

### 1.6. Khách hàng, đánh giá, mã giảm giá

| ID | Thao tác | Kết quả mong đợi | KQ |
|---|---|---|---|
| T42 | Vào Khách hàng. Tìm theo thông tin liên hệ, lọc trạng thái. Tạo khách thử, thử email trùng, sửa thông tin hợp lệ. | Tìm lại được dữ liệu mới. Không tạo trùng ngoài ý muốn. | □ |
| T43 | Mở khách XONG → lịch sử → chi tiết booking. | Đúng khách, mã đơn, thời gian, tiền phòng, phụ thu, dịch vụ, đền bù và số tiền thanh toán. | □ |
| T44 | Chặn khách thử có lý do, thử đặt bằng tài khoản đó, bỏ chặn. Ẩn rồi hiện lại hồ sơ. | Trạng thái và khả năng đặt đúng quy định. Lịch sử cũ còn nguyên. | □ |
| T45 | Chọn hai hồ sơ thử để gộp. Kiểm tra trường hợp có giao dịch chờ, thử hủy xem trước rồi gộp cặp đủ điều kiện. | Có cảnh báo khi bị chặn. Hủy không thay đổi dữ liệu. Gộp hợp lệ giữ lịch sử, không nhân đôi số dư hoặc đơn. | □ |
| T46 | Đánh giá khách hàng → lọc chi nhánh, số sao, từ khóa. Trả lời XONG, sửa phản hồi, thử nội dung trắng. | Đúng đánh giá, lưu được nội dung hợp lệ, không đăng phản hồi rỗng. | □ |
| T47 | Ẩn đánh giá, kiểm tra trang khách, bật hiển thị đánh giá đã ẩn rồi hiện lại. | Nội dung công khai đúng trạng thái, phản hồi cũ vẫn còn. | □ |
| T48 | Mã giảm giá → tạo mã phần trăm, ví dụ QA1801A giảm 10%, tối đa 100.000 đ, đơn tối thiểu 500.000 đ. Tạo thêm mã số tiền cố định. | Lưu đúng loại, giá trị, thời hạn và giới hạn sử dụng. | □ |
| T49 | Thử mã trùng, ngày kết thúc trước ngày bắt đầu, phần trăm vượt 100 và số âm. Sửa mã hợp lệ. | Chặn dữ liệu sai, giữ đúng nội dung đã sửa. | □ |
| T50 | Thử mã phần trăm trên giá đủ điều kiện 1.200.000 đ và đơn dưới mức tối thiểu. Vô hiệu hóa rồi kích hoạt lại. | Đơn đầu giảm 100.000 đ sau giới hạn. Đơn dưới ngưỡng hoặc mã bị tắt không được giảm. | □ |

### 1.7. Nhân viên và nhật ký trước khi tạo tài khoản chính

| ID | Thao tác | Kết quả mong đợi | KQ |
|---|---|---|---|
| T51 | Vào **Nhân viên & Phân quyền**. Kiểm tra danh sách, mở sửa nhân viên phụ, thay tên, chi nhánh và lưu. | Chỉ có Admin tổng và Admin chi nhánh. Không có vai trò lễ tân. Dữ liệu đúng sau tải lại. | □ |
| T52 | Dùng nhân viên phụ, thử đổi chi nhánh khi đã đăng nhập ở cửa sổ khác. Khóa tài khoản, thử đăng nhập, rồi mở khóa. | Phiên cũ không dùng được quyền cũ. Tài khoản khóa bị từ chối. Mở khóa khôi phục đăng nhập đúng phạm vi. | □ |
| T53 | Cấp lại mật khẩu cho nhân viên phụ, thử mật khẩu cũ rồi mật khẩu tạm mới. | Mật khẩu cũ bị từ chối. Mật khẩu tạm mới đăng nhập được. Không chụp hộp thoại chứa mật khẩu. | □ |
| T54 | Trên bản sao chỉ có một Admin tổng, thử khóa hoặc hạ quyền Admin tổng cuối cùng. | Hệ thống chặn thao tác có thể làm mất quyền quản trị. Không thử trên tài khoản thật. | □ |
| T55 | Nhật ký thao tác → lọc hành động, người thực hiện, tìm theo đối tượng, mở bản ghi vừa sửa. | Đúng người, hành động, thời gian, đối tượng và dữ liệu thay đổi. Không lộ mật khẩu hoặc mã cửa. | □ |

## 2. Tạo tài khoản Admin chi nhánh A và đổi phiên

**Đây là tài khoản dùng cho toàn bộ phần 3.** Không dùng nhân viên phụ hoặc tài khoản quản lý có sẵn để thay thế.

| ID | Thao tác theo thứ tự | Kết quả mong đợi | KQ |
|---|---|---|---|
| TK01 | Admin tổng → **Nhân viên & Phân quyền → Thêm nhân viên mới**. Thử để trống tên, sai email và thiếu chi nhánh khi chọn vai trò quản lý. | Không lưu được hồ sơ thiếu hoặc sai thông tin. | □ |
| TK02 | Nhập họ tên **QA1801 – Quản lý A**, email thử duy nhất, số điện thoại thử. Chọn **Admin chi nhánh · Vận hành** và **Chi nhánh quản lý trực tiếp = A**. | Hiển thị đúng tên chi nhánh A và vai trò. Kiểm tra lại trước khi lưu. | □ |
| TK03 | Bấm **Lưu nhân viên** một lần. Sao chép mật khẩu tạm vào trình quản lý mật khẩu trước khi đóng hộp thoại. | Tạo đúng một tài khoản đang hoạt động. Ghi ID và email vào đầu tài liệu. Nếu lỡ đóng, dùng chức năng cấp lại mật khẩu. | □ |
| TK04 | Tải lại danh sách, kiểm tra tài khoản mới. Thử tạo lại cùng email, sau đó mở Nhật ký thao tác. | Có đúng một hồ sơ gắn A, không phát sinh tài khoản trùng. Nhật ký ghi Admin tổng tạo nhân viên. | □ |
| TK05 | **Đăng xuất Admin tổng**. Bấm Back của trình duyệt rồi tải lại /admin. | Quay về đăng nhập, không truy cập lại được dữ liệu quản trị bằng phiên cũ. | □ |
| TK06 | Ngay trong cùng trình duyệt, nhập email vừa tạo, thử sai mật khẩu một lần, sau đó nhập mật khẩu tạm đúng. | Lần sai bị từ chối. Lần đúng xác thực đúng nhân viên mới. | □ |
| TK07 | Kiểm tra yêu cầu đổi mật khẩu lần đầu. Nếu xuất hiện, đổi sang mật khẩu mới rồi đăng nhập lại. | Đối chiếu với thông báo cấp mật khẩu tạm. Nếu giao diện hứa bắt buộc đổi nhưng hệ thống cho bỏ qua, ghi lỗi và tiếp tục bằng mật khẩu còn hiệu lực. | □ |
| TK08 | Kiểm tra tên người dùng, nhãn vai trò, tên A và màn hình mặc định. Tải lại trang. | Vào **Sơ đồ vận hành**, nhãn **Admin chi nhánh · Vận hành**, chỉ đúng A. Không còn bộ lọc toàn hệ thống từ phiên trước. | □ |

**Điểm dừng** — Nếu TK08 hiển thị Admin tổng hoặc chi nhánh B, dừng các ca ghi dữ liệu, lưu minh chứng đã che thông tin nhạy cảm và báo lỗi phân quyền.

## 3. Kiểm thử bằng Admin chi nhánh vừa tạo

### 3.1. Phạm vi quyền và cấu hình kế thừa

| ID | Thao tác | Kết quả mong đợi | KQ |
|---|---|---|---|
| C01 | Kiểm tra menu, thử chuyển chi nhánh và tìm chế độ thiết lập. | Có Thống kê, Quản lý booking, Sơ đồ vận hành, Khách hàng, Đánh giá khách hàng, Mã giảm giá. Không có quản lý chi nhánh, nhân viên, nhật ký hay thiết lập cơ sở. | □ |
| C02 | Mở sơ đồ A, đối chiếu P101, P102, P203 với T17–T22. Kiểm tra tầng 4–6 sau thay đổi mẫu. | P101 giá 1.200.000 đ, P102 giá 720.000 đ, P203 đúng hạng Góc và ban công. Mẫu đã cập nhật hoặc tách đúng như phần 1. | □ |
| C03 | Lọc theo trạng thái và hạng. Bấm ô phòng, chờ một lượt tự làm mới, mở lại chi tiết. | Đúng phòng, giá, lịch, tình trạng dọn và booking liên quan. Không có nút đặt tại quầy, sửa hạng, mẫu hoặc kết cấu tầng. | □ |
| C04 | Vào Thống kê, đổi kỳ. Tìm mã KHAC ở Quản lý booking và tìm khách chỉ thuộc B trong lịch sử lưu trú. | Không thấy doanh thu, đơn, chi tiết lưu trú hoặc dữ liệu riêng của B. Tìm đơn NHAN của A được. | □ |
| C05 | Trên môi trường thử, dùng bộ kiểm thử API với phiên quản lý A để yêu cầu chi tiết KHAC, sửa cấu hình cơ sở, xem nhân viên và đóng B. Đối chiếu với dữ liệu B sau thử. | API từ chối quyền hoặc không trả tài nguyên ngoài phạm vi. B không bị đổi. Nếu chưa có công cụ kiểm tra, ghi Bị chặn thay vì suy từ menu. | □ |

### 3.2. Đặt tại quầy và xử lý đơn

| ID | Thao tác | Kết quả mong đợi | KQ |
|---|---|---|---|
| C06 | Quản lý booking → **Tạo đơn tại quầy**. Lần lượt thử Theo giờ, Trong ngày, Qua đêm, Qua ngày/nhiều ngày. Xem lịch 3 ngày và phòng sẵn sàng. | Khung giờ, đơn giá và phòng khả dụng đúng từng hình thức. Không đề xuất phòng bận trong khoảng đã chọn. | □ |
| C07 | Chọn theo giờ, để trống giờ trả, nhập giờ quá khứ rồi nhập giờ hợp lệ. Thử ngày trả trước ngày nhận ở luồng nhiều ngày. | Không cho tạo đơn khi thiếu thời điểm trả cụ thể hoặc thời điểm trả không sau thời điểm nhận. Không có đơn rác. | □ |
| C08 | Chọn phòng trống, nhập giờ trả cụ thể, bấm tiếp tục tạo đơn. Kiểm tra thông tin chuyển sang Quản lý booking, hủy rồi mở **Tạo đơn tại quầy** trực tiếp. | Giờ trả, phòng và loại lưu trú được chuyển đúng. Hủy không tạo đơn. Luồng mở mới không tái dùng giờ cũ ngoài ý muốn. | □ |
| C09 | Thử CCCD người lớn 8, 9, 10, 11, 12, 13 số, chỉ chấp nhận 9–12. Thử số người vượt sức chứa rồi sửa đúng. Thêm dịch vụ, thử voucher đủ điều kiện nếu có ô áp dụng. Kiểm tra tổng tiền trước xác nhận. | Chặn vượt sức chứa. Tổng khớp giá khu vực, loại lưu trú, số lượng, phụ thu và giảm giá thực tế. | □ |
| C10 | Tạo một đơn tại quầy hợp lệ. Ghi mã đơn, giờ trả và phương thức thu. Bấm xác nhận lặp rồi tải lại. | Chỉ một đơn, đúng A và phòng, đúng thời điểm check-out đã nhập. Không thu trùng. | □ |
| C11 | Dùng hai phiên thử chọn cùng một phòng trống, cùng thời gian. Xác nhận phiên thứ nhất rồi phiên thứ hai. | Phiên thứ hai bị chặn hoặc phải chọn lại. Không có hai đơn trùng phòng cùng kỳ. | □ |
| C12 | Tìm GIU1 và GIU2. Gia hạn GIU1 khi đủ điều kiện, hủy giữ chỗ GIU2. Kiểm tra một lượt giữ hết hạn bằng đồng hồ thử. | Hạn mới đúng chính sách. Đơn hủy/hết hạn giải phóng chỗ, không cộng ví khi chưa thu. | □ |
| C13 | Mở DOI, sửa ngày lưu trú và dịch vụ, thử khoảng xung đột rồi lưu khoảng hợp lệ. | Xung đột bị chặn. Đơn hợp lệ cập nhật thời gian, dịch vụ và chênh lệch tiền. | □ |
| C14 | Đổi phòng DOI. Thử phòng đang bận, không đủ sức chứa, sau đó chọn phòng hợp lệ. | Chỉ phòng phù hợp được lưu. Phòng cũ giải phóng đúng thời gian, phòng mới giữ chỗ, lịch sử không mất. | □ |

### 3.3. Check-in, lưu trú, check-out và dọn phòng

| ID | Thao tác | Kết quả mong đợi | KQ |
|---|---|---|---|
| C15 | Mở NHAN → Check-in. Thử thiếu khách chính, thiếu giấy tờ, quá số người và phòng chưa dọn. | Hệ thống nêu điều kiện chưa đạt và không chuyển đơn sang Đang lưu trú khi chưa đủ điều kiện. | □ |
| C16 | Bổ sung khách chính, người đi cùng và thông tin giấy tờ giả lập. Thử trường hợp trẻ em có xác minh giấy khai sinh nếu phù hợp. Dọn phòng rồi xác nhận Check-in. | Ghi nhận đúng người ở và giờ nhận thực tế. Hai phòng thuộc NHAN đều chuyển trạng thái. Không nhận phòng lần hai. | □ |
| C17 | Đang lưu trú → thử sửa giờ nhận đã qua, rút ngắn sai quy tắc và gia hạn khi có đơn kế tiếp. Sau đó thử gia hạn còn trống. | Bảo vệ dữ liệu đã nhận, chặn lịch trùng. Lần hợp lệ cập nhật ngày trả và phần tiền chênh lệch. | □ |
| C18 | Tạo tình huống khách theo giờ còn ở khi khách sau sắp đến trong 60 phút. Kiểm tra nhắc việc, thử nhận khách sau, xử lý đổi phòng phù hợp. | Có nhắc sắp đến hoặc quá giờ. Không nhận hai lượt khách vào cùng phòng. Không tự check-out khách đang ở. | □ |
| C19 | Mở quyết toán theo giờ cho đơn C10 sau khi nhận phòng. Đối chiếu giờ thực tế và cách làm tròn. Thử tiền mặt hoặc chuyển khoản thử. | Đúng số giờ và mức thu theo quy tắc. Xác nhận một lần, tải lại không thu thêm. | □ |
| C20 | NHAN → Check-out. Thêm dịch vụ phát sinh, đối chiếu đã thu và còn thiếu, thử xác nhận thiếu tiền rồi nhập đủ. Kiểm tra xác nhận trả sớm nếu có. | Dịch vụ cũ không bị tính hai lần. Chặn khi thiếu tiền. Thu đủ mới hoàn tất, ghi giờ trả thực tế. | □ |
| C21 | Về sơ đồ ngay sau khi NHAN trả phòng. Kiểm tra cả hai phòng, thử đặt tại quầy ngay. | Hai phòng chuyển **Cần dọn**. Không hiển thị là sẵn sàng nhận khách ngay. | □ |
| C22 | Xác nhận đã dọn một phòng, giữ phòng kia chưa dọn. Thử đánh dấu cần dọn lại rồi hoàn tất dọn cả hai. | Chỉ phòng được chọn đổi trạng thái. Phòng sạch và không vướng lịch khác trở lại Sẵn sàng. | □ |

### 3.4. Bảo trì, đổi phòng và CSKH

| ID | Thao tác | Kết quả mong đợi | KQ |
|---|---|---|---|
| C23 | Chọn một phòng trống → Lên lịch bảo trì. Thử ngày kết thúc trước ngày bắt đầu, bỏ lý do, rồi lưu lịch có ngày kết thúc hợp lệ. | Dữ liệu sai bị chặn. Phòng ngừng bán đúng kỳ. Không tự phát sinh hoàn tiền. | □ |
| C24 | Chọn nhiều phòng → **Bảo trì tất cả**. Thử hủy xem trước, sau đó xác nhận bảo trì không có ngày kết thúc. Chọn lại nhiều phòng và bấm **Kết thúc bảo trì**, sau đó thử kết thúc riêng một phòng khác. | Hủy không ghi lịch. Chỉ phòng đã chọn bị khóa đến khi mở lại. Giữ nguyên trạng thái dọn và các lịch khác. | □ |
| C25 | Thử bảo trì phòng đang có khách và tạo lịch trùng bảo trì. | Có cảnh báo xung đột. Không tự đẩy khách ra, kết thúc đơn hoặc tạo lịch trùng. | □ |
| C26 | Lên lịch bảo trì ảnh hưởng BT1. Xem trước phòng thay, đối chiếu hạng, sức chứa, đặc điểm riêng, thời gian và giá. Xác nhận. | Chuyển đúng phòng đáp ứng mọi điều kiện. Giữ giá và mã đơn, gửi email thử có phòng mới. Không hoàn tiền. | □ |
| C27 | Lên lịch ảnh hưởng BT2 khi có phòng cùng hạng nhưng thiếu đặc điểm riêng. Xem chi tiết rồi bấm Quay lại. | Không tự đổi sang phòng thiếu điều kiện. Hiện mã đơn, khách, liên hệ nếu có, ngày giờ, phòng, đặc điểm và hướng dẫn báo CSKH. Quay lại không đổi đơn. | □ |
| C28 | Mở lại BT2 → **Xác nhận báo cho CSKH**. Thử sai mật khẩu, sau đó nhập đúng mật khẩu Admin chi nhánh A. | Sai mật khẩu không thay đổi dữ liệu. Đúng mật khẩu mới chuyển BT2 vào **Quản lý booking → Chờ xử lý**. Chưa hủy, chưa hoàn. | □ |
| C29 | Giả lập CSKH đã thống nhất với khách ngoài website. Giải phóng phòng đáp ứng điều kiện, vào Chờ xử lý → BT2 → đổi phòng. | Đổi thành công, không còn trong hàng chờ nếu đã xử lý đủ phòng. Không phát sinh hoàn tiền. | □ |
| C30 | Lặp lại báo CSKH cho BT3. Giả lập khách không đồng ý đổi và chọn xử lý hoàn tiền. Thử sai rồi đúng mật khẩu khi được yêu cầu. | Admin chi nhánh xử lý trực tiếp, không cần Admin tổng. Đơn ra khỏi hàng chờ, tiền hoàn đúng khoản đã xác nhận và chỉ ghi một lần. | □ |

**Phân biệt hai luồng** — Ghi nhận đã báo CSKH là một thao tác nội bộ. Cuộc gọi trao đổi với khách diễn ra ngoài website. Không đánh dấu đạt bước đổi phòng hoặc hoàn tiền chỉ vì đơn đã vào hàng chờ.

### 3.5. Hoàn tiền thông thường và yêu cầu của khách

| ID | Thao tác | Kết quả mong đợi | KQ |
|---|---|---|---|
| C31 | Mở danh sách yêu cầu, chọn HT1. Ghi số tiền đã thanh toán, số đã hoàn, số dư ví, số tiền đề xuất và quy tắc áp dụng. | Đúng khách, đúng A, đúng số tiền có thể hoàn. Không dùng mặc định mức hoàn của ca bảo trì cho yêu cầu thông thường. | □ |
| C32 | Xác nhận hoàn HT1 bằng Admin chi nhánh. Không đăng nhập Admin tổng để duyệt. Tải lại và thử xác nhận lần hai. | Trạng thái xử lý hoàn tất, chỉ có một giao dịch. Với hoàn vào ví, số dư sau bằng số dư trước cộng tiền hoàn. Không có bước chờ Admin tổng. | □ |
| C33 | Chọn HT2, từ chối kèm phản hồi. Mở lại danh sách đã xử lý và kiểm tra phía khách. | Lưu phản hồi đúng yêu cầu. Không hủy đơn hoặc cộng tiền trái quyết định. | □ |
| C34 | Xem HUY, kiểm tra điều kiện, xác nhận hủy rồi xem lại lịch phòng và quyền vào phòng. | Hủy đúng đơn, giải phóng phòng, thu hồi mã vào cửa nếu có. Không ghi khoản hoàn ngoài chính sách. | □ |

### 3.6. Các màn hình dùng chung

| ID | Thao tác | Kết quả mong đợi | KQ |
|---|---|---|---|
| C35 | Khách hàng → tìm, tạo, sửa khách thử, xem lịch sử và chi tiết đơn A. Thử chặn, bỏ chặn, ẩn và hiện lại trên hồ sơ dùng riêng cho kiểm thử. | Chức năng được cấp hoạt động. Không lộ lịch sử của B, không có quyền gộp tài khoản như Admin tổng. | □ |
| C36 | Đánh giá khách hàng → lọc số sao, tìm nội dung, trả lời, sửa, ẩn và hiện lại đánh giá A. Tìm đánh giá KHAC. | Tác động đúng đánh giá A, không sửa được đánh giá riêng của B. | □ |
| C37 | Mã giảm giá → tìm và mở mã QA1801A đã tạo. | Xem đúng điều kiện và trạng thái. Không được tạo, sửa, bật hoặc tắt mã. | □ |
| C38 | Trở lại Thống kê, chọn đúng kỳ đã thu và hoàn tiền. Đối chiếu số đơn, thu, hoàn, số phòng và yêu cầu chưa xử lý. | Chỉ số phản ánh giao dịch A, không cộng hai lần và không gộp số liệu B. | □ |

### 3.7. Tạm đóng và mở lại chi nhánh

Chạy nhóm này sau các ca đặt phòng. Dùng khoảng ngày riêng không có khách thật. Ghi nhận ảnh hưởng trước khi xác nhận vì mở lại chi nhánh không tự khôi phục đơn đã hủy.

| ID | Thao tác | Kết quả mong đợi | KQ |
|---|---|---|---|
| C39 | Sơ đồ vận hành → **Tạm đóng chi nhánh**. Nhập ngày sai, thử hủy xem trước, thử khoảng có khách đang ở. | Không lưu dữ liệu sai, không đóng ngoài ý muốn. Cảnh báo xung đột, bảo vệ lượt lưu trú hiện tại. | □ |
| C40 | Chọn khoảng hợp lệ có ngày kết thúc và không có đơn. Nhập lý do, thử sai rồi đúng mật khẩu xác nhận của chính quản lý A. | Lịch có hiệu lực trực tiếp sau xác nhận đúng. Không phát sinh yêu cầu phê duyệt Admin tổng. | □ |
| C41 | Ở cửa sổ khách, tra A trong và ngoài khoảng đóng. Thử đặt tại quầy trong kỳ đóng, kiểm tra B cùng ngày. | A không nhận đặt mới trùng kỳ đóng ở cả hai kênh. Ngoài kỳ vẫn bán nếu có phòng. B không bị tác động. | □ |
| C42 | Gỡ lịch đóng. Tạo lại lịch không có ngày kết thúc ở khoảng không có đơn, kiểm tra ngày xa hơn rồi mở lại. | Lịch vô thời hạn chặn đặt cho đến khi gỡ. Quản lý A tự mở lại. Các lịch bảo trì riêng còn hiệu lực vẫn được giữ. | □ |
| C43 | Mở lại sơ đồ, kiểm tra một phòng sạch, một phòng cần dọn và một phòng còn lịch bảo trì. Đăng xuất, bấm Back và tải lại. | Không tự chuyển mọi phòng sang Sẵn sàng. Phiên quản lý đã thoát, dữ liệu không còn truy cập được. | □ |

## 4. Đối soát cuối buổi và hoàn nguyên

Đăng nhập lại Admin tổng **chỉ để đối soát và dọn dữ liệu** sau khi đã hoàn thành C43. Không dùng bước này làm điều kiện phê duyệt cho phần 3.

| ID | Thao tác | Kết quả mong đợi | KQ |
|---|---|---|---|
| K01 | Chọn A, mở Giám sát booking. Đối chiếu C10, NHAN, DOI, BT1–BT3, HT1–HT2 và HUY. | Trạng thái, phòng, thời điểm, số tiền giống kết quả đã ghi ở tài khoản chi nhánh. | □ |
| K02 | Mở Nhật ký thao tác, lọc theo nhân viên vừa tạo. Đối chiếu các lần đổi phòng, xử lý hoàn và đóng/mở A. | Truy vết đúng người thao tác, đối tượng và thời điểm. Không ghi nhận Admin tổng là người phê duyệt thay. | □ |
| K03 | Chọn B, so sánh đơn KHAC, tồn phòng, doanh thu và lịch đóng với ban đầu. | Không có thay đổi ngoài phạm vi đã chủ động thiết lập trong môi trường thử. | □ |
| K04 | Gỡ lịch thử còn sót, trả tỷ lệ khu vực ban đầu, tắt voucher thử, ẩn cơ sở thử và khóa tài khoản thử nếu không dùng tiếp. Ưu tiên phục hồi bản dữ liệu thử ban đầu khi có thao tác gộp hoặc hoàn tiền. | Môi trường được trả về trạng thái đã thống nhất. Không xóa lịch sử giao dịch thật. | □ |

## 5. Biên bản kết quả

| Nhóm | Tổng số ca | Đạt | Lỗi | Bị chặn | Chưa chạy |
|---|---:|---:|---:|---:|---:|
| Admin tổng T01–T55 | 55 | | | | |
| Tạo tài khoản và đổi phiên TK01–TK08 | 8 | | | | |
| Admin chi nhánh C01–C43 | 43 | | | | |
| Đối soát K01–K04 | 4 | | | | |
| **Tổng** | **110** | | | | |

### Mẫu ghi lỗi

| Mã lỗi / ID ca | Dữ liệu và bước tái hiện | Mong đợi | Thực tế | Mức độ | Minh chứng đã che dữ liệu | Kết quả thử lại |
|---|---|---|---|---|---|---|
| … | … | … | … | … | … | … |

**Không kết luận đạt** nếu còn lỗi truy cập sai chi nhánh, bỏ qua phân quyền, đặt trùng phòng, sai tiền, hoàn trùng hoặc mất dữ liệu. Với ca chưa chạy hoặc bị chặn, ghi rõ phần còn thiếu. Cộng bốn cột trạng thái để đối chiếu với tổng số ca.

**Phạm vi** — Tài liệu kiểm thử thủ công giao diện và các luồng phân quyền Admin. Lịch sao lưu trên máy chủ có quy trình kiểm tra riêng trong [hướng dẫn vận hành sao lưu](../project/backend/ops/RETENTION.md).
