-- Script sửa toàn bộ dữ liệu lỗi bảng mã (Mojibake UTF-8) trong Database
SET NAMES utf8mb4;

-- 1. Vouchers
UPDATE vouchers SET title = 'Giảm 10% cho khách hàng mới' WHERE id = 1 OR code = 'WELCOME2026';
UPDATE vouchers SET title = 'Giảm ngay 200K đơn từ 1.5 triệu' WHERE id = 2 OR code = 'SUMMERVIP';

-- 2. Room Groups
UPDATE room_groups SET name = 'Phòng góc' WHERE id = 1;
UPDATE room_groups SET name = 'Hành lang' WHERE id = 2;
UPDATE room_groups SET name = 'Giữa dãy' WHERE id = 3;
UPDATE room_groups SET name = 'Cuối dãy' WHERE id = 4;
UPDATE room_groups SET name = 'Gần cầu thang' WHERE id = 5;
UPDATE room_groups SET name = 'Gần thang máy' WHERE id = 6;

-- 3. Room Features
UPDATE room_features SET name = 'View biển trực diện' WHERE id = 1;
UPDATE room_features SET name = 'View biển một phần' WHERE id = 2;
UPDATE room_features SET name = 'View hồ bơi' WHERE id = 3;
UPDATE room_features SET name = 'View núi' WHERE id = 4;
UPDATE room_features SET name = 'View vườn' WHERE id = 5;
UPDATE room_features SET name = 'Đón nắng sáng' WHERE id = 6;
UPDATE room_features SET name = 'Hoàng hôn' WHERE id = 7;
UPDATE room_features SET name = 'Đón gió biển' WHERE id = 8;
UPDATE room_features SET name = 'Yên tĩnh' WHERE id = 9;
UPDATE room_features SET name = 'Nhiều cửa sổ / thoáng' WHERE id = 10;
UPDATE room_features SET name = 'Cách âm tốt' WHERE id = 11;
UPDATE room_features SET name = 'Ban công riêng' WHERE id = 12;
UPDATE room_features SET name = 'Cửa kính sát sàn' WHERE id = 13;
UPDATE room_features SET name = 'Bồn tắm ngâm' WHERE id = 14;
UPDATE room_features SET name = 'Jacuzzi riêng' WHERE id = 15;
UPDATE room_features SET name = 'Gác lửng' WHERE id = 16;
UPDATE room_features SET name = 'Bếp nhỏ' WHERE id = 17;
UPDATE room_features SET name = 'Phòng thông nhau' WHERE id = 18;

-- 4. Users
UPDATE users SET full_name = 'Nguyễn Nhật Huy' WHERE id = 1;
UPDATE users SET full_name = 'Trần Thị Mai (Lễ tân)' WHERE id = 2;
UPDATE users SET full_name = 'Lê Văn An' WHERE id = 3;
UPDATE users SET full_name = 'Phạm Minh Tuấn' WHERE id = 4;
UPDATE users SET full_name = 'Hoàng Thu Thảo' WHERE id = 5;

-- 5. Staff
UPDATE staff SET full_name = 'Nguyễn Nhật Huy' WHERE staff_id = 1;
UPDATE staff SET full_name = 'Trần Thị Mai (Lễ tân)' WHERE staff_id = 2;

-- 6. Customer
UPDATE customer SET full_name = 'Lê Văn An' WHERE customer_id = 3 OR email = 'demo-contact-04@example.test';
UPDATE customer SET full_name = 'Phạm Minh Tuấn' WHERE customer_id = 4 OR email = 'demo-contact-05@example.test';
UPDATE customer SET full_name = 'Hoàng Thu Thảo' WHERE customer_id = 5 OR email = 'demo-contact-06@example.test';

-- 7. Bookings
UPDATE bookings SET guests_list = '[{\"name\":\"Lê Văn An\",\"phone\":\"0987654321\",\"cccd\":\"001200012345\"}]' WHERE id = 1;
UPDATE bookings SET guests_list = '[{\"name\":\"Phạm Minh Tuấn\",\"phone\":\"0978123456\",\"cccd\":\"036095009876\"}]' WHERE id = 2;
UPDATE bookings SET guests_list = '[{\"name\":\"Hoàng Thu Thảo\",\"phone\":\"0965432187\",\"cccd\":\"012345678901\"}]' WHERE id = 3;

-- 8. Room Blocks
UPDATE room_blocks SET reason = 'Chuyển từ trạng thái cũ' WHERE reason LIKE 'Chuy%tr%th%c%';
