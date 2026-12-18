-- Preserve existing amenity IDs and assignments. Hidden items stay linked to their grades.
SET @ddl = IF(EXISTS(
  SELECT 1 FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'amenities' AND COLUMN_NAME = 'is_active'
), 'SELECT 1', 'ALTER TABLE amenities ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1');
PREPARE room_admin_ddl FROM @ddl;
EXECUTE room_admin_ddl;
DEALLOCATE PREPARE room_admin_ddl;

INSERT INTO amenities (name, category)
SELECT seed.name, seed.category
FROM (
  SELECT 'Điều hòa' AS name, 'Trong phòng' AS category
  UNION ALL SELECT 'TV', 'Giải trí'
  UNION ALL SELECT 'Tủ lạnh mini', 'Trong phòng'
  UNION ALL SELECT 'Máy sấy tóc', 'Phòng tắm'
  UNION ALL SELECT 'Bình đun nước', 'Trong phòng'
  UNION ALL SELECT 'Vòi sen nước nóng', 'Phòng tắm'
) seed
WHERE NOT EXISTS (SELECT 1 FROM amenities a WHERE LOWER(TRIM(a.name)) = LOWER(seed.name));

-- Installations can have different foreign-key names from earlier schema versions.
SET @group_fks = (
  SELECT GROUP_CONCAT(DISTINCT CONCAT('DROP FOREIGN KEY `', REPLACE(CONSTRAINT_NAME, '`', '``'), '`') SEPARATOR ', ')
  FROM information_schema.KEY_COLUMN_USAGE
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'rooms' AND COLUMN_NAME = 'room_group_id'
    AND REFERENCED_TABLE_NAME IS NOT NULL
);
SET @ddl = IF(@group_fks IS NULL, 'SELECT 1', CONCAT('ALTER TABLE rooms ', @group_fks));
PREPARE room_admin_ddl FROM @ddl;
EXECUTE room_admin_ddl;
DEALLOCATE PREPARE room_admin_ddl;

SET @ddl = IF(EXISTS(
  SELECT 1 FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'rooms' AND COLUMN_NAME = 'room_group_id'
), 'ALTER TABLE rooms DROP COLUMN room_group_id', 'SELECT 1');
PREPARE room_admin_ddl FROM @ddl;
EXECUTE room_admin_ddl;
DEALLOCATE PREPARE room_admin_ddl;
DROP TABLE IF EXISTS room_groups;
