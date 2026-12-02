-- Migration bổ sung các cột còn thiếu cho bảng customer
ALTER TABLE customer
  ADD COLUMN IF NOT EXISTS date_of_birth DATE NULL AFTER phone,
  ADD COLUMN IF NOT EXISTS id_type ENUM('cccd', 'passport') NULL AFTER date_of_birth,
  ADD COLUMN IF NOT EXISTS id_number VARCHAR(50) NULL AFTER id_type;
