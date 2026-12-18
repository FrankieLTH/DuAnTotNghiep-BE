SET @ddl = IF(EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'apartments' AND column_name = 'rooms_per_floor'), 'SELECT 1', 'ALTER TABLE apartments ADD rooms_per_floor SMALLINT UNSIGNED NULL');
PREPARE floor_default FROM @ddl;
EXECUTE floor_default;
DEALLOCATE PREPARE floor_default;
