// Admin customer account CRUD against a running backend + local MySQL.
// Usage: npm run test:admin-customers
require('dotenv').config({ path: require('node:path').join(__dirname, '../.env'), quiet: true });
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
  const checks = [];
  const check = (label, ok, detail) => checks.push({ label, ok, detail });
  let customerId = null;
  const email = `qa-admin-customer-${Date.now()}@example.test`;

  try {
    const login = await api('/auth/admin/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@example.test', password: 'Local-Demo-Booking-2026' }),
    });
    const token = login.body?.access_token;
    if (!token) throw new Error('Admin login failed: ' + JSON.stringify(login.body));
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

    const created = await api('/admin/customers', {
      method: 'POST', headers,
      body: JSON.stringify({ full_name: 'QA Admin Customer', email, phone: '0901234567' }),
    });
    customerId = created.body?.id || null;
    check('create customer returns id', (created.status === 201 || created.status === 200) && !!customerId, created);

    const search = await api(`/admin/customers?search=${encodeURIComponent(email)}`, { headers });
    const row = Array.isArray(search.body?.items) ? search.body.items[0] : null;
    check('read customer in list', search.status === 200 && row?.id === customerId, search);
    check('new customer is unactivated', row?.account_type === 'GUEST_UNACTIVATED', row);

    const updated = await api(`/admin/customers/${customerId}`, {
      method: 'PUT', headers,
      body: JSON.stringify({ full_name: 'QA Admin Customer Updated', phone: '0907654321', date_of_birth: '1995-08-20', id_type: 'cccd', id_number: '079203004561' }),
    });
    check('update customer', updated.status === 200 || updated.status === 201, updated);

    const detail = await api(`/admin/customers/${customerId}`, { headers });
    check('detail returns updated profile', detail.status === 200
      && detail.body?.full_name === 'QA Admin Customer Updated'
      && detail.body?.date_of_birth === '1995-08-20'
      && detail.body?.id_type === 'cccd'
      && detail.body?.id_number === '079203004561', detail);

    const invalidPhone = await api(`/admin/customers/${customerId}`, {
      method: 'PUT', headers, body: JSON.stringify({ phone: '123' }),
    });
    check('invalid phone rejected', invalidPhone.status === 400, invalidPhone);
    const invalidId = await api(`/admin/customers/${customerId}`, {
      method: 'PUT', headers, body: JSON.stringify({ id_type: 'cccd', id_number: '' }),
    });
    check('incomplete identity rejected', invalidId.status === 400, invalidId);

    await db.query('UPDATE CUSTOMER SET account_created_at = NOW(), email_verified_at = NOW() WHERE customer_id = ?', [customerId]);
    const activated = await api(`/admin/customers/${customerId}`, { headers });
    check('activated account is REGISTERED', activated.body?.account_type === 'REGISTERED', activated.body);

    const hidden = await api(`/admin/customers/${customerId}/toggle-hide`, {
      method: 'POST', headers, body: JSON.stringify({ is_hidden: true }),
    });
    check('hide customer (soft delete)', hidden.status === 200 || hidden.status === 201, hidden);
    const hiddenDetail = await api(`/admin/customers/${customerId}`, { headers });
    check('hidden flag persisted', hiddenDetail.body?.is_hidden === true, hiddenDetail.body);

    const shown = await api(`/admin/customers/${customerId}/toggle-hide`, {
      method: 'POST', headers, body: JSON.stringify({ is_hidden: false }),
    });
    check('unhide customer', shown.status === 200 || shown.status === 201, shown);
  } finally {
    if (customerId) {
      await db.query("DELETE FROM audit_logs WHERE entity_type = 'CUSTOMER' AND entity_id = ?", [customerId]).catch(() => {});
      await db.query('DELETE FROM CUSTOMER WHERE customer_id = ?', [customerId]).catch(() => {});
    }
    await db.end();
  }

  const failed = checks.filter(c => !c.ok);
  for (const c of checks) console.log(`${c.ok ? 'PASS' : 'FAIL'} - ${c.label}`);
  if (failed.length) {
    console.error(JSON.stringify(failed, null, 2));
    process.exitCode = 1;
  } else {
    console.log(`PASS: ${checks.length} admin customer account checks`);
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
