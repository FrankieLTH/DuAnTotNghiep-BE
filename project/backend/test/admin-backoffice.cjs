// Exercises the Phase 3B admin backoffice APIs against a running backend.
// Usage: npm run test:admin (requires backend + local MySQL)
require('dotenv').config();

const mysql = require('mysql2/promise');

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

  let staffId = null;
  const checks = [];
  const check = (label, ok, detail) => checks.push({ label, ok, detail });

  try {
    const login = await api('/auth/admin/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@example.test', password: 'Local-Demo-Booking-2026' }),
    });
    const token = login.body?.access_token;
    if (!token) throw new Error('Admin login failed: ' + JSON.stringify(login.body));
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

    const vouchers = await api('/admin/catalog/vouchers', { headers });
    check('vouchers API returns seeded rows', vouchers.status === 200 && Array.isArray(vouchers.body) && vouchers.body.length >= 3, vouchers);

    const email = `qa-staff-${Date.now()}@example.com`;
    const created = await api('/admin/staff', {
      method: 'POST', headers,
      body: JSON.stringify({ full_name: 'QA Staff', email, phone: '0901234567', role: 'manager', apartment_id: 1 }),
    });
    staffId = created.body?.staff_id || null;
    check('create staff returns staff_id', (created.status === 201 || created.status === 200) && !!staffId, created);

    if (staffId) {
      const profile = await api(`/admin/staff/${staffId}/profile`, {
        method: 'PUT', headers,
        body: JSON.stringify({ full_name: 'QA Staff Updated', email, phone: '0907654321', role: 'manager', apartment_id: 1 }),
      });
      check('update staff profile', profile.status === 200 || profile.status === 201, profile);

      const reset = await api(`/admin/staff/${staffId}/reset-password`, { method: 'POST', headers, body: '{}' });
      check('reset staff password returns temp password', reset.status === 201 || reset.status === 200, reset);

      const blocked = await api(`/admin/staff/${staffId}`, {
        method: 'PUT', headers, body: JSON.stringify({ is_blocked: true }),
      });
      check('block staff', blocked.status === 200 || blocked.status === 201, blocked);
    }
  } finally {
    if (staffId) {
      await db.query('DELETE FROM staff WHERE staff_id = ?', [staffId]);
      await db.query("DELETE FROM audit_logs WHERE entity_id = ? AND LOWER(entity_type) LIKE '%staff%'", [staffId]);
    }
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
