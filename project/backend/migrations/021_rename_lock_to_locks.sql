-- Chuẩn hóa tên bảng khóa điện tử về `locks` (số nhiều) để khớp entity `Lock`
-- và toàn bộ truy vấn trong backend. An toàn khi chạy nhiều lần.
--
-- Bối cảnh: schema cũ tạo bảng `lock` (số ít), trong khi code và entity dùng
-- `locks`, khiến các màn admin booking/lock báo 500 "Table 'duanmoi.locks' doesn't exist".

SET @has_singular := (
  SELECT COUNT(*) FROM information_schema.TABLES
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lock'
);
SET @has_plural := (
  SELECT COUNT(*) FROM information_schema.TABLES
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'locks'
);

SET @sql := IF(
  @has_singular = 1 AND @has_plural = 0,
  'RENAME TABLE `lock` TO `locks`',
  'DO 0'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
