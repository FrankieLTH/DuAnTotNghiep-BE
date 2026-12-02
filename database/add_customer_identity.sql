-- Adds optional identity fields used by the passwordless customer account.
-- Safe to run more than once. Only the `customer` table is changed.
DROP PROCEDURE IF EXISTS add_customer_identity_columns;

DELIMITER //
CREATE PROCEDURE add_customer_identity_columns()
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'customer' AND COLUMN_NAME = 'date_of_birth'
  ) THEN
    ALTER TABLE customer ADD COLUMN date_of_birth DATE NULL AFTER phone;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'customer' AND COLUMN_NAME = 'id_type'
  ) THEN
    ALTER TABLE customer ADD COLUMN id_type ENUM('cccd', 'passport') NULL AFTER date_of_birth;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'customer' AND COLUMN_NAME = 'id_number'
  ) THEN
    ALTER TABLE customer ADD COLUMN id_number VARCHAR(50) NULL AFTER id_type;
  END IF;
END//
DELIMITER ;

CALL add_customer_identity_columns();
DROP PROCEDURE IF EXISTS add_customer_identity_columns;
