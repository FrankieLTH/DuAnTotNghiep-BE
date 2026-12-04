require('../register-paths.cjs');
require('reflect-metadata');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { plainToInstance } = require('class-transformer');
const { validateSync } = require('class-validator');
const { Booking, BookingGuest } = require('../dist/backend/src/entities/booking.entity');
const { CompleteCheckoutDto } = require('../dist/backend/src/modules/customer/customer.dto');
const { CustomerBookingsService } = require('../dist/backend/src/modules/customer/customer-bookings.service');

function fixture() {
  const booking = {
    id: 42, customer_id: 7, booking_status: 'draft', adults: 1, children: 1,
    booked_start_time: new Date('2034-02-01T14:00:00+07:00'),
    booked_end_time: new Date('2034-02-02T12:00:00+07:00'),
    hold_expires_at: new Date(Date.now() + 60_000), total_price: 600_000,
    customer: { email: 'booking@example.test' }, booking_rooms: [],
    checkout_data: { booker: { full_name: 'Khách thử', is_staying: false }, guests: [{ full_name: 'Hồ sơ nhập dở' }] },
  };
  let slots = [];
  const repository = {
    getRepository(entity) {
      if (entity === Booking) return { findOne: async ({ where }) => where.customer_id === booking.customer_id ? booking : null, save: async () => booking };
      if (entity === BookingGuest) return { delete: async () => { slots = []; }, save: async (rows) => { slots = rows; } };
      return { findBy: async () => [] };
    },
  };
  const db = { ...repository, transaction: async operate => operate(repository) };
  return { booking, service: new CustomerBookingsService(db), slots: () => slots };
}

test('reception checkout advances with empty guest data and leaves a slot per guest for staff', async () => {
  const { booking, service, slots } = fixture();
  const payload = { guest_declaration: 'reception', guests: [] };
  const dto = plainToInstance(CompleteCheckoutDto, payload, { enableImplicitConversion: true });
  assert.equal(validateSync(dto, { whitelist: true }).length, 0);
  assert.equal(dto.guest_declaration, 'reception');
  await service.completeCheckout(7, 42, dto);
  assert.equal(booking.booking_status, 'pending_payment');
  assert.equal(booking.verification_status, 'pending');
  assert.deepEqual(booking.checkout_data.guests, []);
  assert.equal(slots().length, 2);
  assert.ok(slots().every(slot => slot.status === 'empty' && slot.guest_type === 'additional' && !slot.doc_number && !slot.date_of_birth));
  const savedSlots = slots();
  await service.completeCheckout(7, 42, dto);
  assert.equal(slots(), savedSlots);
  const reopened = await service.checkout(7, 42);
  assert.equal(reopened.guest_declaration, 'reception');
  assert.equal(reopened.resume_stage, 'payment');
  assert.deepEqual([reopened.num_adults, reopened.num_children, reopened.total_price], [1, 1, 600_000]);
});

test('online checkout still requires the booked guests and rejects another customer', async () => {
  const { booking, service } = fixture();
  await assert.rejects(service.completeCheckout(7, 42, { guests: [] }), { status: 400 });
  await assert.rejects(service.completeCheckout(8, 42, { guest_declaration: 'reception', guests: [] }), { status: 404 });
  assert.equal(booking.booking_status, 'draft');
});

test('an open reception booking can switch back to supplying guest information online', async () => {
  const { booking, service, slots } = fixture();
  const guests = [
    { full_name: 'Người lớn thử', date_of_birth: '2000-01-01', guest_type: 'adult', id_type: 'passport', id_number: 'TEST-DOCUMENT' },
    { full_name: 'Trẻ em thử', date_of_birth: '2028-01-01', guest_type: 'child', id_type: 'cccd' },
  ];
  await assert.rejects(service.completeCheckout(7, 42, { guest_declaration: 'reception', guests }), { status: 400 });
  await service.completeCheckout(7, 42, { guest_declaration: 'reception', guests: [] });
  await service.completeCheckout(7, 42, { guests });
  assert.equal(booking.checkout_data.guest_declaration, 'online');
  assert.equal(booking.checkout_data.guests.length, 2);
  assert.equal(slots()[0].doc_number, 'TEST-DOCUMENT');
  assert.equal(booking.verification_status, 'pending');
});
