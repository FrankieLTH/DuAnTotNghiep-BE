const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const bcrypt = require('bcrypt');
const mysql = require('mysql2/promise');

const database = process.env.AUDIT_DB;
const origin = new URL(process.env.AUDIT_API_BASE);
assert(/^dbg_crud_audit_[0-9a-f]{8}$/.test(database), 'Run against a dedicated CRUD test schema.');
assert.equal(origin.protocol, 'http:');
assert.equal(origin.hostname, '127.0.0.1');

async function main() {
  const db = await mysql.createConnection({
    host: '127.0.0.1', database, user: process.env.AUDIT_USER, password: process.env.AUDIT_SECRET,
  });
  const query = async (statement, params = []) => (await db.execute(statement, params))[0];
  let token;
  let passed = 0;

  async function ask(method, path, body, authorization = token) {
    const response = await fetch(new URL('/api' + path, origin), {
      method,
      headers: {
        ...(authorization ? { Authorization: 'Bearer ' + authorization } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10_000),
    });
    return { status: response.status, data: await response.json() };
  }

  function ok(result) {
    assert([200, 201].includes(result.status), `HTTP ${result.status}: ${result.data.message ?? ''}`);
    return result.data;
  }

  async function check(name, callback) {
    await callback();
    console.log('PASS', name);
    passed += 1;
  }

  const date = offset => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  const adminEmail = 'crud-admin@example.invalid';
  const managerEmail = 'crud-manager@example.invalid';
  const customerEmail = 'crud-guest@example.invalid';
  const adminPassword = randomBytes(20).toString('hex');
  const blockedBookingNote = 'test: rollback counter payment';

  try {
    const [{ selected_db }] = await query('SELECT DATABASE() AS selected_db');
    assert.equal(selected_db, database);
    const { insertId: adminId } = await query(
      'INSERT INTO staff (role_id, full_name, email, password_hash, is_blocked) VALUES (1, ?, ?, ?, 0)',
      ['CRUD test administrator', adminEmail, await bcrypt.hash(adminPassword, 10)],
    );
    token = ok(await ask('POST', '/auth/admin/login', { email: adminEmail, password: adminPassword })).access_token;
    assert(token);
    const [room] = await query(
      "SELECT room_id, room_type_id, apartment_id FROM rooms WHERE status='available' AND is_hidden=0 AND housekeeping='clean' ORDER BY room_id LIMIT 1",
    );
    const [branch] = await query('SELECT id FROM apartments WHERE id <> ? LIMIT 1', [room.apartment_id]);
    const [service] = await query('SELECT id, price FROM services ORDER BY id LIMIT 1');
    assert(room && branch && service, 'Test schema requires public reference data.');

    let customerId;
    await check('Customer create, filtered list, detail and bad ID', async () => {
      customerId = ok(await ask('POST', '/admin/customers', { full_name: 'CRUD test guest', email: customerEmail })).id;
      assert.equal(ok(await ask('GET', '/admin/customers/' + customerId)).email, customerEmail);
      const list = ok(await ask('GET', '/admin/customers?status=active&search=' + encodeURIComponent(customerEmail)));
      assert(list.items.some(customer => customer.id === customerId));
      assert.equal((await ask('GET', '/admin/customers/2147483647')).status, 404);
    });
    await check('Customer updates preserve DOB, hide/unhide, block/unblock', async () => {
      const base = '/admin/customers/' + customerId;
      ok(await ask('PUT', base, { date_of_birth: '1995-01-12' }));
      ok(await ask('PUT', base, { full_name: 'CRUD updated guest' }));
      ok(await ask('POST', base + '/toggle-hide', { is_hidden: true }));
      ok(await ask('PUT', base + '/block', { block: true, reason: 'CRUD test block' }));
      const row = ok(await ask('GET', base));
      assert.equal(row.full_name, 'CRUD updated guest');
      assert.equal(row.date_of_birth, '1995-01-12');
      assert.equal(row.is_hidden, true);
      assert.equal(row.is_blocked, true);
      assert.equal(row.block_reason, 'CRUD test block');
      ok(await ask('PUT', base + '/block', { block: false }));
      ok(await ask('POST', base + '/toggle-hide', { is_hidden: false }));
      const [saved] = await query('SELECT is_hidden, is_blocked, block_reason FROM customer WHERE customer_id=?', [customerId]);
      assert.deepEqual(saved, { is_hidden: 0, is_blocked: 0, block_reason: null });
    });

    let managerId;
    let managerPassword;
    let managerToken;
    const managerPayload = { full_name: 'CRUD test manager', email: managerEmail, role: 'manager', apartment_id: branch.id };
    await check('Staff create, list, edit and password reset', async () => {
      const created = ok(await ask('POST', '/admin/staff', managerPayload));
      managerId = created.staff_id;
      assert(ok(await ask('GET', '/admin/staff')).some(staff => staff.staff_id === managerId && staff.role_id === 2));
      ok(await ask('PUT', '/admin/staff/' + managerId + '/profile', { ...managerPayload, full_name: 'CRUD manager updated' }));
      managerPassword = ok(await ask('POST', '/admin/staff/' + managerId + '/reset-password', {})).temporary_password;
      const [saved] = await query('SELECT full_name,password_hash FROM staff WHERE staff_id=?', [managerId]);
      assert.equal(saved.full_name, 'CRUD manager updated');
      assert(await bcrypt.compare(managerPassword, saved.password_hash));
      assert(!(await bcrypt.compare(created.temporary_password, saved.password_hash)));
      managerToken = ok(await ask('POST', '/auth/admin/login', { email: managerEmail, password: managerPassword })).access_token;
      assert.equal((await ask('GET', '/admin/staff', undefined, managerToken)).status, 403);
    });
    await check('Staff lock rejects last-admin loss and revokes access for blocked staff', async () => {
      assert.equal((await ask('PUT', '/admin/staff/' + adminId, { is_blocked: true })).status, 400);
      assert.equal((await ask('PUT', '/admin/staff/' + adminId + '/profile', { ...managerPayload, email: adminEmail })).status, 400);
      ok(await ask('PUT', '/admin/staff/' + managerId, { is_blocked: true }));
      assert.equal((await ask('POST', '/auth/admin/login', { email: managerEmail, password: managerPassword })).status, 401);
      assert.equal((await ask('GET', '/admin/bookings', undefined, managerToken)).status, 401);
      ok(await ask('PUT', '/admin/staff/' + managerId, { is_blocked: false }));
      managerToken = ok(await ask('POST', '/auth/admin/login', { email: managerEmail, password: managerPassword })).access_token;
    });

    async function hold(offset, overrides = {}) {
      return ok(await ask('POST', '/admin/bookings/manual-hold', {
        apartment_id: room.apartment_id, room_type_id: room.room_type_id, booking_type: 'overnight',
        check_in: date(offset), check_out: date(offset + 1), adults: 1, children: 0,
        guest_name: 'CRUD test guest', guest_email: customerEmail, ...overrides,
      }));
    }
    const pay = (booking, override = {}, authorization = token) => ask(
      'POST', '/admin/bookings/' + booking.booking_id + '/record-payment',
      { amount: booking.total_price, payment_method: 'counter_cash', room_ids: [room.room_id], ...override }, authorization,
    );
    const ledger = id => query('SELECT id, amount, transaction_code FROM \`transaction\` WHERE booking_id=?', [id]);
    async function state(id) {
      const [row] = await query('SELECT booking_status, hold_expires_at FROM bookings WHERE id=?', [id]);
      const slots = await query('SELECT room_id FROM booking_rooms WHERE bookings_id=? ORDER BY id', [id]);
      return { ...row, rooms: slots.map(slot => slot.room_id) };
    }

    await check('Booking create, list with rows, detail, customer history, edit services and cancel', async () => {
      const booking = await hold(7);
      const id = booking.booking_id;
      const [saved] = await query('SELECT customer_id FROM bookings WHERE id=?', [id]);
      assert.equal(saved.customer_id, customerId);
      const { items } = ok(await ask('GET', '/admin/bookings?tab=pending_payment'));
      assert(items.some(item => item.id === id));
      const detail = ok(await ask('GET', '/admin/bookings/' + id));
      assert.equal(detail.id, id);
      assert(ok(await ask('GET', '/admin/customers/' + customerId + '/history')).bookings.some(item => item.id === id));
      const candidates = ok(await ask('GET', '/admin/bookings/' + id + '/room-candidates'));
      assert(candidates.rooms.some(candidate => candidate.room_id === room.room_id && candidate.is_available));
      ok(await ask('PUT', '/admin/bookings/' + id, { note: 'CRUD booking note', lock_email: customerEmail }));
      ok(await ask('PUT', '/admin/bookings/' + id + '/edit-details', {
        reason: 'CRUD add service', new_check_out: date(9) + ' 12:00:00',
        rooms: [{ booking_room_id: detail.booking_rooms[0].id, room_type_id: room.room_type_id, room_id: null }],
        added_services: [{ service_id: service.id, quantity: 2 }], fee_option: 'pay_at_checkout',
      }));
      const updated = ok(await ask('GET', '/admin/bookings/' + id));
      assert(updated.services.some(item => item.service_id === service.id && Number(item.quantity) === 2));
      assert.equal(updated.note, 'CRUD booking note');
      ok(await ask('POST', '/admin/bookings/' + id + '/cancel-unpaid', { reason: 'CRUD test cancel' }));
      const cancelled = await state(id);
      assert.equal(cancelled.booking_status, 'cancelled');
      assert.equal(cancelled.hold_expires_at, null);
    });

    await check('Same-day booking creates and edits at 07:00–17:00; extended booking uses 14:00–12:00', async () => {
      for (const [bookingType, offset, departure, start, end] of [
        ['daily', 12, 12, '07:00:00', '17:00:00'],
        ['extended', 14, 15, '14:00:00', '12:00:00'],
      ]) {
        const booking = await hold(offset, { booking_type: bookingType, check_out: date(departure) });
        const [saved] = await query('SELECT booking_type, TIME(booked_start_time) AS check_in, TIME(booked_end_time) AS check_out FROM bookings WHERE id=?', [booking.booking_id]);
        assert.deepEqual(saved, { booking_type: bookingType, check_in: start, check_out: end });
        if (bookingType === 'daily') {
          ok(await ask('PUT', '/admin/bookings/' + booking.booking_id + '/edit-details', {
            reason: 'CRUD move daily booking', new_check_in: date(13), new_check_out: date(13),
            is_free: true,
          }));
          const [edited] = await query('SELECT DATE_FORMAT(booked_start_time, ?) AS check_in, DATE_FORMAT(booked_end_time, ?) AS check_out FROM bookings WHERE id=?',
            ['%Y-%m-%d %H:%i:%s', '%Y-%m-%d %H:%i:%s', booking.booking_id]);
          assert.deepEqual(edited, { check_in: date(13) + ' 07:00:00', check_out: date(13) + ' 17:00:00' });
        }
      }
    });

    await check('Counter failure after room assignment rolls back all writes; retry and replay use one receipt', async () => {
      const booking = await hold(20, { note: blockedBookingNote });
      const id = booking.booking_id;
      const before = await state(id);
      assert.equal((await pay(booking)).status, 500, 'The scratch DB trigger must inject a failure.');
      assert.deepEqual(await state(id), before);
      assert.deepEqual(await ledger(id), []);
      await query('UPDATE bookings SET note = NULL WHERE id=?', [id]);
      const first = ok(await pay(booking));
      const replay = ok(await pay(booking));
      assert.equal(first.replayed, false);
      assert.equal(replay.replayed, true);
      assert.equal(first.transaction_id, replay.transaction_id);
      assert.deepEqual((await state(id)).rooms, [room.room_id]);
      assert.equal((await state(id)).booking_status, 'confirmed');
      assert.equal((await state(id)).hold_expires_at, null);
      assert.equal((await ledger(id)).length, 1);
      assert.equal((await pay(booking, { amount: booking.total_price + 1 })).status, 409);
      assert.equal((await ledger(id)).length, 1);
    });

    await check('Two simultaneous payment requests for one booking record a single receipt', async () => {
      const booking = await hold(25);
      const [a, b] = await Promise.all([pay(booking, { room_ids: [] }), pay(booking, { room_ids: [] })]);
      const results = [ok(a), ok(b)];
      assert.equal(results[0].transaction_id, results[1].transaction_id);
      assert.deepEqual(results.map(item => item.replayed).sort(), [false, true]);
      assert.equal((await ledger(booking.booking_id)).length, 1);
      const assigned = await state(booking.booking_id);
      assert(assigned.rooms[0] > 0);
      assert.equal(assigned.booking_status, 'confirmed');
    });

    await check('Two bookings competing for the same room cannot both be paid and assigned', async () => {
      const [a, b] = [await hold(30), await hold(30)];
      const results = await Promise.all([pay(a), pay(b)]);
      assert.deepEqual(results.map(result => result.status).sort(), [201, 409]);
      const loser = results[0].status === 409 ? a : b;
      const winner = loser === a ? b : a;
      assert.equal((await ledger(winner.booking_id)).length, 1);
      assert.deepEqual(await ledger(loser.booking_id), []);
      assert.deepEqual((await state(loser.booking_id)).rooms, [null]);
      assert.equal((await state(loser.booking_id)).booking_status, 'pending_payment');
    });

    await check('Legacy partial payment resumes without duplicating receipt; wrong branch cannot pay', async () => {
      const booking = await hold(36);
      const id = booking.booking_id;
      assert.equal((await pay(booking, {}, managerToken)).status, 403);
      const previous = await query(
        "INSERT INTO \`transaction\` (booking_id,type,amount,payment_method) VALUES (?,'payment',?,'counter_cash')",
        [id, booking.total_price],
      );
      assert.equal((await pay(booking, { amount: booking.total_price + 1 })).status, 409);
      const resumed = ok(await pay(booking));
      assert.equal(resumed.transaction_id, previous.insertId);
      assert.equal((await ledger(id)).length, 1);
      assert.equal((await state(id)).booking_status, 'confirmed');
    });

    await check('Maintenance reassigns the actual booking room row', async () => {
      const booking = await hold(43);
      ok(await pay(booking));
      const [slot] = await query('SELECT id FROM booking_rooms WHERE bookings_id=?', [booking.booking_id]);
      assert.notEqual(slot.id, room.room_id, 'Fixture must distinguish the slot from the room ID.');
      ok(await ask('PUT', '/admin/rooms/' + room.room_id + '/maintenance', { enabled: true, reason: 'CRUD test maintenance' }));
      const [reassigned] = await query('SELECT room_id FROM booking_rooms WHERE id=?', [slot.id]);
      assert(reassigned.room_id > 0 && reassigned.room_id !== room.room_id);
      ok(await ask('PUT', '/admin/rooms/' + room.room_id + '/maintenance', { enabled: false }));
    });
    console.log(`${passed} MySQL integration cases passed.`);
  } finally {
    await db.end();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
