require('dotenv').config();
const mysql = require('mysql2/promise');

async function runSeed() {
  const db = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USERNAME || 'duanmoi',
    password: process.env.DB_PASSWORD || 'duanmoi_local',
    database: process.env.DB_DATABASE || 'duanmoi',
  });

  console.log('Connected to MySQL duanmoi database.');

  // 1. Clean existing booking and transaction data
  console.log('Cleaning old booking and transactional data...');
  await db.query('DELETE FROM lock_pin');
  await db.query('DELETE FROM refunds');
  await db.query('DELETE FROM transaction');
  await db.query('DELETE FROM payments');
  await db.query('DELETE FROM booking_guests');
  await db.query('DELETE FROM booking_rooms');
  await db.query('DELETE FROM bookings');
  await db.query('DELETE FROM customer');

  // 2. Insert 10 Customers
  console.log('Seeding 10 customers...');
  const customers = [
    { id: 1, name: 'Nguyễn Văn An', email: 'demo-contact-07@example.test', phone: '0901234567', dob: '1992-05-15', doc_num: '001092001122' },
    { id: 2, name: 'Trần Thị Bình', email: 'demo-contact-08@example.test', phone: '0912345678', dob: '1990-03-12', doc_num: '001090005566' },
    { id: 3, name: 'Lê Hoàng Long', email: 'demo-contact-09@example.test', phone: '0923456789', dob: '1988-11-04', doc_num: '001088007788' },
    { id: 4, name: 'Phạm Minh Đức', email: 'demo-contact-10@example.test', phone: '0934567890', dob: '1987-07-22', doc_num: '001087009900' },
    { id: 5, name: 'Hoàng Thu Trang', email: 'demo-contact-11@example.test', phone: '0945678901', dob: '1993-09-09', doc_num: '001093002233' },
    { id: 6, name: 'Vũ Hải Yến', email: 'demo-contact-12@example.test', phone: '0956789012', dob: '1996-02-14', doc_num: '001096004455' },
    { id: 7, name: 'Đặng Quang Huy', email: 'demo-contact-13@example.test', phone: '0967890123', dob: '1991-01-20', doc_num: '001091007788' },
    { id: 8, name: 'Bùi Thị Mai', email: 'demo-contact-14@example.test', phone: '0978901234', dob: '1994-12-01', doc_num: '001094008899' },
    { id: 9, name: 'Đỗ Quốc Toàn', email: 'demo-contact-15@example.test', phone: '0989012345', dob: '1989-04-10', doc_num: '001089001144' },
    { id: 10, name: 'Ngô Bảo Châu', email: 'demo-contact-16@example.test', phone: '0990123456', dob: '1982-10-10', doc_num: '001082003366' },
  ];

  for (const c of customers) {
    await db.query(
      `INSERT INTO customer (customer_id, full_name, email, phone, date_of_birth, id_type, id_number, is_blocked, is_hidden, created_at)
       VALUES (?, ?, ?, ?, ?, 'cccd', ?, 0, 0, NOW())`,
      [c.id, c.name, c.email, c.phone, c.dob, c.doc_num]
    );
  }
  console.log(`Seeded ${customers.length} customers.`);

  // 3. Helper for date format
  const pad = (n) => String(n).padStart(2, '0');
  const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  const now = new Date(); // local 2026-11-30

  // Definitions of bookings
  // We'll generate:
  // - 3 checkouts today (status: checked_in / confirmed, booked_end_time: today)
  // - 5 currently occupied (status: checked_in, booked_start_time < today, booked_end_time > today)
  // - 13 past checked_out bookings in last 7 days (Nov 24-29)
  // - 8 past checked_out bookings earlier in Nov (Nov 2-23)
  // - 5 past checked_out bookings in Q3/Q4 (Jul, Aug, Sep, Oct)
  // - 3 upcoming confirmed bookings (Dec 1-7)
  // - 2 pending_payment bookings
  // - 2 cancelled bookings (1 with pending refund, 1 with processed refund)
  // Total ~ 41 bookings!

  const bookingsData = [
    // --- 1. Checkouts Today (Nov 30) - Checkout later today (16:00 - 20:00) so Cron does not prematurely check them out ---
    {
      code: 'BK-TODAY-01',
      apt_id: 1,
      cust_id: 1,
      room_id: 1, // B101
      room_type_id: 1,
      booking_type: 'overnight',
      status: 'checked_in',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 16, 0, 0),
      check_in_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2, 14, 15, 0),
      price: 1400000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2, 14, 0, 0),
      guest_name: 'Nguyễn Văn An',
      guest_phone: '0901234567',
      pin: '101928',
    },
    {
      code: 'BK-TODAY-02',
      apt_id: 2,
      cust_id: 2,
      room_id: 13, // C101
      room_type_id: 5,
      booking_type: 'overnight',
      status: 'checked_in',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 18, 0, 0),
      check_in_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 14, 5, 0),
      price: 600000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 14, 0, 0),
      guest_name: 'Trần Thị Bình',
      guest_phone: '0912345678',
      pin: '293847',
    },
    {
      code: 'BK-TODAY-03',
      apt_id: 3,
      cust_id: 3,
      room_id: 25, // H101
      room_type_id: 9,
      booking_type: 'overnight',
      status: 'confirmed',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 20, 0, 0),
      price: 600000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 13, 50, 0),
      guest_name: 'Lê Hoàng Long',
      guest_phone: '0923456789',
      pin: '394857',
    },

    // --- 2. Currently Occupied (Spanning today into future) ---
    {
      code: 'BK-STAY-04',
      apt_id: 1,
      cust_id: 4,
      room_id: 4, // B201
      room_type_id: 2,
      booking_type: 'overnight',
      status: 'checked_in',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2, 12, 0, 0),
      check_in_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 14, 20, 0),
      price: 2850000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 14, 0, 0),
      guest_name: 'Phạm Minh Đức',
      guest_phone: '0934567890',
      pin: '483920',
    },
    {
      code: 'BK-STAY-05',
      apt_id: 1,
      cust_id: 5,
      room_id: 7, // B301
      room_type_id: 3,
      booking_type: 'overnight',
      status: 'checked_in',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 10, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 3, 12, 0, 0),
      check_in_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 10, 15, 0),
      price: 4350000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 45, 0),
      guest_name: 'Hoàng Thu Trang',
      guest_phone: '0945678901',
      pin: '594837',
    },
    {
      code: 'BK-STAY-06',
      apt_id: 2,
      cust_id: 6,
      room_id: 16, // C201
      room_type_id: 6,
      booking_type: 'overnight',
      status: 'checked_in',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12, 0, 0),
      check_in_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2, 14, 10, 0),
      price: 2850000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2, 13, 50, 0),
      guest_name: 'Vũ Hải Yến',
      guest_phone: '0956789012',
      pin: '603928',
    },
    {
      code: 'BK-STAY-07',
      apt_id: 3,
      cust_id: 7,
      room_id: 28, // H201
      room_type_id: 10,
      booking_type: 'overnight',
      status: 'checked_in',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12, 0, 0),
      check_in_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 14, 25, 0),
      price: 1900000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 13, 40, 0),
      guest_name: 'Đặng Quang Huy',
      guest_phone: '0967890123',
      pin: '718293',
    },
    {
      code: 'BK-STAY-08',
      apt_id: 3,
      cust_id: 8,
      room_id: 31, // H301
      room_type_id: 11,
      booking_type: 'overnight',
      status: 'checked_in',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 11, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2, 12, 0, 0),
      check_in_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 11, 10, 0),
      price: 2900000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 10, 30, 0),
      guest_name: 'Bùi Thị Mai',
      guest_phone: '0978901234',
      pin: '829102',
    },

    // --- 3. Past Checked-Out Bookings in Last 7 Days (Nov 24 - Nov 29) ---
    {
      code: 'BK-PAST-09',
      apt_id: 1,
      cust_id: 9,
      room_id: 2,
      room_type_id: 1,
      booking_type: 'overnight',
      status: 'checked_out',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 4, 12, 0, 0),
      check_in_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 14, 10, 0),
      check_out_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 4, 11, 45, 0),
      price: 1400000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 13, 30, 0),
      guest_name: 'Đỗ Quốc Toàn',
      guest_phone: '0989012345',
    },
    {
      code: 'BK-PAST-10',
      apt_id: 2,
      cust_id: 10,
      room_id: 14,
      room_type_id: 5,
      booking_type: 'overnight',
      status: 'checked_out',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 4, 12, 0, 0),
      check_in_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 14, 20, 0),
      check_out_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 4, 11, 30, 0),
      price: 1200000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 14, 0, 0),
      guest_name: 'Ngô Bảo Châu',
      guest_phone: '0990123456',
    },
    {
      code: 'BK-PAST-11',
      apt_id: 2,
      cust_id: 1,
      room_id: 17,
      room_type_id: 6,
      booking_type: 'overnight',
      status: 'checked_out',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 5, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3, 12, 0, 0),
      check_in_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 5, 14, 15, 0),
      check_out_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3, 11, 50, 0),
      price: 1900000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 5, 12, 0, 0),
      guest_name: 'Nguyễn Văn An',
      guest_phone: '0901234567',
    },
    {
      code: 'BK-PAST-12',
      apt_id: 3,
      cust_id: 2,
      room_id: 26,
      room_type_id: 9,
      booking_type: 'overnight',
      status: 'checked_out',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 5, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3, 12, 0, 0),
      check_in_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 5, 14, 5, 0),
      check_out_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3, 11, 20, 0),
      price: 1200000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 5, 13, 0, 0),
      guest_name: 'Trần Thị Bình',
      guest_phone: '0912345678',
    },
    {
      code: 'BK-PAST-13',
      apt_id: 1,
      cust_id: 3,
      room_id: 8,
      room_type_id: 3,
      booking_type: 'overnight',
      status: 'checked_out',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 4, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2, 12, 0, 0),
      check_in_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 4, 14, 30, 0),
      check_out_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2, 11, 40, 0),
      price: 2900000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 4, 10, 0, 0),
      guest_name: 'Lê Hoàng Long',
      guest_phone: '0923456789',
    },
    {
      code: 'BK-PAST-14',
      apt_id: 3,
      cust_id: 4,
      room_id: 34,
      room_type_id: 12,
      booking_type: 'overnight',
      status: 'checked_out',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 4, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3, 12, 0, 0),
      check_in_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 4, 14, 15, 0),
      check_out_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3, 11, 15, 0),
      price: 2500000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 4, 11, 15, 0),
      guest_name: 'Phạm Minh Đức',
      guest_phone: '0934567890',
    },
    {
      code: 'BK-PAST-15',
      apt_id: 1,
      cust_id: 5,
      room_id: 10,
      room_type_id: 4,
      booking_type: 'overnight',
      status: 'checked_out',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2, 12, 0, 0),
      check_in_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3, 14, 10, 0),
      check_out_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2, 11, 30, 0),
      price: 2500000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3, 9, 30, 0),
      guest_name: 'Hoàng Thu Trang',
      guest_phone: '0945678901',
    },
    {
      code: 'BK-PAST-16',
      apt_id: 2,
      cust_id: 6,
      room_id: 19,
      room_type_id: 7,
      booking_type: 'overnight',
      status: 'checked_out',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2, 12, 0, 0),
      check_in_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3, 14, 25, 0),
      check_out_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2, 11, 45, 0),
      price: 1450000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3, 10, 15, 0),
      guest_name: 'Vũ Hải Yến',
      guest_phone: '0956789012',
    },
    {
      code: 'BK-PAST-17',
      apt_id: 3,
      cust_id: 7,
      room_id: 27,
      room_type_id: 9,
      booking_type: 'overnight',
      status: 'checked_out',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2, 12, 0, 0),
      check_in_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3, 14, 10, 0),
      check_out_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2, 11, 50, 0),
      price: 600000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3, 11, 0, 0),
      guest_name: 'Đặng Quang Huy',
      guest_phone: '0967890123',
    },
    {
      code: 'BK-PAST-18',
      apt_id: 1,
      cust_id: 8,
      room_id: 5,
      room_type_id: 2,
      booking_type: 'overnight',
      status: 'checked_out',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12, 0, 0),
      check_in_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2, 14, 30, 0),
      check_out_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 11, 40, 0),
      price: 950000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2, 10, 0, 0),
      guest_name: 'Bùi Thị Mai',
      guest_phone: '0978901234',
    },
    {
      code: 'BK-PAST-19',
      apt_id: 2,
      cust_id: 9,
      room_id: 22,
      room_type_id: 8,
      booking_type: 'overnight',
      status: 'checked_out',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12, 0, 0),
      check_in_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2, 14, 15, 0),
      check_out_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 11, 25, 0),
      price: 2500000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2, 11, 30, 0),
      guest_name: 'Đỗ Quốc Toàn',
      guest_phone: '0989012345',
    },
    {
      code: 'BK-PAST-20',
      apt_id: 1,
      cust_id: 10,
      room_id: 11,
      room_type_id: 4,
      booking_type: 'overnight',
      status: 'checked_out',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 10, 0, 0),
      check_in_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 14, 10, 0),
      check_out_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 50, 0),
      price: 2500000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 8, 30, 0),
      guest_name: 'Ngô Bảo Châu',
      guest_phone: '0990123456',
    },
    {
      code: 'BK-PAST-21',
      apt_id: 3,
      cust_id: 1,
      room_id: 32,
      room_type_id: 11,
      booking_type: 'overnight',
      status: 'checked_out',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 10, 30, 0),
      check_in_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 14, 20, 0),
      check_out_actual: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 10, 15, 0),
      price: 1450000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 9, 0, 0),
      guest_name: 'Nguyễn Văn An',
      guest_phone: '0901234567',
    },

    // --- 4. Past Checked-Out Bookings Earlier in November (Nov 2 - Nov 23) ---
    {
      code: 'BK-NOV-22',
      apt_id: 1,
      cust_id: 2,
      room_id: 3,
      room_type_id: 1,
      booking_type: 'overnight',
      status: 'checked_out',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), 2, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), 4, 12, 0, 0),
      price: 1400000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), 2, 11, 0, 0),
      guest_name: 'Trần Thị Bình',
      guest_phone: '0912345678',
    },
    {
      code: 'BK-NOV-23',
      apt_id: 2,
      cust_id: 3,
      room_id: 18,
      room_type_id: 6,
      booking_type: 'overnight',
      status: 'checked_out',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), 5, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), 8, 12, 0, 0),
      price: 2850000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), 5, 10, 0, 0),
      guest_name: 'Lê Hoàng Long',
      guest_phone: '0923456789',
    },
    {
      code: 'BK-NOV-24',
      apt_id: 3,
      cust_id: 4,
      room_id: 29,
      room_type_id: 10,
      booking_type: 'overnight',
      status: 'checked_out',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), 8, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), 10, 12, 0, 0),
      price: 1900000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), 8, 13, 0, 0),
      guest_name: 'Phạm Minh Đức',
      guest_phone: '0934567890',
    },
    {
      code: 'BK-NOV-25',
      apt_id: 1,
      cust_id: 5,
      room_id: 12,
      room_type_id: 4,
      booking_type: 'overnight',
      status: 'checked_out',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), 12, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), 13, 12, 0, 0),
      price: 2500000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), 12, 9, 0, 0),
      guest_name: 'Hoàng Thu Trang',
      guest_phone: '0945678901',
    },
    {
      code: 'BK-NOV-26',
      apt_id: 2,
      cust_id: 6,
      room_id: 21,
      room_type_id: 7,
      booking_type: 'overnight',
      status: 'checked_out',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), 15, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), 16, 12, 0, 0),
      price: 1450000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), 15, 14, 0, 0),
      guest_name: 'Vũ Hải Yến',
      guest_phone: '0956789012',
    },
    {
      code: 'BK-NOV-27',
      apt_id: 3,
      cust_id: 7,
      room_id: 33,
      room_type_id: 11,
      booking_type: 'overnight',
      status: 'checked_out',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), 18, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), 20, 12, 0, 0),
      price: 2900000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), 18, 10, 0, 0),
      guest_name: 'Đặng Quang Huy',
      guest_phone: '0967890123',
    },
    {
      code: 'BK-NOV-28',
      apt_id: 1,
      cust_id: 8,
      room_id: 9,
      room_type_id: 3,
      booking_type: 'overnight',
      status: 'checked_out',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), 21, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), 22, 12, 0, 0),
      price: 1450000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), 21, 12, 0, 0),
      guest_name: 'Bùi Thị Mai',
      guest_phone: '0978901234',
    },
    {
      code: 'BK-NOV-29',
      apt_id: 2,
      cust_id: 9,
      room_id: 23,
      room_type_id: 8,
      booking_type: 'overnight',
      status: 'checked_out',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), 22, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), 23, 12, 0, 0),
      price: 2500000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), 22, 11, 0, 0),
      guest_name: 'Đỗ Quốc Toàn',
      guest_phone: '0989012345',
    },

    // --- 5. Past Checked-Out Bookings in Earlier Months of 2026 (for Quarter / Year) ---
    {
      code: 'BK-OCT-30',
      apt_id: 1,
      cust_id: 10,
      room_id: 10,
      room_type_id: 4,
      booking_type: 'overnight',
      status: 'checked_out',
      verif_status: 'passed',
      start: new Date(2026, 9, 10, 14, 0, 0), // Oct 10
      end: new Date(2026, 9, 12, 12, 0, 0),
      price: 5000000,
      payment_date: new Date(2026, 9, 10, 11, 0, 0),
      guest_name: 'Ngô Bảo Châu',
      guest_phone: '0990123456',
    },
    {
      code: 'BK-OCT-31',
      apt_id: 2,
      cust_id: 1,
      room_id: 24,
      room_type_id: 8,
      booking_type: 'overnight',
      status: 'checked_out',
      verif_status: 'passed',
      start: new Date(2026, 9, 25, 14, 0, 0), // Oct 25
      end: new Date(2026, 9, 27, 12, 0, 0),
      price: 5000000,
      payment_date: new Date(2026, 9, 25, 10, 0, 0),
      guest_name: 'Nguyễn Văn An',
      guest_phone: '0901234567',
    },
    {
      code: 'BK-SEP-32',
      apt_id: 3,
      cust_id: 2,
      room_id: 35,
      room_type_id: 12,
      booking_type: 'overnight',
      status: 'checked_out',
      verif_status: 'passed',
      start: new Date(2026, 8, 15, 14, 0, 0), // Sep 15
      end: new Date(2026, 8, 17, 12, 0, 0),
      price: 5000000,
      payment_date: new Date(2026, 8, 15, 9, 0, 0),
      guest_name: 'Trần Thị Bình',
      guest_phone: '0912345678',
    },
    {
      code: 'BK-AUG-33',
      apt_id: 1,
      cust_id: 3,
      room_id: 1,
      room_type_id: 1,
      booking_type: 'overnight',
      status: 'checked_out',
      verif_status: 'passed',
      start: new Date(2026, 7, 20, 14, 0, 0), // Aug 20
      end: new Date(2026, 7, 23, 12, 0, 0),
      price: 2100000,
      payment_date: new Date(2026, 7, 20, 14, 0, 0),
      guest_name: 'Lê Hoàng Long',
      guest_phone: '0923456789',
    },
    {
      code: 'BK-JUL-34',
      apt_id: 2,
      cust_id: 4,
      room_id: 15,
      room_type_id: 5,
      booking_type: 'overnight',
      status: 'checked_out',
      verif_status: 'passed',
      start: new Date(2026, 6, 14, 14, 0, 0), // Jul 14
      end: new Date(2026, 6, 17, 12, 0, 0),
      price: 1800000,
      payment_date: new Date(2026, 6, 14, 10, 0, 0),
      guest_name: 'Phạm Minh Đức',
      guest_phone: '0934567890',
    },

    // --- 6. Upcoming Confirmed Bookings (Dec 1 - Dec 7) ---
    {
      code: 'BK-UPCM-35',
      apt_id: 1,
      cust_id: 5,
      room_id: 3, // B103
      room_type_id: 1,
      booking_type: 'overnight',
      status: 'confirmed',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 3, 12, 0, 0),
      price: 1400000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 15, 0, 0),
      guest_name: 'Hoàng Thu Trang',
      guest_phone: '0945678901',
      pin: '192837',
    },
    {
      code: 'BK-UPCM-36',
      apt_id: 2,
      cust_id: 6,
      room_id: 15, // C103
      room_type_id: 5,
      booking_type: 'overnight',
      status: 'confirmed',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 4, 12, 0, 0),
      price: 1200000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 16, 0, 0),
      guest_name: 'Vũ Hải Yến',
      guest_phone: '0956789012',
      pin: '283746',
    },
    {
      code: 'BK-UPCM-37',
      apt_id: 3,
      cust_id: 7,
      room_id: 30, // H203
      room_type_id: 10,
      booking_type: 'overnight',
      status: 'confirmed',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 5, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7, 12, 0, 0),
      price: 1900000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 10, 0, 0),
      guest_name: 'Đặng Quang Huy',
      guest_phone: '0967890123',
      pin: '374658',
    },

    // --- 7. Pending Payment Bookings ---
    {
      code: 'BK-PEND-38',
      apt_id: 1,
      cust_id: 8,
      room_id: null,
      room_type_id: 2,
      booking_type: 'overnight',
      status: 'pending_payment',
      verif_status: 'pending',
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 3, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 4, 12, 0, 0),
      price: 950000,
      hold_expires_at: new Date(now.getTime() + 60 * 60000), // 60 min left
      guest_name: 'Bùi Thị Mai',
      guest_phone: '0978901234',
    },
    {
      code: 'BK-PEND-39',
      apt_id: 2,
      cust_id: 9,
      room_id: null,
      room_type_id: 5,
      booking_type: 'overnight',
      status: 'pending_payment',
      verif_status: 'pending',
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 4, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 5, 12, 0, 0),
      price: 600000,
      hold_expires_at: new Date(now.getTime() + 30 * 60000), // 30 min left
      guest_name: 'Đỗ Quốc Toàn',
      guest_phone: '0989012345',
    },

    // --- 8. Cancelled Bookings (1 with pending refund, 1 with completed refund) ---
    {
      code: 'BK-CANC-40',
      apt_id: 1,
      cust_id: 10,
      room_id: null,
      room_type_id: 3,
      booking_type: 'overnight',
      status: 'cancelled',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 5, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 6, 12, 0, 0),
      price: 1450000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 10, 0, 0),
      has_pending_refund: true,
      refund_amount: 1450000,
      guest_name: 'Ngô Bảo Châu',
      guest_phone: '0990123456',
    },
    {
      code: 'BK-CANC-41',
      apt_id: 3,
      cust_id: 1,
      room_id: null,
      room_type_id: 12,
      booking_type: 'overnight',
      status: 'cancelled',
      verif_status: 'passed',
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 8, 14, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 9, 12, 0, 0),
      price: 2500000,
      payment_date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3, 10, 0, 0),
      has_completed_refund: true,
      refund_amount: 2500000,
      refund_date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2, 15, 0, 0),
      guest_name: 'Nguyễn Văn An',
      guest_phone: '0901234567',
    },
  ];

  console.log(`Inserting ${bookingsData.length} bookings with rooms, guests, transactions, and lock pins...`);

  let bookingIdCounter = 1;
  let txIdCounter = 1;
  let paymentIdCounter = 1;
  let refundIdCounter = 1;
  let lockPinCounter = 1;
  let guestIdCounter = 1;
  let bookingRoomIdCounter = 1;

  for (const b of bookingsData) {
    const bookingId = bookingIdCounter++;
    const checkoutData = JSON.stringify({
      booker: {
        full_name: b.guest_name,
        email: `guest${bookingId}@homestay.vn`,
        phone: b.guest_phone,
        is_staying: true,
        consent_data_protection: true,
      },
    });

    const createdAtStr = b.payment_date ? fmt(b.payment_date) : fmt(new Date(b.start.getTime() - 86400000 * 2));

    await db.query(
      `INSERT INTO bookings (
        id, booking_code, apartment_id, customer_id, room_id, room_type_id,
        adults, children, booking_type, booked_start_time, booked_end_time,
        check_in_actual, check_out_actual, booking_status, verification_status,
        total_price, discount_amount, hold_expires_at, checkout_data, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 2, 0, ?, ?, ?, ?, ?, ?, ?, ?, 0.00, ?, ?, ?, ?)`,
      [
        bookingId,
        b.code,
        b.apt_id,
        b.cust_id,
        b.room_id || null,
        b.room_type_id,
        b.booking_type,
        fmt(b.start),
        fmt(b.end),
        b.check_in_actual ? fmt(b.check_in_actual) : null,
        b.check_out_actual ? fmt(b.check_out_actual) : null,
        b.status,
        b.verif_status,
        b.price,
        b.hold_expires_at ? fmt(b.hold_expires_at) : null,
        checkoutData,
        createdAtStr,
        createdAtStr,
      ]
    );

    // Booking Room
    const pricingSnapshot = JSON.stringify({
      unit_price: b.price,
      total_nights: 1,
      total_price: b.price,
    });
    await db.query(
      `INSERT INTO booking_rooms (id, bookings_id, room_types_id, room_id, adults, children, unit_price, pricing_snapshot, created_at)
       VALUES (?, ?, ?, ?, 2, 0, ?, ?, ?)`,
      [bookingRoomIdCounter++, bookingId, b.room_type_id, b.room_id || null, b.price, pricingSnapshot, createdAtStr]
    );

    // Booking Guest
    await db.query(
      `INSERT INTO booking_guests (id, bookings_id, guest_type, is_staying, full_name, phone, email, doc_type, doc_number, status, created_at)
       VALUES (?, ?, 'primary', 1, ?, ?, ?, 'cccd', '001090123456', 'confirmed', ?)`,
      [guestIdCounter++, bookingId, b.guest_name, b.guest_phone, `guest${bookingId}@homestay.vn`, createdAtStr]
    );

    // Transaction & Payment (if paid)
    if (b.payment_date) {
      const txId = txIdCounter++;
      const paymentId = paymentIdCounter++;
      const txTime = fmt(b.payment_date);

      // transaction table
      await db.query(
        `INSERT INTO transaction (id, booking_id, type, amount, payment_method, transaction_code, note, created_at)
         VALUES (?, ?, 'payment', ?, 'payos_qr', ?, 'Thanh toán PayOS thành công', ?)`,
        [txId, bookingId, b.price, `TX-${b.code}`, txTime]
      );

      // payments table
      await db.query(
        `INSERT INTO payments (id, booking_id, payment_method_id, transaction_id, amount, payment_status, paid_at, created_at)
         VALUES (?, ?, 1, ?, ?, 'paid', ?, ?)`,
        [paymentId, bookingId, `PAY-${b.code}`, b.price, txTime, txTime]
      );
    }

    // Pending Refund
    if (b.has_pending_refund) {
      await db.query(
        `INSERT INTO refunds (id, booking_id, refund_amount, refund_percentage, status, reason, created_at)
         VALUES (?, ?, ?, 100.00, 'requested', 'Khách hủy phòng do thay đổi lịch trình', ?)`,
        [refundIdCounter++, bookingId, b.refund_amount, fmt(now)]
      );
    }

    // Completed Refund
    if (b.has_completed_refund) {
      const refundId = refundIdCounter++;
      const refundTime = fmt(b.refund_date || now);
      await db.query(
        `INSERT INTO refunds (id, booking_id, refund_amount, refund_percentage, status, reason, created_at)
         VALUES (?, ?, ?, 100.00, 'approved', 'Khách hủy sớm theo chính sách linh hoạt', ?)`,
        [refundId, bookingId, b.refund_amount, refundTime]
      );

      // refund transaction
      await db.query(
        `INSERT INTO transaction (id, booking_id, type, amount, payment_method, transaction_code, note, created_at)
         VALUES (?, ?, 'refund', ?, 'bank_transfer', ?, 'Hoàn tiền cho khách theo lệnh hủy đơn', ?)`,
        [txIdCounter++, bookingId, b.refund_amount, `RF-${b.code}`, refundTime]
      );
    }

    // Lock Pin for active or upcoming
    if (b.pin && b.room_id) {
      await db.query(
        `INSERT INTO lock_pin (id, booking_id, lock_id, pin, lock_pin_start_time, lock_pin_end_time, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'active', ?)`,
        [lockPinCounter++, bookingId, b.room_id, b.pin, fmt(b.start), fmt(b.end), createdAtStr]
      );
    }
  }

  console.log('Seeded all bookings, rooms, guests, transactions, refunds, and pins successfully.');

  // Print summary
  const [bCount] = await db.query('SELECT COUNT(*) as cnt FROM bookings');
  const [cCount] = await db.query('SELECT COUNT(*) as cnt FROM customer');
  const [tCount] = await db.query('SELECT COUNT(*) as cnt, SUM(CASE WHEN type="payment" THEN amount ELSE -amount END) as net_rev FROM transaction');
  const [rCount] = await db.query('SELECT COUNT(*) as cnt FROM refunds WHERE status="requested"');

  console.log(`\n================ SEED SUMMARY ================`);
  console.log(`Total Bookings:   ${bCount[0].cnt}`);
  console.log(`Total Customers:  ${cCount[0].cnt}`);
  console.log(`Total Transactions: ${tCount[0].cnt} (Net Revenue: ${Number(tCount[0].net_rev || 0).toLocaleString()} VND)`);
  console.log(`Pending Refunds:  ${rCount[0].cnt}`);
  console.log(`==============================================\n`);

  await db.end();
}

runSeed().catch((err) => {
  console.error('Error running seed:', err);
  process.exit(1);
});
