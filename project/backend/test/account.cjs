// Passwordless customer account: OTP login, activation from a paid booking,
// profile identity storage, ownership and payment guards.
require('dotenv').config({ path: require('node:path').join(__dirname, '../.env'), quiet: true });
require('../register-paths.cjs'); require('reflect-metadata');
const assert = require('node:assert/strict'); const crypto = require('node:crypto');
const { Test } = require('@nestjs/testing'); const { ConfigModule } = require('@nestjs/config');
const { TypeOrmModule } = require('@nestjs/typeorm'); const { ValidationPipe } = require('@nestjs/common'); const { DataSource } = require('typeorm');
const users = require('../dist/backend/src/entities/user.entity'); const rooms = require('../dist/backend/src/entities/room.entity'); const entities = require('../dist/backend/src/entities/booking.entity');
const { CustomerModule } = require('../dist/backend/src/modules/customer/customer.module');
const { CustomerAuthService } = require('../dist/backend/src/modules/customer/customer-auth.service');
const { CustomerMailService } = require('../dist/backend/src/modules/customer/customer-mail.service');
const suffix = crypto.randomBytes(6).toString('hex');
const email = `qa-passwordless-${suffix}@example.test`;
const unpaidEmail = `qa-unpaid-${suffix}@example.test`;
const otherEmail = `qa-other-${suffix}@example.test`;
const ip = `qa-passwordless-${suffix}`;
const mails = []; const sessions = []; const createdBookings = [];
let app, db, auth, checks = 0;

(async () => {
  const module = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({ isGlobal: true }),
      TypeOrmModule.forRoot({ type: 'mysql', host: process.env.DB_HOST, port: Number(process.env.DB_PORT), username: process.env.DB_USERNAME, password: process.env.DB_PASSWORD, database: process.env.DB_DATABASE, entities: [...Object.values(users), ...Object.values(rooms), ...Object.values(entities)].filter(x => typeof x === 'function'), synchronize: false }),
      CustomerModule,
    ],
  }).overrideProvider(CustomerMailService).useValue({
    send: async (to, subject, text) => { assert.ok(to.endsWith('@example.test')); mails.push({ to, subject, text }); },
  }).compile();

  app = module.createNestApplication({ logger: false });
  app.use((req, _res, next) => { Object.defineProperty(req, 'ip', { value: ip }); next(); });
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, transformOptions: { enableImplicitConversion: true } }));
  await app.listen(0, '127.0.0.1');
  db = app.get(DataSource); auth = app.get(CustomerAuthService);

  const base = await app.getUrl();
  async function api(route, { body, token, status = body ? 201 : 200, method = body ? 'POST' : 'GET' } = {}) {
    const response = await fetch(`${base}/api/customer${route}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const data = await response.json();
    assert.equal(response.status, status, `${route}: ${JSON.stringify(data)}`);
    checks++;
    if (data.access_token) sessions.push(JSON.parse(Buffer.from(data.access_token.split('.')[1], 'base64url')).jti);
    return data;
  }
  async function otp(target, purpose = 'lookup') {
    await api('/auth/otp/request', { body: { email: target, purpose } });
    const mail = mails.filter(m => m.to === target).at(-1);
    assert.ok(mail, 'OTP email captured');
    return mail.text.match(/\b\d{6}\b/)[0];
  }
  async function clearCooldown(target) {
    const digest = value => crypto.createHmac('sha256', process.env.JWT_SECRET).update(value).digest('hex');
    await auth.redis.del(`customer:cooldown:${digest(target)}`);
  }

  const customer = await db.getRepository(users.Customer).save({ full_name: 'QA guest placeholder', email, phone: '0912345678' });
  const type = await db.getRepository(rooms.RoomType).findOneByOrFail({ is_active: true });
  const method = await db.getRepository(entities.PaymentMethod).findOneByOrFail({ is_active: true });

  const booking = await db.getRepository(entities.Booking).save({
    customer_id: customer.id,
    apartment_id: type.apartment_id,
    booking_code: `QA-PWL-${suffix}`,
    booking_type: 'overnight',
    booked_start_time: new Date(Date.now() + 30 * 86400000),
    booked_end_time: new Date(Date.now() + 32 * 86400000),
    booking_status: 'pending_payment',
    total_price: 100,
    adults: 1,
    children: 0,
    checkout_data: { booker: { full_name: 'QA Booker', email, phone: '0912345678', is_staying: true } },
  });
  createdBookings.push(booking.id);
  await db.getRepository(entities.BookingGuest).save({
    bookings_id: booking.id,
    guest_type: 'primary',
    full_name: 'QA Booker',
    date_of_birth: new Date('1990-01-02T00:00:00+07:00'),
    doc_type: 'cccd',
    doc_number: '012345678901',
    status: 'confirmed',
  });
  await db.getRepository(entities.Payment).save({ booking_id: booking.id, payment_method_id: method.id, amount: 100, payment_status: 'paid', paid_at: new Date() });

  // Guest lookup still works and does not create an account.
  const lookupCode = await otp(email);
  const lookup = await api('/auth/otp/verify', { body: { email, purpose: 'lookup', code: lookupCode } });
  assert.equal(lookup.scope, 'lookup');
  assert.equal(lookup.customer.has_account, false);
  assert.equal((await db.getRepository(users.Customer).findOneByOrFail({ id: customer.id })).account_created_at, null);

  // Activation copies the booker and the primary guest identity.
  const activated = await api('/account/activate', { token: lookup.access_token, body: { booking_id: booking.id } });
  assert.equal(activated.scope, 'account');
  assert.equal(activated.activated, true);
  assert.equal(activated.customer.full_name, 'QA Booker');
  assert.equal(activated.customer.phone, '0912345678');
  assert.equal(activated.customer.date_of_birth, '1990-01-02');
  assert.equal(activated.customer.id_type, 'cccd');
  assert.equal(activated.customer.id_number, '012345678901');
  assert.equal(activated.customer.has_account, true);
  const [storedPassword] = await db.query('SELECT password_hash FROM customer WHERE customer_id = ?', [customer.id]);
  assert.equal(storedPassword.password_hash, null);

  const me = await api('/me', { token: activated.access_token });
  assert.equal(me.scope, 'account');
  assert.equal(me.customer.date_of_birth, '1990-01-02');
  assert.equal(me.customer.id_number, '012345678901');
  assert.equal(me.customer.has_account, true);

  // Account session can edit identity without a password.
  const updated = await api('/me', { token: activated.access_token, method: 'PUT', status: 200, body: { full_name: 'QA Booker Updated', phone: '0987654321', date_of_birth: '1991-03-04', id_type: 'passport', id_number: 'B1234567' } });
  assert.equal(updated.customer.full_name, 'QA Booker Updated');
  assert.equal(updated.customer.date_of_birth, '1991-03-04');
  assert.equal(updated.customer.id_type, 'passport');
  assert.equal(updated.customer.id_number, 'B1234567');

  // An activated email gets the account scope on the next OTP login.
  await clearCooldown(email);
  const loginCode = await otp(email);
  const login = await api('/auth/otp/verify', { body: { email, purpose: 'lookup', code: loginCode } });
  assert.equal(login.scope, 'account');
  assert.equal(login.customer.has_account, true);

  // Second activation is idempotent and must not create duplicate accounts.
  const repeated = await api('/account/activate', { token: lookup.access_token, body: { booking_id: booking.id } });
  assert.equal(repeated.scope, 'account');
  assert.equal(repeated.activated, false);

  // Unpaid booking cannot be activated.
  const unpaid = await db.getRepository(users.Customer).save({ full_name: 'QA unpaid', email: unpaidEmail });
  const unpaidBooking = await db.getRepository(entities.Booking).save({
    customer_id: unpaid.id, apartment_id: type.apartment_id, booking_code: `QA-UNPAID-${suffix}`,
    booking_type: 'overnight', booked_start_time: new Date(Date.now() + 40 * 86400000), booked_end_time: new Date(Date.now() + 41 * 86400000),
    booking_status: 'pending_payment', total_price: 100, adults: 1, children: 0,
    checkout_data: { booker: { full_name: 'QA unpaid', email: unpaidEmail, phone: '0912345678' } },
  });
  createdBookings.push(unpaidBooking.id);
  const unpaidCode = await otp(unpaidEmail);
  const unpaidSession = await api('/auth/otp/verify', { body: { email: unpaidEmail, purpose: 'lookup', code: unpaidCode } });
  await api('/account/activate', { token: unpaidSession.access_token, body: { booking_id: unpaidBooking.id }, status: 409 });

  // A lookup session cannot activate another customer's booking.
  const other = await db.getRepository(users.Customer).save({ full_name: 'QA other', email: otherEmail });
  const otherBooking = await db.getRepository(entities.Booking).save({
    customer_id: other.id, apartment_id: type.apartment_id, booking_code: `QA-OTHER-${suffix}`,
    booking_type: 'overnight', booked_start_time: new Date(Date.now() + 50 * 86400000), booked_end_time: new Date(Date.now() + 51 * 86400000),
    booking_status: 'pending_payment', total_price: 100, adults: 1, children: 0,
    checkout_data: { booker: { full_name: 'QA other', email: otherEmail, phone: '0912345678' } },
  });
  createdBookings.push(otherBooking.id);
  await db.getRepository(entities.Payment).save({ booking_id: otherBooking.id, payment_method_id: method.id, amount: 100, payment_status: 'paid', paid_at: new Date() });
  await api('/account/activate', { token: unpaidSession.access_token, body: { booking_id: otherBooking.id }, status: 404 });

  console.log(`PASS: ${checks} checks; OTP-only lookup, paid-booking activation, identity profile, no password hash, account scope on re-login, idempotency, unpaid and ownership guards.`);
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  if (db?.isInitialized) {
    for (const id of createdBookings) {
      await db.getRepository(entities.Payment).delete({ booking_id: id });
      await db.getRepository(entities.BookingGuest).delete({ bookings_id: id });
      await db.getRepository(entities.Booking).delete(id);
    }
    await db.getRepository(users.Customer).delete({ email: require('typeorm').In([email, unpaidEmail, otherEmail]) });
  }
  if (auth) {
    const digest = value => crypto.createHmac('sha256', process.env.JWT_SECRET).update(value).digest('hex');
    const keys = sessions.map(id => `customer:session:${id}`);
    for (const address of [email, unpaidEmail, otherEmail]) {
      keys.push(`customer:cooldown:${digest(address)}`, `customer:otp:lookup:${digest(address)}`, `customer:otp:booking:${digest(address)}`);
    }
    keys.push(`customer:rate:ip:${digest(ip)}`);
    await auth.redis.del(...keys);
  }
  if (app) await app.close();
});
