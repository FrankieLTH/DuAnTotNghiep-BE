// Voucher checks: public list/preview + apply/remove on a real draft booking.
// Usage: npm run test:voucher (requires backend + MySQL + Redis)
require('dotenv').config();

const crypto = require('crypto');
const mysql = require('mysql2/promise');
const jwt = require('jsonwebtoken');
const Redis = require('ioredis');

const API = (process.env.TEST_API_URL || 'http://127.0.0.1:3002/api').replace(/\/$/, '');

async function api(path, options = {}) {
  const response = await fetch(API + path, options);
  const text = await response.text();
  let body;
  try { body = JSON.parse(text); } catch { body = text; }
  return { status: response.status, body };
}

(async () => {
  const db = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USERNAME || 'duanmoi',
    password: process.env.DB_PASSWORD || 'duanmoi_local',
    database: process.env.DB_DATABASE || 'duanmoi',
  });
  const redis = new Redis(process.env.REDIS_URL || 'redis://127.0.0.1:6379', { lazyConnect: true, maxRetriesPerRequest: 1 });
  await redis.connect();

  const checks = [];
  const check = (label, ok, detail) => checks.push({ label, ok, detail });
  let customerId = null;
  let bookingId = null;
  let jti = null;

  try {
    const list = await api('/customer/vouchers');
    check('public voucher list returns active codes', list.status === 200 && Array.isArray(list.body) && list.body.some((v) => v.code === 'WELCOME10'), list);

    const valid = await api('/customer/vouchers/apply', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'WELCOME10', order_value: 1200000 }),
    });
    check('WELCOME10 on 1.2m -> 120k discount', valid.status === 201 || valid.status === 200 ? Number(valid.body.discount_amount) === 120000 : false, valid);

    const belowMin = await api('/customer/vouchers/apply', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'WELCOME10', order_value: 500000 }),
    });
    check('below minimum order is rejected', belowMin.status === 400, belowMin);

    const email = `qa-voucher-${Date.now()}@example.com`;
    const [customer] = await db.query('INSERT INTO customer (email, full_name) VALUES (?, ?)', [email, 'QA Voucher']);
    customerId = customer.insertId;
    const [booking] = await db.query(
      `INSERT INTO bookings (booking_code, apartment_id, customer_id, adults, children, booking_type, booking_status,
         verification_status, source, total_price, discount_amount, booked_start_time, booked_end_time, hold_expires_at, checkout_data, created_at, updated_at)
       VALUES (?, 1, ?, 1, 0, 'overnight', 'draft', 'pending', 'online', 1200000, 0, '2026-12-25 07:00:00', '2026-12-27 05:00:00', DATE_ADD(NOW(), INTERVAL 15 MINUTE), '{}', NOW(), NOW())`,
      [`QA-VOUCHER-${Date.now()}`, customerId],
    );
    bookingId = booking.insertId;
    await db.query(
      'INSERT INTO booking_rooms (bookings_id, room_types_id, room_id, adults, children, unit_price, created_at) VALUES (?, 1, 2, 1, 0, 1200000, NOW())',
      [bookingId],
    );

    jti = crypto.randomUUID();
    const token = jwt.sign(
      { sub: customerId, email, type: 'customer', scope: 'lookup', jti },
      process.env.JWT_SECRET,
      { expiresIn: '2h' },
    );
    await redis.set(`customer:session:${jti}`, String(customerId), 'EX', 7200);
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

    const applied = await api(`/customer/bookings/${bookingId}/voucher`, {
      method: 'PUT', headers, body: JSON.stringify({ code: 'WELCOME10' }),
    });
    const [afterApply] = await db.query('SELECT voucher_id, discount_amount, total_price FROM bookings WHERE id = ?', [bookingId]);
    check('apply voucher to booking -> 1.08m', applied.status === 200 && Number(afterApply[0].total_price) === 1080000 && Number(afterApply[0].discount_amount) === 120000, applied);
    check('booking stores voucher_id', Number(afterApply[0].voucher_id) > 0, afterApply);

    const removed = await api(`/customer/bookings/${bookingId}/voucher`, { method: 'DELETE', headers });
    const [afterRemove] = await db.query('SELECT voucher_id, discount_amount, total_price FROM bookings WHERE id = ?', [bookingId]);
    check('remove voucher restores 1.2m', removed.status === 200 && Number(afterRemove[0].total_price) === 1200000 && Number(afterRemove[0].discount_amount) === 0 && afterRemove[0].voucher_id === null, removed);
  } finally {
    if (jti) await redis.del(`customer:session:${jti}`).catch(() => {});
    await redis.quit().catch(() => {});
    if (bookingId) {
      await db.query('DELETE FROM booking_rooms WHERE bookings_id = ?', [bookingId]);
      await db.query('DELETE FROM bookings WHERE id = ?', [bookingId]);
    }
    if (customerId) await db.query('DELETE FROM customer WHERE customer_id = ?', [customerId]);
    await db.end();
  }

  let failed = 0;
  for (const item of checks) {
    console.log(`${item.ok ? 'PASS' : 'FAIL'} - ${item.label}`);
    if (!item.ok) { failed++; console.log(JSON.stringify(item.detail)); }
  }
  if (failed) process.exitCode = 1;
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
