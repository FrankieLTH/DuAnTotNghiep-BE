// Seeds a few demo vouchers for the admin screen. Idempotent by code.
require('dotenv').config();

const mysql = require('mysql2/promise');

const VOUCHERS = [
  {
    code: 'WELCOME10',
    title: 'Giảm 10% cho khách mới',
    discount_type: 'percentage',
    discount_value: 10,
    max_discount_amount: 500000,
    min_order_value: 1000000,
    usage_limit: 100,
  },
  {
    code: 'WEEKEND15',
    title: 'Cuối tuần giảm 15%',
    discount_type: 'percentage',
    discount_value: 15,
    max_discount_amount: 800000,
    min_order_value: 1500000,
    usage_limit: 50,
  },
  {
    code: 'EARLY20',
    title: 'Đặt sớm giảm 20%',
    discount_type: 'percentage',
    discount_value: 20,
    max_discount_amount: 1000000,
    min_order_value: 2000000,
    usage_limit: 30,
  },
];

(async () => {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USERNAME || 'duanmoi',
    password: process.env.DB_PASSWORD || 'duanmoi_local',
    database: process.env.DB_DATABASE || 'duanmoi',
  });

  let added = 0;
  for (const voucher of VOUCHERS) {
    const [existing] = await connection.query('SELECT id FROM vouchers WHERE code = ? LIMIT 1', [voucher.code]);
    if (existing.length) continue;
    await connection.query(
      `INSERT INTO vouchers
         (code, title, discount_type, discount_value, max_discount_amount, min_order_value,
          usage_limit, used_count, start_date, end_date, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, '2026-11-01 00:00:00', '2026-12-31 23:59:59', 1)`,
      [
        voucher.code, voucher.title, voucher.discount_type, voucher.discount_value,
        voucher.max_discount_amount, voucher.min_order_value, voucher.usage_limit,
      ],
    );
    added++;
  }

  const [rows] = await connection.query('SELECT id, code, title, is_active FROM vouchers ORDER BY id');
  console.log(`vouchers added: ${added}`);
  console.table(rows);
  await connection.end();
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
