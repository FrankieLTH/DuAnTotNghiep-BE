// End-to-end checks for the review feedback that can run without email/OTP:
// past-date blocking, lookup pre-check and the spare-room swap.
// Usage: npm run test:review (requires a running backend + local MySQL)
require('dotenv').config();

const mysql = require('mysql2/promise');

const API = (process.env.TEST_API_URL || 'http://127.0.0.1:3002/api').replace(/\/$/, '');
const ADMIN_EMAIL = process.env.TEST_ADMIN_EMAIL || 'admin@example.test';
const ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD || 'Local-Demo-Booking-2026';

const bkk = (offsetDays = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' })
  .format(new Date(Date.now() + offsetDays * 86400000));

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

  const created = { bookings: [], customers: [] };
  const checks = [];
  const check = (label, ok, detail) => checks.push({ label, ok, detail });

  try {
    const login = await api('/auth/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
    });
    const token = login.body?.access_token;
    if (!token) throw new Error(`Admin login failed: ${JSON.stringify(login.body)}`);
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

    const past = await api(`/rooms/baskets?apartment_id=1&check_in=${bkk(-1)}&check_out=${bkk(1)}&adults=2&rooms=1&stay_type=fullday`);
    const future = await api(`/rooms/baskets?apartment_id=1&check_in=${bkk(7)}&check_out=${bkk(9)}&adults=2&rooms=1&stay_type=fullday`);
    check('past check-in rejected (400)', past.status === 400, past);
    check('future check-in accepted (200)', future.status === 200, future);

    const suffix = Date.now();
    const withBookingEmail = `review-with-booking-${suffix}@example.com`;
    const withoutBookingEmail = `review-no-booking-${suffix}@example.com`;
    const [customerA] = await db.query('INSERT INTO customer (email, full_name) VALUES (?, ?)', [withBookingEmail, 'Review With Booking']);
    const [customerB] = await db.query('INSERT INTO customer (email, full_name) VALUES (?, ?)', [withoutBookingEmail, 'Review No Booking']);
    created.customers.push(customerA.insertId, customerB.insertId);
    const [booking] = await db.query(
      `INSERT INTO bookings (booking_code, apartment_id, customer_id, adults, children, booking_type, booking_status,
         verification_status, source, total_price, booked_start_time, booked_end_time, created_at, updated_at)
       VALUES (?, 1, ?, 1, 0, 'overnight', 'confirmed', 'passed', 'online', 600000, ?, ?, NOW(), NOW())`,
      [`REVIEW-${suffix}`, customerA.insertId, `${bkk(20)} 07:00:00`, `${bkk(22)} 05:00:00`],
    );
    created.bookings.push(booking.insertId);

    const hasBooking = await api('/customer/auth/lookup/check', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: withBookingEmail }),
    });
    const noBooking = await api('/customer/auth/lookup/check', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: withoutBookingEmail }),
    });
    const ok2xx = (status) => status === 200 || status === 201;
    check('lookup email with booking -> true', ok2xx(hasBooking.status) && hasBooking.body?.has_bookings === true, hasBooking);
    check('lookup email without booking -> false', ok2xx(noBooking.status) && noBooking.body?.has_bookings === false, noBooking);

    const [spareRows] = await db.query(
      "SELECT id FROM rooms WHERE note LIKE 'SPARE%' AND room_type_id = 1 AND deleted_at IS NULL LIMIT 1",
    );
    if (!spareRows.length) {
      console.log('SKIP - spare-room test (run npm run db:spare-rooms first)');
    } else {
      const spareId = spareRows[0].id;
      const [spareBooking] = await db.query(
        `INSERT INTO bookings (booking_code, apartment_id, adults, children, booking_type, booking_status,
           verification_status, source, total_price, booked_start_time, booked_end_time, created_at, updated_at)
         VALUES (?, 1, 1, 0, 'overnight', 'confirmed', 'passed', 'admin', 600000, ?, ?, NOW(), NOW())`,
        [`REVIEW-SPARE-${suffix}`, `${bkk(25)} 07:00:00`, `${bkk(27)} 05:00:00`],
      );
      created.bookings.push(spareBooking.insertId);
      await db.query(
        'INSERT INTO booking_rooms (bookings_id, room_types_id, room_id, adults, children, unit_price, created_at) VALUES (?, 1, 2, 1, 0, 600000, NOW())',
        [spareBooking.insertId],
      );
      await db.query('UPDATE rooms SET is_hidden = 0 WHERE id = ?', [spareId]);
      const moved = await api(`/admin/bookings/${spareBooking.insertId}/change-room`, {
        method: 'PUT', headers, body: JSON.stringify({ new_room_id: spareId }),
      });
      const [after] = await db.query('SELECT room_id FROM booking_rooms WHERE bookings_id = ?', [spareBooking.insertId]);
      await db.query('UPDATE rooms SET is_hidden = 1 WHERE id = ?', [spareId]);
      check('spare room swap accepted (200)', moved.status === 200, moved);
      check('booking moved to spare room', Number(after[0]?.room_id) === Number(spareId), after);
    }
  } finally {
    for (const id of created.bookings) {
      await db.query('DELETE FROM booking_rooms WHERE bookings_id = ?', [id]);
      await db.query('DELETE FROM bookings WHERE id = ?', [id]);
    }
    for (const id of created.customers) await db.query('DELETE FROM customer WHERE customer_id = ?', [id]);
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
