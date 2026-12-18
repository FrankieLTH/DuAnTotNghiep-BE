// One-off, guarded migration for the original six branches. Dry run unless --apply.
const mysql = require('mysql2/promise');
const assert = require('node:assert/strict');
require('dotenv').config({ quiet: true });
const env = process.env;
const apply = process.argv.includes('--apply');
async function run() {
  assert.equal(env.DB_DATABASE, 'duanmoi');
  const db = await mysql.createConnection({
    host: env.DB_HOST,
    port: Number(env.DB_PORT || 3306),
    user: env.DB_USERNAME,
    password: env.DB_PASSWORD,
    database: env.DB_DATABASE,
  });
  const q = async (sql, args = []) => (await db.query(sql, args))[0];
  const identities = () =>
    q(
      'SELECT id,customer_id,booking_code,booking_status,total_price,room_id,apartment_id,booked_start_time,booked_end_time FROM bookings ORDER BY id FOR UPDATE',
    );
  const slots = () => q('SELECT id,bookings_id,room_id,unit_price FROM booking_rooms ORDER BY id FOR UPDATE');
  try {
    await db.beginTransaction();
    const branches = await q(
      'SELECT id,branch_code,room_prefix,rooms_per_floor,price_zone FROM apartments ORDER BY id FOR UPDATE',
    );
    assert.deepEqual(
      branches.map((a) => [a.id, a.branch_code]),
      [
        [1, 'CN1'],
        [2, 'CN2'],
        [3, 'CN3'],
        [4, 'CN4'],
        [5, 'CN5'],
        [7, '6'],
      ],
    );
    const before = await identities(),
      links = await slots();
    const rooms = await q(
      'SELECT r.room_id,r.room_number,r.apartment_id,r.floor,r.floor_position,r.deleted_at,t.grade_id,r.is_customized FROM rooms r LEFT JOIN room_types t ON t.id=r.room_type_id ORDER BY r.room_id FOR UPDATE',
    );
    const features = await q('SELECT room_id,feature_id FROM room_feature_map ORDER BY room_id,feature_id');
    const unique = new Set();
    const names = [];
    let changed = 0,
      templates = 0,
      locks = 0;
    for (const [i, a] of branches.entries()) {
      const prefix = 'ABCDEF'[i];
      assert(['', prefix, i === 5 ? 'A' : ''].includes(a.room_prefix));
      const units = rooms.filter((r) => r.apartment_id === a.id);
      const floors = await q(
        'SELECT floor,template_id FROM branch_floors WHERE apartment_id=? ORDER BY floor FOR UPDATE',
        [a.id],
      );
      const [standard] = await q(
        'SELECT room_count FROM floor_templates WHERE apartment_id=? AND is_default=1',
        [a.id],
      );
      const counts = floors
        .map((f) => units.filter((r) => r.floor === f.floor && !r.deleted_at).length)
        .filter(Boolean);
      const size =
        a.rooms_per_floor ??
        standard?.room_count ??
        counts.sort((x, y) => counts.filter((n) => n === y).length - counts.filter((n) => n === x).length)[0];
      assert(size > 0 && size <= 500);
      if (a.room_prefix !== prefix || a.rooms_per_floor !== size) {
        await q('UPDATE apartments SET room_prefix=?,rooms_per_floor=? WHERE id=?', [prefix, size, a.id]);
        await q(
          "INSERT INTO audit_logs(actor,action,entity_type,entity_id,old_value,new_value) VALUES('migration-033','SYNC_BRANCH_DEFAULTS','APARTMENT',?,?,?)",
          [a.id, JSON.stringify(a), JSON.stringify({ ...a, room_prefix: prefix, rooms_per_floor: size })],
        );
      }
      for (const r of units) {
        const suffix = String(r.floor) + String(r.floor_position).padStart(2, '0');
        const target = prefix + suffix;
        assert([target, 'BCHSDA'[i] + suffix].includes(r.room_number), 'Unknown custom room number');
        assert(!unique.has(target));
        unique.add(target);
        names.push([r.room_id, target]);
        if (target === r.room_number) continue;
        locks += (
          await q('UPDATE locks SET lock_name=? WHERE room_id=? AND lock_name=?', [
            'Khóa điện tử phòng ' + target,
            r.room_id,
            'Khóa điện tử phòng ' + r.room_number,
          ])
        ).affectedRows;
        await q('UPDATE rooms SET room_number=? WHERE room_id=?', [target, r.room_id]);
        await q(
          "INSERT INTO audit_logs(actor,action,entity_type,entity_id,old_value,new_value) VALUES('migration-033','SYNC_ROOM_PREFIX','ROOMS',?,?,?)",
          [
            r.room_id,
            JSON.stringify({ room_number: r.room_number }),
            JSON.stringify({ room_number: target }),
          ],
        );
        changed++;
      }
      for (const f of floors) {
        if (f.template_id) continue;
        const lines = units
          .filter((r) => r.floor === f.floor && !r.deleted_at)
          .sort((x, y) => x.floor_position - y.floor_position);
        if (!lines.length) continue;
        assert(lines.every((r, k) => r.grade_id && r.floor_position === k + 1));
        const result = await q(
          'INSERT INTO floor_templates(apartment_id,name,room_count,is_default) VALUES(?,?,?,0)',
          [a.id, 'Cấu hình tầng ' + f.floor, lines.length],
        );
        const items = lines.map((r) => [
          result.insertId,
          r.floor_position,
          r.grade_id,
          JSON.stringify(features.filter((x) => x.room_id === r.room_id).map((x) => x.feature_id)),
        ]);
        await q(
          'INSERT INTO floor_template_items(template_id,floor_position,grade_id,feature_ids) VALUES ?',
          [items],
        );
        await q(
          'UPDATE branch_floors SET template_id=?,template_revision=1 WHERE apartment_id=? AND floor=?',
          [result.insertId, a.id, f.floor],
        );
        templates++;
      }
      console.log(a.branch_code, prefix, size, units.length);
    }
    const actual = await q('SELECT room_id,room_number FROM rooms ORDER BY room_id');
    assert.deepEqual(
      actual.map((r) => [r.room_id, r.room_number]),
      names.sort((a, b) => a[0] - b[0]),
    );
    assert.deepEqual(await identities(), before);
    assert.deepEqual(await slots(), links);
    assert.deepEqual(
      await q('SELECT room_id,feature_id FROM room_feature_map ORDER BY room_id,feature_id'),
      features,
    );
    if (apply) await db.commit();
    else await db.rollback();
    console.log({ apply, changed, templates, locks, bookings: before.length, slots: links.length });
  } catch (e) {
    await db.rollback();
    throw e;
  } finally {
    await db.end();
  }
}
run().catch((e) => {
  console.error(e.code || e.message);
  process.exitCode = 1;
});
