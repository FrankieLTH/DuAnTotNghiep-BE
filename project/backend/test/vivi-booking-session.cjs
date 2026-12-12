const assert = require('node:assert/strict');
const { test } = require('node:test');
const path = require('node:path');
const dist = process.env.VIVI_RELEASE_DIST || path.join(__dirname, '../dist');
require('tsconfig-paths').register({ baseUrl: dist, paths: { '@shared/*': ['shared/*'] } });
const load = name => require(path.join(dist, 'backend/src/modules/ai', name + '.js'));
const { AIController } = load('ai.controller');
const { AIService } = load('ai.service');
const { ViviSessions, maskViviMessage } = load('vivi-sessions');
const { acceptsAllViviPlaces, itineraryPreferences } = load('vivi-itinerary-preferences');
const { updateViviSearch, nextViviStep } = load('vivi-search');
const now = new Date('2026-12-11T10:00:00+07:00');
const stay = { checkIn: '2026-12-20', checkOut: '2026-12-22' };
const guests = { ...stay, step: 'guests' };
const two = { ...stay, step: 'ready', adults: 2, children: 0 };
const ageInput = { ...stay, step: 'ages', adults: 2, children: 3 };
const parse = (message, state = { step: 'dates' }) => updateViviSearch(state, message, now);
const basket = (id, totalPrice, area = 25, rooms = 1) => ({ id: String(id), apartmentId: 1, totalPrice, totalRooms: rooms,
  totalCapacity: 6, items: [{ roomTypeId: id, quantity: rooms, roomTypeName: 'Loại ' + id, area }] });

function service() {
  let options = [basket(1, 700000), basket(2, 850000, 35), basket(3, 950000), basket(4, 1000000)];
  const searches = [];
  const ai = new AIService({ get: key => key === 'VIVI_ENABLED' ? 'true' : '' }, {
    getBasketsWithAvailability: async criteria => {
      searches.push(criteria);
      return { baskets: options, maxAvailableRoomsAtOneBranch: 10 };
    },
  }, {}, {}, {});
  ai.modelReply = async () => undefined;
  return { ai, searches, set: value => { options = value; }, chat: (message, state, action) =>
    ai.processChat({ message, state, action }, undefined, now) };
}

test('01 same-month compact date range', () => assert.deepEqual(
  parse('tim phong 20-22/12').state, { step: 'dates', ...stay }));
test('02 dates separated by hyphen keep both months', () => assert.deepEqual(
  parse('20/12-22/12').state, { step: 'dates', ...stay }));
test('03 day-month in Vietnamese words', () => assert.equal(
  parse('nhận ngày 20 tháng 12').state.checkIn, stay.checkIn));
test('04 impossible compact range is explicitly rejected', () => assert.match(
  parse('30-32/12').notice, /không hợp lệ/));
test('05 an ISO pair with an explicit year change', () => {
  const state = parse('2026-12-31 đến 2027-01-02').state;
  assert.equal(state.checkIn, '2026-12-31'); assert.equal(state.checkOut, '2027-01-02');
});
test('06 check-out before check-in in the sentence retains roles', () => assert.deepEqual(
  parse('trả ngày 22 tháng 12, nhận ngày 20 tháng 12').state, { step: 'dates', ...stay }));
test('07 relative dates remain confirmable', () => assert.equal(parse('mai ở 2 đêm').state.step, 'confirm_dates'));
test('08 shorthand adult, child and age in one message', () => {
  const { state } = parse('2nl 1te 5t', guests);
  assert.equal(state.adults, 2); assert.equal(state.children, 1); assert.deepEqual(state.childrenAges, [5]);
});
test('09 bé and baby imply a child when no count was declared', () => {
  for (const name of ['bé', 'baby', 'em bé', 'trẻ nhỏ', 'kid']) {
    const { state } = parse('2 lớn và ' + name + ' 3 tuổi', guests);
    assert.equal(state.children, 1, name); assert.deepEqual(state.childrenAges, [3], name);
  }
});
test('10 abbreviated negation keeps zero children', () => {
  const state = parse('4 người khum có baby', guests).state;
  assert.equal(state.adults, 4); assert.equal(state.children, 0); assert.equal(state.assumedNoChildren, undefined);
});
test('11 age list accepts single letter units and grouped babies', () => {
  const { state } = parse('2 baby 5t + 1 bé 8t', ageInput);
  assert.deepEqual(state.childrenAges, [5, 5, 8]);
});
test('12 partial age lists append rather than erase', () => {
  const { state } = parse('8t', { ...ageInput, childrenAges: [5, 5] });
  assert.deepEqual(state.childrenAges, [5, 5, 8]);
});
test('13 age range asks for exact age', () => assert.match(parse('0-15 tuổi và 0-7 tuổi', ageInput).notice, /tuổi chính xác/));
test('14 age 15 is classified as adult', () => assert.match(parse('15 tuổi và 7 tuổi', ageInput).notice, /khách từ 15 tuổi/));
test('15 infant age can be given in months', () => {
  const { state } = parse('2 lớn 1 em bé 8 tháng', guests);
  assert.equal(state.children, 1); assert.deepEqual(state.childrenAges, [0]);
  assert.match(parse('bé sơ sinh 3 tuổi', ageInput).notice, /bao nhiêu tháng/);
});
test('16 unrelated exchange retains in-progress dates and children', async () => {
  const { ai, chat } = service();
  ai.modelReply = async () => ({ source: 'fixed', intent: 'ngoai_pham_vi', routing: 'scope_classifier', text: 'Câu đùa' });
  assert.deepEqual((await chat('Giải phương trình số học', ageInput)).state, ageInput);
});
test('17 controller keeps slots across 35 turns without client state and isolates accounts', async () => {
  const sessions = new ViviSessions({ get: () => 'redis://127.0.0.1:1' });
  try {
    const { ai } = service();
    const controller = new AIController(ai, sessions);
    const first = await controller.chat({ message: 'Tìm phòng 20-22/12/2098 2 người' });
    assert.ok(first.session_id);
    for (let index = 0; index < 35; index++) {
      const reply = await controller.chat({ session_id: first.session_id, message: 'Tìm phòng 2 lớn' });
      assert.equal(reply.session_id, first.session_id); assert.equal(reply.state.checkOut, '2098-12-22');
    }
    assert.equal((await sessions.open(first.session_id, 'Bearer other-user')).expired, true);
  } finally { sessions.onModuleDestroy(); }
});
test('18 expired session drops old state and issues a fresh ID', async () => {
  const sessions = new ViviSessions({ get: () => 'redis://127.0.0.1:1' });
  try {
    const first = await sessions.open();
    await sessions.save(first.id, { owner: 'anonymous', state: two });
    const saved = sessions.local.get(first.id);
    saved.expiresAt = Date.now() - 1;
    const reopened = await sessions.open(first.id);
    assert.ok(reopened.expired); assert.notEqual(reopened.id, first.id); assert.equal(reopened.value.state, undefined);
  } finally { sessions.onModuleDestroy(); }
});
test('19 email, phone and CCCD are masked without swallowing dates', () => {
  const original = 'guest@example.test, 0912 345 678, +84 912-345-678, 0123 4567 8901; 2026-12-20 2026-12-22';
  assert.equal(maskViviMessage(original), '[email ẩn], [SĐT ẩn], [SĐT ẩn], [CCCD ẩn]; 2026-12-20 2026-12-22');
});
test('20 valid slots override a low-confidence wrong intent', async () => {
  const { ai, chat } = service();
  ai.modelReply = async path => path === '/reply'
    ? { text: 'Ngoài chủ đề', source: 'fixed', routing: 'scope_classifier', intent: 'ngoai_pham_vi', confidence: 0.24 } : undefined;
  const reply = await chat('20-22/12, 2nl 1te 5t');
  assert.equal(reply.state.step, 'complete'); assert.equal(reply.results.params.checkIn, stay.checkIn);
});
test('21 unsupported model claim never points to nonexistent cards', async () => {
  const { ai, chat } = service();
  ai.modelReply = async () => ({ intent: 'khong_ro', text: 'Đã tìm thấy, xem các thẻ phòng bên dưới', scenario: 'show_baskets', source: 'model' });
  const reply = await chat('?');
  assert.doesNotMatch(reply.text, /thẻ phòng bên dưới/); assert.equal(reply.results, undefined);
});
test('22 room alternatives preserve prior slots and do not repeat the earlier options', async () => {
  const { chat, searches } = service();
  const initial = await chat('', two, 'retry');
  const next = await chat('Tìm phòng khác', initial.state, 'alternate');
  assert.deepEqual(next.results.baskets.map(option => option.id), ['4']);
  assert.equal(searches[1].checkIn, stay.checkIn); assert.equal(searches[1].adults, 2);
});
test('23 changing group asks only for the new guest details and retains the window', async () => {
  const { chat } = service();
  const initial = await chat('', two, 'retry');
  const next = await chat('tìm cho nhóm khách khác', initial.state);
  assert.equal(next.state.step, 'guests'); assert.equal(next.state.checkOut, stay.checkOut);
  assert.equal((await chat('3nl 0te', next.state)).results.params.adults, 3);
});
test('24 choose for me returns one live suggestion', async () => {
  const { chat } = service();
  const initial = await chat('', two, 'retry');
  const reply = await chat('Chọn giúp mình', initial.state);
  assert.equal(reply.results.baskets.length, 1);
});
test('25 cheaper options compare with earlier price under the same dates', async () => {
  const { chat, set } = service();
  const initial = await chat('', two, 'retry');
  set([basket(4, 600000), basket(5, 800000)]);
  assert.deepEqual((await chat('phòng rẻ hơn ko?', initial.state)).results.baskets.map(x => x.totalPrice), [600000]);
});
test('26 better options have an explicit measurable difference', async () => {
  const { chat } = service();
  const initial = await chat('', two, 'retry');
  const reply = await chat('phòng rộng hơn', initial.state);
  assert.equal(reply.results.baskets[0].alternative, 'Tổng diện tích lớn hơn 10 m²');
});
test('27 all preferences and choose-for-me use the offered places', () => {
  const offeredPlaces = ['bai-truoc', 'bach-dinh'];
  for (const message of ['thích hết', 'chọn giúp mình']) {
    assert.deepEqual(itineraryPreferences(message, { offeredPlaces }, now).preferredPlaces, offeredPlaces);
  }
  assert.equal(acceptsAllViviPlaces('khong thich het'), false);
});
test('28 30-child group gets a conditional estimate without losing dates', async () => {
  const { chat, set, searches } = service();
  set([basket(1, 5000000, 50, 3)]);
  const reply = await chat('2 lớn 30 bé đều 5 tuổi, tìm phòng 20-22/12');
  assert.match(reply.text, /15 người lớn/); assert.match(reply.text, /ít nhất 3 phòng/);
  assert.equal(reply.state.checkIn, stay.checkIn); assert.equal(reply.results, undefined);
  assert.equal(searches[0].adults, 15); assert.equal(searches[0].autoRooms, true);
});
