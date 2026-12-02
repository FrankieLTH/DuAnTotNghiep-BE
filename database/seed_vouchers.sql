-- Seed voucher demo cho stack Docker `duanmoi` (folder 1).
-- Idempotent: chạy nhiều lần không nhân đôi, không ghi đè used_count của mã đã dùng.
-- Nguồn: 3 voucher đang hoạt động trong DB folder 1 (WELCOME10/WEEKEND15/EARLY20).
INSERT IGNORE INTO `vouchers`
  (`code`, `title`, `discount_type`, `discount_value`, `max_discount_amount`,
   `min_order_value`, `usage_limit`, `used_count`, `start_date`, `end_date`, `is_active`)
VALUES
  ('WELCOME10', 'Giảm 10% cho khách mới', 'percentage', 10.00, 500000.00, 1000000.00, 100, 0, '2026-11-01 00:00:00', '2026-12-31 23:59:59', 1),
  ('WEEKEND15', 'Cuối tuần giảm 15%', 'percentage', 15.00, 800000.00, 1500000.00, 50, 0, '2026-11-01 00:00:00', '2026-12-31 23:59:59', 1),
  ('EARLY20', 'Đặt sớm giảm 20%', 'percentage', 20.00, 1000000.00, 2000000.00, 30, 0, '2026-11-01 00:00:00', '2026-12-31 23:59:59', 1);
