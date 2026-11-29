// Adds one hidden "spare" room per active room type, for emergency maintenance swaps.
// Idempotent: existing SPARE rooms are left untouched. No schema changes.
require('dotenv').config();

const mysql = require('mysql2/promise');

(async () => {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USERNAME || 'duanmoi',
    password: process.env.DB_PASSWORD || 'duanmoi_local',
    database: process.env.DB_DATABASE || 'duanmoi',
  });

  const [types] = await connection.query(
    'SELECT id, apartment_id, name FROM room_types WHERE is_active = 1 ORDER BY id',
  );

  let added = 0;
  for (const type of types) {
    const [existing] = await connection.query(
      "SELECT id FROM rooms WHERE room_type_id = ? AND note LIKE 'SPARE%' AND deleted_at IS NULL LIMIT 1",
      [type.id],
    );
    if (existing.length) continue;

    const roomNumber = `SP-${type.apartment_id}-${type.id}`;
    const [duplicate] = await connection.query(
      'SELECT id FROM rooms WHERE apartment_id = ? AND room_number = ? LIMIT 1',
      [type.apartment_id, roomNumber],
    );
    if (duplicate.length) continue;

    await connection.query(
      `INSERT INTO rooms
        (apartment_id, room_type_id, room_number, floor, status, housekeeping, is_hidden, note, created_at, updated_at)
       VALUES (?, ?, ?, 1, 'available', 'clean', 1, ?, NOW(), NOW())`,
      [type.apartment_id, type.id, roomNumber, `SPARE - phòng dự phòng cho ${type.name}`],
    );
    added++;
  }

  const [spares] = await connection.query(
    "SELECT r.id, r.room_number, r.apartment_id, r.room_type_id, r.is_hidden FROM rooms r WHERE r.note LIKE 'SPARE%' AND r.deleted_at IS NULL ORDER BY r.room_type_id",
  );
  console.log(`spare rooms added: ${added}`);
  console.table(spares);
  await connection.end();
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
