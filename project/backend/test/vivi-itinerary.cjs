// ============================================================================
// [VIVI-LOCKED] Khu vực test thuộc về AI Vivi (xem docs/VIVI-PLAN.md).
// KHÔNG chỉnh sửa, xóa hoặc sử dụng nếu không làm theo VIVI-PLAN.md.
// ============================================================================

require('../register-paths.cjs');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { UnauthorizedException } = require('@nestjs/common');
const { ViviItineraryService } = require('../dist/backend/src/modules/ai/vivi-itinerary.js');
const { buildViviItinerary } = require('../dist/backend/src/modules/ai/vivi-itinerary-schedule.js');
const { itineraryPreferences } = require('../dist/backend/src/modules/ai/vivi-itinerary-preferences.js');

const date = value => new Date(value + ':00+07:00');
const now = date('2026-12-07T10:00');
const stay = { checkIn: date('2026-12-19T14:00'), checkOut: date('2026-12-21T12:00'), apartment: 'Đồi Bông Gòn - Hải Đăng' };

test('scheduling stays inside the window with transfers and checkout buffer', () => {
  const entries = buildViviItinerary(stay, now);
  assert.ok(entries.length >= 3);
  assert.equal(new Set(entries.map(entry => entry.name)).size, entries.length);
  for (let i = 0; i < entries.length; i++) {
    const start = Date.parse(entries[i].start);
    const end = Date.parse(entries[i].end);
    assert.ok(start >= stay.checkIn.getTime() + 30 * 60_000);
    assert.ok(end <= stay.checkOut.getTime() - 45 * 60_000);
    if (entries[i].returnAt) {
      assert.ok(Date.parse(entries[i].returnAt) <= stay.checkOut.getTime() - 45 * 60_000);
    }
    if (i > 0) assert.ok(start >= Date.parse(entries[i - 1].end) + entries[i].travelMinutes * 60_000);
  }
});

test('a chosen morning can fit two nearby stops and their return travel', () => {
  const entries = buildViviItinerary(stay, now, {
    date: '2026-12-20', from: '09:00', to: '11:30', stopsPerDay: 2,
  });
  assert.deepEqual(new Set(entries.map(entry => entry.name)), new Set(['Bãi Sau', 'Bãi Dứa']));
  assert.equal(entries[0].start, date('2026-12-20T09:15').toISOString());
  assert.equal(entries[1].returnAt, date('2026-12-20T11:30').toISOString());
  assert.equal(entries[1].travelMinutes, 15);
});

test('an explicit lunchtime window replaces the default morning and afternoon blocks', () => {
  const entries = buildViviItinerary(stay, now, {
    date: '2026-12-20', from: '12:00', to: '13:15', totalStops: 1,
  });
  assert.equal(entries.length, 1);
  assert.equal(entries[0].name, 'Bãi Dứa');
  assert.equal(entries[0].returnAt, date('2026-12-20T13:15').toISOString());
});

test('recognizes requested time, date, daily count and total without treating stay dates as activity hours', () => {
  assert.deepEqual(
    itineraryPreferences('Nhận 2026-12-19T14:00, trả 2026-12-21T12:00. Chỉ đi ngày 20/12/2026 từ 9h đến 11:30, mỗi ngày hai điểm.', {}, now),
    { date: '2026-12-20', from: '09:00', to: '11:30', stopsPerDay: 2 },
  );
  assert.deepEqual(itineraryPreferences('Chỉ tham quan buổi sáng, ghé 2 điểm thôi', {}, now),
    { from: '08:00', to: '11:30', totalStops: 2 });
});

test('interprets requested places, duration, departure and return times together', () => {
  const preferences = itineraryPreferences(
    'Đi chơi ngày 20/12/2026 từ 9h30, về trước 11h, ghé Bạch Dinh, mỗi điểm 30 phút.',
    {}, now,
  );
  assert.deepEqual(preferences, {
    date: '2026-12-20', from: '09:30', to: '11:00', preferredPlaces: ['bach-dinh'], minutesPerStop: 30,
  });
  const afternoon = itineraryPreferences('Từ 2h đến 4h chiều, ghé Bãi Sau', preferences, now);
  assert.equal(afternoon.from, '14:00');
  assert.equal(afternoon.to, '16:00');
  assert.deepEqual(afternoon.preferredPlaces, ['bai-sau']);
  assert.deepEqual(itineraryPreferences('Lên lịch cho cơ sở Hải Đăng', {}, now), {});
});

test('a requested stop outranks a closer stop when both options fit', () => {
  const preferences = {
    date: '2026-12-20', from: '09:00', to: '11:00', totalStops: 1,
    preferredPlaces: ['bach-dinh'], minutesPerStop: 30,
  };
  const entries = buildViviItinerary(stay, now, preferences);
  assert.deepEqual(entries.map(entry => entry.name), ['Bạch Dinh']);
  assert.equal(entries[0].start, date('2026-12-20T09:40').toISOString());
  assert.equal(entries[0].end, date('2026-12-20T10:10').toISOString());
  assert.equal(entries[0].returnAt, date('2026-12-20T10:50').toISOString());
});

test('a removed place is excluded from suggestions and can be added back', () => {
  const initial = { date: '2026-12-20', preferredPlaces: ['hai-dang', 'bai-sau'] };
  const preferences = itineraryPreferences('Bỏ Ngọn Hải Đăng', initial, now);
  assert.deepEqual(preferences.preferredPlaces, ['bai-sau']);
  assert.deepEqual(preferences.excludedPlaces, ['hai-dang']);
  assert.ok(buildViviItinerary(stay, now, preferences).every(entry => entry.placeId !== 'hai-dang'));
  const restored = itineraryPreferences('Thêm Hải Đăng', preferences, now);
  assert.deepEqual(restored.preferredPlaces, ['bai-sau', 'hai-dang']);
  assert.deepEqual(restored.excludedPlaces, []);
});

test('a priority that does not fit is reported while still suggesting feasible stops', async () => {
  const planner = new ViviItineraryService({}, {});
  const reply = await planner.plan({
    action: 'manual_itinerary',
    stay: { checkIn: '2026-12-19T14:00', checkOut: '2026-12-21T12:00' },
    preferences: { date: '2026-12-20', from: '09:00', to: '10:00', preferredPlaces: ['bach-dinh'], minutesPerStop: 30 },
  }, undefined, now);
  assert.deepEqual(reply.itinerary.unscheduledPlaces, ['Bạch Dinh']);
  assert.ok(reply.itinerary.entries.length > 0);
  assert.match(reply.text, /chưa xếp được.*Bạch Dinh/);
});

test('a requested day outside a verified booking produces no substitute visits', async () => {
  const planner = new ViviItineraryService(
    { authenticate: async () => ({ customer: { id: 41 } }) },
    { itineraryStays: async () => [{
      id: 7, booking_status: 'confirmed', booked_start_time: stay.checkIn, booked_end_time: stay.checkOut,
    }] },
  );
  const result = await planner.plan({
    action: 'start_itinerary', bookingId: 7, preferences: { date: '2026-12-22', from: '09:00', to: '11:30' },
  }, 'Bearer test-session', now);
  assert.equal(result.itinerary.bookingId, 7);
  assert.deepEqual(result.itinerary.entries, []);
  assert.match(result.text, /khung giờ bạn muốn/);
  assert.equal(result.itinerary.checkOut, stay.checkOut.toISOString());
});

test('a short daytime stay can yield no feasible stop', () => {
  const entries = buildViviItinerary({
    checkIn: date('2026-12-19T15:00'), checkOut: date('2026-12-19T16:00'),
  }, now);
  assert.deepEqual(entries, []);
});

test('the manual path parses Vietnamese date text in UTC+7 and skips booking access', async () => {
  const forbidden = () => { throw new Error('Manual itinerary accessed booking data'); };
  const planner = new ViviItineraryService({ authenticate: forbidden }, { itineraryStays: forbidden });
  const result = await planner.plan({
    action: 'manual_itinerary', message: 'Nhận 19/12/2026 14:00, trả 20/12/2026 12:00',
  }, undefined, now);
  assert.equal(result.itinerary.fromBooking, false);
  assert.equal(result.itinerary.checkIn, '2026-12-19T07:00:00.000Z');
  assert.equal(result.itinerary.checkOut, '2026-12-20T05:00:00.000Z');
  const invalid = await planner.plan({
    action: 'manual_itinerary', stay: { checkIn: '2026-02-31T14:00', checkOut: '2026-12-20T12:00' },
  }, undefined, now);
  assert.equal(invalid.needsStay, true);
  assert.equal(invalid.itinerary, undefined);
});

test('the booking lookup uses the verified customer and the selected booking together', async () => {
  const planner = new ViviItineraryService(
    { authenticate: async () => ({ customer: { id: 41 } }) },
    { itineraryStays: async (customerId, at, bookingId) => {
      assert.equal(customerId, 41);
      assert.equal(at, now);
      assert.equal(bookingId, 7);
      return [];
    } },
  );
  const result = await planner.plan({ action: 'start_itinerary', bookingId: 7 }, 'Bearer test-session', now);
  assert.equal(result.needsStay, true);
  assert.equal(result.itinerary, undefined);
});

test('expired authentication clears previous booking information', async () => {
  const planner = new ViviItineraryService(
    { authenticate: async () => { throw new UnauthorizedException(); } },
    { itineraryStays: () => { throw new Error('Expired session accessed booking data'); } },
  );
  const result = await planner.plan({ action: 'start_itinerary' }, 'Bearer expired-test-session', now);
  assert.equal(result.needsStay, true);
  assert.equal(result.forgetBookingContext, true);
});

test('a checked-in booking uses actual arrival and skips elapsed stops', async () => {
  const actual = date('2026-12-19T16:00');
  const planner = new ViviItineraryService(
    { authenticate: async () => ({ customer: { id: 41 } }) },
    { itineraryStays: async () => [{
      id: 7, booking_code: 'QA-7', booking_status: 'checked_in', check_in_actual: actual,
      booked_start_time: stay.checkIn, booked_end_time: stay.checkOut,
    }] },
  );
  const current = date('2026-12-20T09:45');
  const result = await planner.plan({ action: 'start_itinerary' }, 'Bearer test-session', current);
  assert.equal(result.itinerary.checkIn, actual.toISOString());
  assert.ok(result.itinerary.entries.length);
  assert.ok(result.itinerary.entries.every(entry => Date.parse(entry.start) >= current.getTime()));
});
