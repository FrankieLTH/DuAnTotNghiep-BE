require('../register-paths.cjs');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { AIService } = require('../dist/backend/src/modules/ai/ai.service');
const { ViviItineraryService } = require('../dist/backend/src/modules/ai/vivi-itinerary');
const { AvailabilityService } = require('../dist/backend/src/modules/rooms/availability.service');
const { maskViviMessage } = require('../dist/backend/src/modules/ai/vivi-sessions');

const now = new Date('2026-12-11T10:00:00+07:00');
const ready = { step: 'complete', checkIn: '2026-12-19', checkOut: '2026-12-20', stayType: 'fullday', adults: 2, children: 0, rooms: 1, branchId: 1 };
const suite = { key: 'suite', roomTypeId: 3, roomTypeName: 'Suite', apartmentId: 1, apartmentName: 'Hải Đăng',
  availableCount: 2, features: ['View biển trực diện', 'Ban công riêng'] };
const studio = { ...suite, key: 'studio', roomTypeId: 5, roomTypeName: 'Studio', apartmentId: 2, features: ['View biển một phần'] };
const latest = { params: { ...ready }, count: 1, baskets: [{ apartmentId: 1, rooms: [{ roomTypeId: 3, name: 'Suite', quantity: 1 }] }] };

function makeChat(variants = [], reads = []) {
  const itinerary = new ViviItineraryService({ authenticate: async () => { throw Error('unexpected authentication'); } }, {});
  const ai = new AIService({ get: () => 'true' }, {
    getAvailableRoomVariants: async query => { reads.push(query); return variants; },
    getBasketsWithAvailability: async () => { throw Error('unexpected basket search'); },
  }, {}, itinerary, {});
  ai.modelReply = async section => section === '/reply' ? { text: 'test', source: 'fixed', intent: 'ngoai_pham_vi', routing: 'scope_classifier' } : undefined;
  return (message, state = ready, opts = {}, last = latest) => ai.processChat({ state, message, ...opts }, undefined, now, last);
}

test('sea-view question lists only real matching variants for the saved dates', async () => {
  const reads = [];
  const reply = await makeChat([suite, { ...studio, features: ['Đón gió biển', 'View núi'] }], reads)('Phòng nào có view biển không ạ?');
  assert.deepEqual(reply.roomVariants, [suite]); assert.equal(reply.results, undefined);
  assert.deepEqual(reply.state, ready);
  assert.equal(reads[0].apartmentId, 1); assert.equal(reads[0].checkOut, ready.checkOut);
});
test('queries scoped to the previous baskets restrict by type and property', async () => {
  const reply = await makeChat([suite, studio])('Trong kết quả bạn cho phòng nào có biến thể view biển?');
  assert.deepEqual(reply.roomVariants, [suite]);
});
test('an unknown feature is reported without repeating the baskets', async () => {
  const reply = await makeChat([suite])('Phòng nào có Jacuzzi?');
  assert.match(reply.text, /không tìm thấy/); assert.deepEqual(reply.roomVariants, []); assert.equal(reply.results, undefined);
});
test('other catalog features can be combined with sea view', async () => {
  const reply = await makeChat([suite, studio])('Phòng nào có hướng biển và ban công?');
  assert.deepEqual(reply.roomVariants, [suite]);
});
test('availability groups active assignments without double-counting rooms or borrowing inactive data', async () => {
  const service = new AvailabilityService({ query: async (sql, params) => {
    assert.match(sql, /f.is_active = 1/); assert.deepEqual(params, [[11, 12, 14]]);
    return [{ room_id: 11, id: 1, name: 'View biển trực diện' }, { room_id: 12, id: 1, name: 'View biển trực diện' }];
  } });
  service.getAvailableRoomTypes = async () => [{ apartmentId: 1, apartmentName: 'Hải Đăng', roomTypeId: 3, name: 'Suite', roomIds: [11, 12, 14] }];
  assert.deepEqual((await service.getAvailableRoomVariants({})).map(row => [row.roomTypeName,row.availableCount]), [['Suite',2]]);
});
test('booking-on-behalf asks the customer to complete checkout and preserves room search', async () => {
  for (const wording of ['Bạn đặt phòng dùm tôi luôn được không?', 'Bạn đặt phòng giùm được không?', 'Bạn thao tác đặt phòng giúp mình được không?']) {
    const reply = await makeChat()(wording);
    assert.match(reply.text, /không thể đặt phòng.*Tiếp tục với giỏ này.*thanh toán/);
    assert.equal(reply.bookingSearch.checkIn, ready.checkIn); assert.equal(reply.results, undefined);
    assert.deepEqual(reply.state, ready);
  }
});
test('affirmative wording confirms pending dates before a wrong model route', async () => {
  for (const wording of ['đúng vậy', 'Đồng ý', 'ok nha', 'xác nhận ngày', 'Có', 'Được ạ', 'vâng']) {
    const reply = await makeChat()(maskViviMessage(wording), { step: 'confirm_dates', checkIn: ready.checkIn, checkOut: ready.checkOut });
    assert.equal(reply.state.step, 'guests', wording);
    assert.equal(reply.state.checkIn, ready.checkIn);
  }
});
test('negative or qualified reply never confirms the dates silently', async () => {
  const reply = await makeChat()('Không, chưa đúng', { ...ready, step: 'confirm_dates' });
  assert.equal(reply.state.step, 'confirm_dates');
});
test('itinerary reuses chat dates and includes meal suggestions outside sightseeing blocks', async () => {
  const reply = await makeChat()('Lên lịch đi chơi', ready, { action: 'start_itinerary' });
  assert.equal(reply.itinerary.fromRoomQuote, true);
  assert.equal(reply.itinerary.checkIn, '2026-12-19T07:00:00.000Z');
  assert.equal(reply.itinerary.checkOut, '2026-12-20T05:00:00.000Z');
  assert.ok(reply.itinerary.meals.some(meal => meal.title === 'Ăn tối'));
  for (const meal of reply.itinerary.meals) {
    assert.ok(meal.start >= reply.itinerary.checkIn && meal.end < reply.itinerary.checkOut);
    assert.ok(reply.itinerary.entries.every(visit => meal.end <= visit.start || meal.start >= (visit.returnAt || visit.end)));
  }
});
test('missing dates keep the manual stay form available', async () => {
  const reply = await makeChat()('Lên lịch đi chơi', { step: 'dates', checkIn: ready.checkIn }, { action: 'start_itinerary' });
  assert.equal(reply.needsStay, true); assert.equal(reply.itinerary, undefined);
});
test('stay type hours are preserved for same-day and overnight plans', async () => {
  const planner = new ViviItineraryService({}, {});
  const daytime = await planner.plan({ state: { ...ready, checkOut: ready.checkIn, stayType: 'daytime' } }, undefined, now);
  const overnight = await planner.plan({ state: { ...ready, stayType: 'overnight' } }, undefined, now);
  assert.equal(daytime.itinerary.checkIn, '2026-12-19T00:00:00.000Z');
  assert.equal(daytime.itinerary.checkOut, '2026-12-19T10:00:00.000Z');
  assert.equal(overnight.itinerary.checkIn, '2026-12-19T12:00:00.000Z');
});
