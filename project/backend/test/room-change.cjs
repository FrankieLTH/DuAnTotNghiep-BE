// Integration test for admin room changes.
// Requires a running backend and the local MySQL from project/backend/.env.
// Usage: npm run test:room-change
require('dotenv').config();

const mysql = require('mysql2/promise');

const API = (process.env.TEST_API_URL || 'http://127.0.0.1:3002/api').replace(/\/$/, '');
const ADMIN_EMAIL = process.env.TEST_ADMIN_EMAIL || 'admin@example.test';
const ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD || 'Local-Demo-Booking-2026';

async function api(path, options = {}) {
  const response = await fetch(API + path, options);
  const text = await response.text();
  let body;
  try { body = JSON.parse(text); } catch { body = text; }
  return { status: response.status, body };
}

async function insertBooking(connection, code, roomId, roomTypeId, start, end) {
  const [result] = await connection.query(
    `INSERT INTO bookings
       (booking_code, apartment_id, adults, children, booking_type, booking_status, verification_status,
        source, total_price, booked_start_time, booked_end_time, created_at, updated_at)
     VALUES (?, 1, 1, 0, 'overnight', 'confirmed', 'passed', 'admin', 600000, ?, ?, NOW(), NOW())`,
    [code, start, end],
  );
  await connection.query(
    `INSERT INTO booking_rooms (bookings_id, room_types_id, room_id, adults, children, unit_price, created_at)
     VALUES (?, ?, ?, 1, 0, 600000, NOW())`,
    [result.insertId, roomTypeId, roomId],
  );
  return result.insertId;
}

(async () => {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USERNAME || 'duanmoi',
    password: process.env.DB_PASSWORD || 'duanmoi_local',
    database: process.env.DB_DATABASE || 'duanmoi',
  });

  const created = [];
  let authHeaders = null;
  let maintenanceOriginalStatus = null;
  try {
    const login = await api('/auth/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
    });
    if (!login.body?.access_token) throw new Error(`Admin login failed: ${JSON.stringify(login.body)}`);
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${login.body.access_token}` };
    authHeaders = headers;

    const [[roomBefore]] = await connection.query('SELECT status FROM rooms WHERE id = 1');
    maintenanceOriginalStatus = roomBefore?.status || null;
    const setupMaintenance = await api('/admin/rooms/1/maintenance', {
      method: 'PUT', headers,
      body: JSON.stringify({ enabled: true, reason: 'QA setup for room-change test' }),
    });
    if (setupMaintenance.status >= 300 || setupMaintenance.body?.status !== 'maintenance') {
      throw new Error(`Maintenance setup failed: ${JSON.stringify(setupMaintenance)}`);
    }

    const suffix = Date.now();
    const bookingId = await insertBooking(
      connection, `TEST-CR-${suffix}`, 2, 1,
      '2026-12-10 07:00:00', '2026-12-12 05:00:00',
    );
    created.push(bookingId);

    const change = (roomId) => api(`/admin/bookings/${bookingId}/change-room`, {
      method: 'PUT', headers, body: JSON.stringify({ new_room_id: roomId }),
    });

    const maintenance = await change(1); // B101 is maintenance in the seed
    const wrongType = await change(8);    // room type 3, booking is type 1
    const available = await change(3);    // B103, same type, available

    const [after] = await connection.query('SELECT room_id FROM booking_rooms WHERE bookings_id = ?', [bookingId]);

    const checks = [
      ['maintenance room rejected', maintenance.status === 409, maintenance],
      ['wrong room type rejected', wrongType.status === 400, wrongType],
      ['available room accepted', available.status === 200, available],
      ['room updated to B103', Number(after[0]?.room_id) === 3, after],
    ];

    let failed = 0;
    for (const [label, ok, detail] of checks) {
      console.log(`${ok ? 'PASS' : 'FAIL'} - ${label}`);
      if (!ok) { failed++; console.log(JSON.stringify(detail)); }
    }
    if (failed) process.exitCode = 1;
  } finally {
    for (const id of created) {
      await connection.query('DELETE FROM booking_rooms WHERE bookings_id = ?', [id]);
      await connection.query('DELETE FROM bookings WHERE id = ?', [id]);
    }
    if (authHeaders && maintenanceOriginalStatus) {
      await api('/admin/rooms/1/maintenance', {
        method: 'PUT', headers: authHeaders,
        body: JSON.stringify({
          enabled: maintenanceOriginalStatus === 'maintenance',
          reason: 'QA cleanup for room-change test',
        }),
      });
    }
    await connection.end();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
