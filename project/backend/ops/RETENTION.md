# Lưu dữ liệu trên VPS

Hai timer systemd chạy theo giờ Việt Nam, tự chạy bù khi máy khởi động lại. Lỗi được thử lại sau một giờ. Mỗi loại có một bản hiện hành trong `/var/lib/dbg-retention`. Tách khóa 32 byte ở `/etc/doi-bong-gon/archive.key`. Cần bảo vệ khóa và có phương án dự phòng riêng khi chuyển máy. Mất khóa sẽ không đọc được file. Cả hai hiện cùng nằm trên một VPS.

- `dbg-retention-bookings.timer` chạy ngày 1 tháng 1 lúc 00:01. Giữ ba năm trọn vẹn và năm hiện tại. Ví dụ ngày 01/01/2030 dọn hồ sơ đã kết thúc trước 01/01/2027. Đơn chưa kết thúc, yêu cầu hoặc hoàn tiền còn mở và thanh toán cần đối soát được giữ lại. Đơn hết hạn được ẩn và gỡ thông tin khách trên booking, giữ mã đơn và số liệu tài chính. Không xuất ảnh giấy tờ, OCR thô và bảng mã khóa.
- `dbg-retention-audit.timer` chạy ngày đầu mỗi quý lúc 00:05. Giữ quý trước và quý hiện tại. Ví dụ ngày 01/04/2030 xóa log trước 01/01/2030.
- Trước khi dọn, tác vụ kiểm tra có thể giải mã bản sao tạm. Tác vụ kiểm tra tiếp bản mới trong giao dịch, commit rồi thay bản cũ và gỡ bản tạm. Chạy lại cùng kỳ chỉ kiểm tra bản hiện hành. Không dùng bản này để phục hồi toàn bộ hệ thống hoặc thay thế kho chứng từ tài chính.

## Kiểm tra và trích xuất

Chạy dưới quyền root trên VPS. Lệnh verify chỉ in số lượng. Thay bookings bằng audit để kiểm tra nhật ký.

```bash
systemctl list-timers 'dbg-retention*'
journalctl -u dbg-retention@bookings.service -n 30
cd /home/onedash/doi_bong_gon_final/doi_bong_gon_final/backend
export STATE_DIRECTORY=/var/lib/dbg-retention CREDENTIALS_DIRECTORY=/etc/doi-bong-gon
nodebin=/home/onedash/.local/share/mise/installs/node/24.0.1/bin/node
"$nodebin" scripts/retention.cjs bookings verify
```

Để khôi phục, chuyển đầu ra của lệnh `"$nodebin" scripts/retention.cjs bookings export` trực tiếp vào công cụ nhập dữ liệu trong môi trường cách ly. JSON có khóa `tables`, mỗi bảng chứa mảng các dòng. Khớp phiên bản lược đồ và khóa ngoại của chi nhánh, khách, phòng, dịch vụ trước khi nhập. Nhập bookings trước các bảng liên quan, booking_rooms trước booking_room_assignments. Kiểm tra số dòng và đối soát ID trong cơ sở dữ liệu thử trước khi phục hồi dữ liệu cần thiết. Không ghi đè giao dịch mới, không lưu bản giải mã trong thư mục web hoặc nhật ký.
