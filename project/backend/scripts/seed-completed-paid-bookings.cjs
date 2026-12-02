require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const mysql = require('mysql2/promise');

const BOOKING_COUNT = 50;
const BOOKING_PREFIX = 'BK-PAID-0915-1130-';
const START_DATE = new Date(2026, 8, 15, 14, 0, 0);
const FINAL_CHECKOUT_DATE = new Date(2026, 10, 30, 12, 0, 0);
const LAST_START_DATE = new Date(2026, 10, 29, 14, 0, 0);
const DAY_MS = 24 * 60 * 60 * 1000;

function pad(value) {
  return String(value).padStart(2, '0');
}

function formatDateTime(date) {
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
  ].join('-') + ` ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function addDays(date, days) {
  return new Date(date.getTime() + days * DAY_MS);
}

async function getSeedReferences(db) {
  const [rooms] = await db.query(`
    SELECT MIN(r.room_id) AS room_id,
           r.apartment_id,
           rt.id AS room_type_id,
           rt.base_price
      FROM rooms r
      JOIN room_types rt ON rt.id = r.room_type_id
     WHERE r.is_hidden = 0
       AND r.deleted_at IS NULL
       AND r.status NOT IN ('maintenance', 'inactive')
       AND rt.is_active = 1
       AND rt.base_price BETWEEN 500000 AND 3000000
     GROUP BY r.apartment_id, rt.id, rt.base_price
     ORDER BY rt.id
  `);

  const [customers] = await db.query(`
    SELECT customer_id, full_name, email, phone
      FROM customer
     WHERE is_hidden = 0 AND is_blocked = 0
     ORDER BY customer_id
     LIMIT 20
  `);

  const [paymentMethods] = await db.query(`
    SELECT id
      FROM payment_methods
     WHERE is_active = 1
     ORDER BY CASE WHEN LOWER(provider_code) = 'payos' THEN 0 ELSE 1 END, id
     LIMIT 1
  `);

  if (!rooms.length) throw new Error('No active room/room type found for paid booking seed.');
  if (!customers.length) throw new Error('No active customer found for paid booking seed.');

  let paymentMethodId = paymentMethods[0]?.id;
  if (!paymentMethodId) {
    const [result] = await db.query(`
      INSERT INTO payment_methods (method_name, provider_code, is_active)
      VALUES ('PayOS', 'payos', 1)
    `);
    paymentMethodId = result.insertId;
  }

  return { rooms, customers, paymentMethodId };
}

async function buildBookings(db, references) {
  const bookings = [];
  const lastStartOffset = Math.floor((LAST_START_DATE - START_DATE) / DAY_MS);

  for (let index = 0; index < BOOKING_COUNT; index += 1) {
    const sequence = index + 1;
    const room = references.rooms[index % references.rooms.length];
    const customer = references.customers[index % references.customers.length];
    const dayOffset = Math.round((index * lastStartOffset) / (BOOKING_COUNT - 1));
    const bookingStart = addDays(START_DATE, dayOffset);
    const daysAvailable = Math.floor((FINAL_CHECKOUT_DATE - bookingStart) / DAY_MS);
    const nights = Math.max(1, Math.min(1 + (index % 3), daysAvailable));
    const bookingEnd = addDays(bookingStart, nights);
    const checkInActual = new Date(bookingStart.getTime() + 20 * 60 * 1000);
    const checkOutActual = new Date(bookingEnd.getTime() - 30 * 60 * 1000);
    const paidAt = new Date(bookingStart.getTime() - 4 * 60 * 60 * 1000);
    const unitPrice = Number(room.base_price);
    const totalPrice = unitPrice * nights;
    const bookingCode = `${BOOKING_PREFIX}${String(sequence).padStart(3, '0')}`;

    bookings.push({
      sequence,
      bookingCode,
      room,
      customer,
      bookingStart,
      bookingEnd,
      checkInActual,
      checkOutActual,
      paidAt,
      nights,
      unitPrice,
      totalPrice,
    });
  }

  const [existing] = await db.query(
    'SELECT COUNT(*) AS count FROM bookings WHERE booking_code LIKE ?',
    [`${BOOKING_PREFIX}%`],
  );
  const existingCount = Number(existing[0].count);
  if (existingCount === BOOKING_COUNT) {
    return { bookings, alreadySeeded: true };
  }
  if (existingCount > 0) {
    throw new Error(
      `Found ${existingCount} partially seeded bookings. Expected 0 or ${BOOKING_COUNT}; refusing to duplicate data.`,
    );
  }

  return { bookings, alreadySeeded: false };
}

async function insertBooking(db, booking, paymentMethodId) {
  const paidAt = formatDateTime(booking.paidAt);
  const startAt = formatDateTime(booking.bookingStart);
  const endAt = formatDateTime(booking.bookingEnd);
  const checkInAt = formatDateTime(booking.checkInActual);
  const checkOutAt = formatDateTime(booking.checkOutActual);
  const checkoutData = JSON.stringify({
    booker: {
      full_name: booking.customer.full_name,
      email: booking.customer.email,
      phone: booking.customer.phone,
      is_staying: true,
      consent_data_protection: true,
    },
  });
  const pricingSnapshot = JSON.stringify({
    unit_price: booking.unitPrice,
    total_nights: booking.nights,
    total_price: booking.totalPrice,
  });

  const [bookingResult] = await db.query(`
    INSERT INTO bookings (
      booking_code, apartment_id, customer_id, room_id, room_type_id,
      adults, children, booking_type, stay_type,
      booked_start_time, booked_end_time, check_in_actual, check_out_actual,
      booking_status, verification_status, source, note, checkout_data,
      total_price, discount_amount, is_archived, created_at, updated_at
    ) VALUES (
      ?, ?, ?, ?, ?,
      2, 0, 'overnight', 'overnight',
      ?, ?, ?, ?,
      'checked_out', 'passed', 'online', 'Seed: completed PayOS booking', ?,
      ?, 0, 0, ?, ?
    )
  `, [
    booking.bookingCode,
    booking.room.apartment_id,
    booking.customer.customer_id,
    booking.room.room_id,
    booking.room.room_type_id,
    startAt,
    endAt,
    checkInAt,
    checkOutAt,
    checkoutData,
    booking.totalPrice,
    paidAt,
    checkOutAt,
  ]);

  await db.query(`
    INSERT INTO booking_rooms (
      bookings_id, room_types_id, room_id, adults, children,
      unit_price, pricing_snapshot, created_at
    ) VALUES (?, ?, ?, 2, 0, ?, ?, ?)
  `, [
    bookingResult.insertId,
    booking.room.room_type_id,
    booking.room.room_id,
    booking.unitPrice,
    pricingSnapshot,
    paidAt,
  ]);

  await db.query(`
    INSERT INTO booking_guests (
      bookings_id, guest_type, is_staying, full_name, phone, email,
      doc_type, status, doc_deleted_at, created_at, updated_at
    ) VALUES (?, 'primary', 1, ?, ?, ?, 'cccd', 'confirmed', ?, ?, ?)
  `, [
    bookingResult.insertId,
    booking.customer.full_name,
    booking.customer.phone,
    booking.customer.email,
    checkOutAt,
    paidAt,
    checkOutAt,
  ]);

  const transactionCode = `PAYOS-COMP-2026-${String(booking.sequence).padStart(3, '0')}`;
  await db.query(`
    INSERT INTO transaction (
      booking_id, type, amount, payment_method, transaction_code, note, created_at
    ) VALUES (?, 'payment', ?, 'payos_qr', ?, 'Completed PayOS payment', ?)
  `, [
    bookingResult.insertId,
    booking.totalPrice,
    transactionCode,
    paidAt,
  ]);

  const providerData = JSON.stringify({
    order_code: 900000 + booking.sequence,
    provider_status: 'PAID',
    received_amount: booking.totalPrice,
    origin: 'seed_completed_booking',
  });
  await db.query(`
    INSERT INTO payments (
      booking_id, payment_method_id, transaction_id, amount,
      payment_status, paid_at, provider_data, created_at
    ) VALUES (?, ?, ?, ?, 'paid', ?, ?, ?)
  `, [
    bookingResult.insertId,
    paymentMethodId,
    transactionCode,
    booking.totalPrice,
    paidAt,
    providerData,
    paidAt,
  ]);
}

async function run() {
  const db = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USERNAME || 'duanmoi',
    password: process.env.DB_PASSWORD || 'duanmoi_local',
    database: process.env.DB_DATABASE || 'duanmoi',
  });

  try {
    const references = await getSeedReferences(db);
    const { bookings, alreadySeeded } = await buildBookings(db, references);

    if (alreadySeeded) {
      console.log(`Already seeded: ${BOOKING_COUNT} completed paid bookings.`);
    } else {
      await db.beginTransaction();
      try {
        for (const booking of bookings) {
          await insertBooking(db, booking, references.paymentMethodId);
        }
        await db.commit();
        console.log(`Inserted ${BOOKING_COUNT} completed paid bookings.`);
      } catch (error) {
        await db.rollback();
        throw error;
      }
    }

    const [verification] = await db.query(`
      SELECT COUNT(DISTINCT b.id) AS bookings,
             COUNT(DISTINCT p.id) AS payments,
             COUNT(DISTINCT t.id) AS transactions,
             COUNT(DISTINCT br.id) AS booking_rooms,
             COUNT(DISTINCT bg.id) AS booking_guests,
             SUM(p.amount) AS paid_amount,
             MIN(t.created_at) AS first_paid_at,
             MAX(t.created_at) AS last_paid_at,
             MIN(b.check_out_actual) AS first_checkout,
             MAX(b.check_out_actual) AS last_checkout
        FROM bookings b
        JOIN payments p ON p.booking_id = b.id AND p.payment_status = 'paid'
        JOIN transaction t ON t.booking_id = b.id AND t.type = 'payment'
        JOIN booking_rooms br ON br.bookings_id = b.id
        JOIN booking_guests bg ON bg.bookings_id = b.id
       WHERE b.booking_code LIKE ?
         AND b.booking_status = 'checked_out'
    `, [`${BOOKING_PREFIX}%`]);

    console.log(JSON.stringify(verification[0], null, 2));
  } finally {
    await db.end();
  }
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
