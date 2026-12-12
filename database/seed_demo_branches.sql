SET NAMES utf8mb4;
START TRANSACTION;

INSERT INTO apartments (name, address, hotline)
SELECT seed.name, seed.address, '0908888888'
FROM (
  SELECT 'Đồi Bông Gòn - CN3: Bãi Sau' AS name, 'Đường Thùy Vân, phường Vũng Tàu, TP. Hồ Chí Minh' AS address
  UNION ALL SELECT 'Đồi Bông Gòn - CN4: Bãi Dâu', 'Đường Trần Phú, phường Vũng Tàu, TP. Hồ Chí Minh'
) seed LEFT JOIN apartments a ON a.name = seed.name
WHERE a.id IS NULL;

INSERT INTO room_types (apartment_id, name, base_price, max_occupancy, description, bed_config, area)
SELECT a.id, IF(a.name = 'Đồi Bông Gòn - CN3: Bãi Sau', seed.bai_sau, seed.bai_dau), seed.price, seed.capacity,
  CONCAT(IF(a.name = 'Đồi Bông Gòn - CN3: Bãi Sau', seed.bai_sau, seed.bai_dau), ' tại ', a.name), seed.bed, seed.area
FROM apartments a CROSS JOIN (
  SELECT 'Studio Cozy' AS legacy_name, 'Studio Chân Sóng' AS bai_sau, 'Studio Vườn Dâu' AS bai_dau,
    650000 AS price, 2 AS capacity, '1 giường King' AS bed, 26 AS area
  UNION ALL SELECT '1-Bedroom Deluxe', 'Deluxe Bình Minh', 'Deluxe Đá Ven Vịnh', 980000, 3, '1 giường King, 1 sofa bed', 38
  UNION ALL SELECT '2-Bedroom Suite', 'Suite Cát Vàng', 'Suite Vịnh Dâu', 1480000, 4, '2 giường Queen', 55
) seed LEFT JOIN room_types t ON t.apartment_id = a.id
  AND t.name IN (seed.legacy_name, IF(a.name = 'Đồi Bông Gòn - CN3: Bãi Sau', seed.bai_sau, seed.bai_dau))
WHERE a.name IN ('Đồi Bông Gòn - CN3: Bãi Sau', 'Đồi Bông Gòn - CN4: Bãi Dâu') AND t.id IS NULL;

INSERT INTO rooms (apartment_id, room_type_id, room_number, floor)
SELECT a.id, t.id, CONCAT(IF(a.name = 'Đồi Bông Gòn - CN3: Bãi Sau', 'S', 'D'), seed.room_number), seed.floor
FROM apartments a JOIN room_types t ON t.apartment_id = a.id
JOIN (
  SELECT '101' AS room_number, 'Studio Cozy' AS legacy_type, 'Studio Chân Sóng' AS bai_sau, 'Studio Vườn Dâu' AS bai_dau, 1 AS floor
  UNION ALL SELECT '102', 'Studio Cozy', 'Studio Chân Sóng', 'Studio Vườn Dâu', 1
  UNION ALL SELECT '201', '1-Bedroom Deluxe', 'Deluxe Bình Minh', 'Deluxe Đá Ven Vịnh', 2
  UNION ALL SELECT '202', '1-Bedroom Deluxe', 'Deluxe Bình Minh', 'Deluxe Đá Ven Vịnh', 2
  UNION ALL SELECT '301', '2-Bedroom Suite', 'Suite Cát Vàng', 'Suite Vịnh Dâu', 3
  UNION ALL SELECT '302', '2-Bedroom Suite', 'Suite Cát Vàng', 'Suite Vịnh Dâu', 3
) seed ON t.name IN (seed.legacy_type, IF(a.name = 'Đồi Bông Gòn - CN3: Bãi Sau', seed.bai_sau, seed.bai_dau))
LEFT JOIN rooms r ON r.apartment_id = a.id AND r.room_number = CONCAT(IF(a.name = 'Đồi Bông Gòn - CN3: Bãi Sau', 'S', 'D'), seed.room_number)
WHERE a.name IN ('Đồi Bông Gòn - CN3: Bãi Sau', 'Đồi Bông Gòn - CN4: Bãi Dâu') AND r.room_id IS NULL;

INSERT IGNORE INTO room_feature_map (room_id, feature_id)
SELECT r.room_id, f.id
FROM rooms r JOIN apartments a ON a.id = r.apartment_id
JOIN (
  SELECT 'S101' AS room_number, 'View biển một phần' AS feature
  UNION ALL SELECT 'S201', 'View biển trực diện'
  UNION ALL SELECT 'S301', 'View biển trực diện'
  UNION ALL SELECT 'D201', 'View biển một phần'
  UNION ALL SELECT 'D301', 'View biển trực diện'
  UNION ALL SELECT 'S201', 'Ban công riêng'
  UNION ALL SELECT 'S301', 'Ban công riêng'
  UNION ALL SELECT 'D301', 'Ban công riêng'
) seed ON seed.room_number = r.room_number
JOIN room_features f ON f.name = seed.feature AND f.is_active = 1
WHERE a.name IN ('Đồi Bông Gòn - CN3: Bãi Sau', 'Đồi Bông Gòn - CN4: Bãi Dâu');

COMMIT;
