require('dotenv').config();
const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');

async function seed() {
  const db = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USERNAME || 'duanmoi',
    password: process.env.DB_PASSWORD || 'duanmoi_local',
    database: process.env.DB_DATABASE || 'duanmoi',
  });

  console.log('Connected to MySQL duanmoi database.');

  // 1. Roles
  const [existingRoles] = await db.query('SELECT role_id FROM roles');
  if (existingRoles.length === 0) {
    await db.query("INSERT INTO roles (role_id, role_name) VALUES (1, 'admin'), (2, 'manager')");
    console.log('Seeded roles.');
  }

  // 2. Staff
  const passwordHash = await bcrypt.hash('Local-Demo-Booking-2026', 10);
  const staffMembers = [
    { id: 1, role_id: 1, apartment_id: null, full_name: 'Nguyễn Quản Trị Viên', email: 'admin@example.test', phone: '0900000001' },
    { id: 2, role_id: 2, apartment_id: 1, full_name: 'Trần Quản Lý Hải Đăng', email: 'manager.badinh@homestay.vn', phone: '0900000002' },
    { id: 3, role_id: 2, apartment_id: 2, full_name: 'Lê Quản Lý Thiền Môn', email: 'manager.caugiay@homestay.vn', phone: '0900000003' },
    { id: 4, role_id: 2, apartment_id: 3, full_name: 'Phạm Quản Lý Triền Núi', email: 'manager.hoankiem@homestay.vn', phone: '0900000004' },
  ];

  for (const s of staffMembers) {
    const [exist] = await db.query('SELECT staff_id FROM staff WHERE email = ?', [s.email]);
    if (exist.length === 0) {
      await db.query(
        'INSERT INTO staff (staff_id, role_id, apartment_id, full_name, email, phone, password_hash) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [s.id, s.role_id, s.apartment_id, s.full_name, s.email, s.phone, passwordHash]
      );
      console.log(`Seeded staff: ${s.email}`);
    }
  }

  // 3. User
  const [existingUser] = await db.query("SELECT id FROM users WHERE email = 'admin@duanmoi.local'");
  if (existingUser.length === 0) {
    await db.query(
      "INSERT INTO users (full_name, email, role_id, password_hash, status) VALUES ('Admin dự án mới', 'admin@duanmoi.local', 1, ?, 'active')",
      [passwordHash]
    );
    console.log('Seeded admin@duanmoi.local user.');
  }

  // 4. Payment method
  const [existingPaymentMethod] = await db.query("SELECT id FROM payment_methods WHERE provider_code = 'payos'");
  if (existingPaymentMethod.length === 0) {
    await db.query("INSERT INTO payment_methods (id, method_name, provider_code, is_active) VALUES (1, 'PayOS', 'payos', 1)");
    console.log('Seeded PayOS payment method.');
  }

  // 5. Rooms & Locks
  const [existingRooms] = await db.query('SELECT COUNT(*) as count FROM rooms');
  if (Number(existingRooms[0].count) === 0) {
    console.log('Seeding 36 rooms and locks...');
    // 12 room types: 1-4 (apt 1), 5-8 (apt 2), 9-12 (apt 3)
    let roomId = 1;
    for (let rtId = 1; rtId <= 12; rtId++) {
      const aptId = rtId <= 4 ? 1 : rtId <= 8 ? 2 : 3;
      const aptPrefix = aptId === 1 ? 'B' : aptId === 2 ? 'C' : 'H';
      const floor = Math.floor((rtId - 1) % 4) + 1;

      for (let r = 1; r <= 3; r++) {
        const roomNum = `${aptPrefix}${floor}0${r}`;
        const isMaint = (rtId === 2 && r === 3) || (rtId === 7 && r === 2);
        const status = isMaint ? 'maintenance' : 'available';

        await db.query(
          'INSERT INTO rooms (room_id, apartment_id, room_type_id, room_number, floor, housekeeping, status, is_hidden) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [roomId, aptId, rtId, roomNum, floor, 'clean', status, 0]
        );

        await db.query(
          'INSERT INTO `locks` (id, room_id, cloud_lock_id, lock_name, lock_type, lock_status, battery_level, master_pin) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [roomId, roomId, `LOCK-CLOUD-${roomId.toString().padStart(4, '0')}`, `Khóa điện tử phòng ${roomNum}`, 'ttlock', 'online', 90 + (roomId % 10), '123456']
        );

        roomId++;
      }
    }
    console.log('Seeded 36 rooms and 36 locks.');
  }

  await db.end();
  console.log('Database verification and seed completed successfully.');
}

seed().catch(err => {
  console.error('Seed error:', err);
  process.exit(1);
});
