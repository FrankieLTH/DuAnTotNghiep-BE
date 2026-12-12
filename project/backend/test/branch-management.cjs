const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const bcrypt = require('bcrypt');
const mysql = require('mysql2/promise');

const database = process.env.BRANCH_TEST_DB;
const origin = new URL(process.env.BRANCH_TEST_API);
assert.match(database, /^dbg_branch_test_[0-9a-f]{8}$/);
assert.equal(origin.hostname, '127.0.0.1');

async function main() {
  const db = await mysql.createConnection({ host: '127.0.0.1', database,
    user: process.env.BRANCH_TEST_USER, password: process.env.BRANCH_TEST_PASSWORD });
  const query = async (sql, args) => (await db.execute(sql, args))[0];
  let token;
  const request = async (path, method = 'GET', body, expected = [200, 201]) => {
    const response = await fetch(new URL(`/api${path}`, origin), { method,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body && JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
    const data = await response.json();
    assert(expected.includes(response.status), `${method} ${path}: HTTP ${response.status} ${data.message || ''}`);
    return data;
  };
  const date = days => new Date(Date.now() + 7 * 3600_000 + days * 86400_000).toISOString().slice(0, 10);

  try {
    const password = randomBytes(20).toString('hex');
    const email = `branches-${randomBytes(4).toString('hex')}@example.invalid`;
    await query('INSERT INTO staff (role_id, full_name, email, password_hash, is_blocked) VALUES (1, ?, ?, ?, 0)',
      ['Branch test admin', email, await bcrypt.hash(password, 10)]);
    token = (await request('/auth/admin/login', 'POST', { email, password })).access_token;
    assert(token);
    const payload = { name: `Test branch ${email.split('@')[0]}`, address: 'Test Vũng Tàu', hotline: '0901234567' };
    const { id } = await request('/admin/branches', 'POST', payload);
    const branch = `/admin/branches/${id}`;
    await request('/admin/branches', 'POST', payload, [409]);
    await request(branch, 'PUT', { address: 'Test new address' });
    assert.equal((await request(branch)).address, 'Test new address');
    await request(`${branch}/hide`, 'POST', {}, [404]);
    await request(branch, 'DELETE', undefined, [404]);
    console.log('PASS create, edit, duplicate and removed hide/delete routes');

    const { id: typeId } = await request('/admin/room-types', 'POST', { apartment_id: id, name: 'Test Studio', base_price: 650000, max_occupancy: 2 });
    const [another] = await query('SELECT id FROM apartments WHERE id <> ? LIMIT 1', [id]);
    await request('/admin/rooms', 'POST', { apartment_id: another.id, room_type_id: typeId, room_number: 'T101', floor: 1 }, [400]);
    const { room_id: roomId } = await request('/admin/rooms', 'POST', { apartment_id: id, room_type_id: typeId, room_number: 'T101', floor: 1 });
    assert(roomId);
    await assert.rejects(query('UPDATE rooms SET apartment_id = ? WHERE room_id = ?', [another.id, roomId]), { code: 'ER_NO_REFERENCED_ROW_2' });
    const totals = (await request('/admin/branches')).find(entry => entry.id === id);
    assert.equal(totals.total_rooms, 1);
    assert.equal(totals.total_room_types, 1);
    console.log('PASS room/type/branch link in the admin API and the DB');

    const baskets = (start, end, apartmentId = id) => request(`/rooms/baskets?${new URLSearchParams({ check_in: date(start), check_out: date(end), stay_type: 'fullday', adults: 2, rooms: 1, ...(apartmentId ? { apartment_id: apartmentId } : {}) })}`);
    const options = (start, end) => request(`/room-types/${typeId}/options?check_in=${date(start)}&check_out=${date(end)}&adults=2`);
    const schedule = { operation: 'maintenance', closure_start: date(7), closure_end: date(9) };
    assert((await baskets(6, 7)).length);
    await request(branch, 'PUT', { ...schedule, closure_end: date(6) }, [400]);
    await request(branch, 'PUT', schedule);
    assert.equal(await request('/apartments').then(rows => rows.find(row => row.id === id).closure_end), date(9));
    assert((await baskets(5, 6)).length);
    assert.deepEqual(await baskets(6, 7), []);
    assert.deepEqual(await baskets(9, 10), []);
    assert((await baskets(10, 11)).length);
    assert.deepEqual(await options(7, 8), []);
    assert((await options(10, 11)).length);
    const all = await baskets(7, 8, null);
    assert(all.length && all.every(basket => basket.apartmentId !== id));
    console.log('PASS maintenance dates, inclusive end, all-branch search and room detail');

    const counter = (start, end, expected) => request('/admin/bookings/manual-hold', 'POST', {
      apartment_id: id, room_type_id: typeId, booking_type: 'extended', check_in: date(start), check_out: date(end),
      adults: 1, children: 0, guest_name: 'Branch test guest', guest_email: email,
    }, expected);
    await counter(7, 8, [409]);
    const hold = await counter(15, 16);
    await request(branch, 'PUT', { operation: 'temporarily_closed', closure_start: date(12) }, [409]);
    assert.equal((await request(branch)).closure_end, date(9));
    await request(`/admin/bookings/${hold.booking_id}/cancel-unpaid`, 'POST', { reason: 'Branch test cleanup' });
    await request(branch, 'PUT', { operation: 'temporarily_closed', closure_start: date(12), closure_end: date(13) }, [400]);
    await request(branch, 'PUT', { operation: 'temporarily_closed', closure_start: date(12) });
    assert.equal((await request(branch)).closure_end, null);
    assert((await baskets(10, 11)).length);
    assert.deepEqual(await baskets(15, 16), []);
    assert.deepEqual(await options(60, 61), []);
    await request(branch, 'PUT', { operation: 'active' });
    assert((await baskets(15, 16)).length);
    console.log('PASS paused counter booking, conflict protection, indefinite closure and reopening');
  } finally {
    await db.end();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
