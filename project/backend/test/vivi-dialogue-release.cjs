// [VIVI-LOCKED] Transcript acceptance against the baseline or candidate CPU model server.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const dist = process.env.VIVI_RELEASE_DIST || path.join(__dirname, '../dist');
require('tsconfig-paths').register({ baseUrl: dist, paths: { '@shared/*': ['shared/*'] } });
const { AIService } = require(path.join(dist, 'backend/src/modules/ai/ai.service.js'));
const { ViviItineraryService } = require(path.join(dist, 'backend/src/modules/ai/vivi-itinerary.js'));
const { nextViviStep, updateViviSearch } = require(path.join(dist, 'backend/src/modules/ai/vivi-search.js'));

const now = new Date('2026-12-10T10:00:00+07:00');
const window = { checkIn: '2026-12-23', checkOut: '2026-12-24', branchId: 3 };
const inventoryParams = { ...window, adults: 2, children: 0, rooms: 1 };
const ageState = { ...window, step: 'ages', adults: 15, children: 30 };
const ready = { ...inventoryParams, step: 'ready' };
const placeCatalog = JSON.parse(fs.readFileSync(path.join(__dirname, '../../vivi/data/vung-tau-sources/places.json'), 'utf8'));
const modelUrl = process.env.VIVI_RELEASE_MODEL_URL || 'http://127.0.0.1:18084';
const modelConfig = { get: key => key === 'VIVI_ENABLED' ? 'true' : modelUrl };

function basket(id, roomTypeId, price, area, features = []) {
  return { id, apartmentId: 3, apartmentName: 'Chi nhánh thử', totalRooms: 1, totalCapacity: 2, totalPrice: price,
    items: [{ roomTypeId, quantity: 1, area, features: features.map(id => ({ id })), roomTypeName: id }] };
}

function fixtures() {
  let confirmed = [basket('Đang xem', 1, 900000, 25, [1]), basket('Giỏ thứ hai', 2, 1100000, 30, [1, 2]),
    basket('Lựa chọn khác', 3, 1150000, 20, [1])];
  const calls = [];
  const service = new AIService(modelConfig, { getBasketsWithAvailability: async criteria => {
    calls.push(criteria);
    return { baskets: confirmed, maxAvailableRoomsAtOneBranch: 4 };
  } }, {}, new ViviItineraryService({}, {}), {});
  const reply = (message, state, options = {}) => service.processChat({ message, state, ...options }, undefined, now);
  return { reply, calls, replace: options => { confirmed = options; } };
}

test('30 children can supply all ages in one grouped message', async () => {
  const { reply, calls } = fixtures();
  const prompt = await reply('15 người lớn và 30 trẻ em', { ...window, step: 'guests' });
  assert.match(prompt.text, /30 bé/);
  const answer = await reply('10 bé 5t, 12 bé 7t và 8 bé 10t', prompt.state);
  assert.equal(answer.state.step, 'complete');
  assert.deepEqual(answer.results.params.childrenAges, [...Array(10).fill(5), ...Array(12).fill(7), ...Array(8).fill(10)]);
  assert.equal(calls.length, 1);
});

test('splitting ages between messages keeps prior ages; a full correction replaces them', async () => {
  const { reply } = fixtures();
  const first = await reply('2 bé 6t', ageState);
  assert.deepEqual(first.state.childrenAges, [6, 6]);
  assert.match(first.text, /28 bé còn thiếu/);
  const second = await reply('8 bé 6 tuổi', first.state);
  assert.deepEqual(second.state.childrenAges, Array(10).fill(6));
  assert.match(second.text, /20 bé còn thiếu/);
  const correction = await reply('Nhập lại tuổi 30 bé 8 tuổi', second.state);
  assert.deepEqual(correction.results.params.childrenAges, Array(30).fill(8));
});

test('excess ages and invalid ages never result in an inventory search', async () => {
  const { reply, calls } = fixtures();
  for (const message of ['31 bé 6t', '10 bé 16 tuổi', '-1 tuổi']) {
    const response = await reply(message, ageState);
    assert.equal(response.state.step, 'ages', message);
    assert.equal(response.results, undefined, message);
  }
  assert.equal(calls.length, 0);
});

test('all known tourism places are grouped, unique and preserve a booking in progress', async () => {
  const { reply } = fixtures();
  const answer = await reply('Gom lại tất cả điểm tham quan ở Vũng Tàu mà bạn biết nhé', ageState);
  assert.deepEqual(answer.state, ageState);
  assert.match(answer.text, new RegExp(String(placeCatalog.length) + ' địa điểm'));
  assert.match(answer.text, /Văn hóa và lịch sử/);
  for (const place of placeCatalog) assert.equal(answer.text.split(place.name).length - 1, 1, place.name);
});

test('liking all tourism groups summarizes the catalog and keeps the earlier booking context', async () => {
  const { reply } = fixtures();
  const choices = await reply('Liệt kê các điểm tham quan ở Vũng Tàu', ageState);
  assert.equal(choices.choiceContext, 'tourism');
  const all = await reply('Mình thích hết', ageState, { choiceContext: choices.choiceContext });
  assert.match(all.text, new RegExp(String(placeCatalog.length) + ' địa điểm'));
  assert.deepEqual(all.state, ageState);
  for (const place of placeCatalog) assert.ok(all.text.includes(place.name));
});

test('zero children and an unstated split move straight to inventory', async () => {
  const { reply } = fixtures();
  const explicit = await reply('4 người, 0 có trẻ em', { ...window, step: 'guests' });
  assert.equal(explicit.results.params.children, 0);
  assert.equal(explicit.results.params.adults, 4);
  assert.doesNotMatch(explicit.text, /tạm tính/);
  const assumed = await reply('nhóm mình có 4 người', { ...window, step: 'guests' });
  assert.equal(assumed.results.params.children, 0);
  assert.match(assumed.text, /tạm tính 4 người lớn/);
  const former = await reply('giờ thành 5 người', { ...window, step: 'guests', adults: 3, children: 1, childrenAges: [7] });
  assert.equal(former.results.params.adults, 4);
  assert.deepEqual(former.results.params.childrenAges, [7]);
});

test('shorthand and spoken numbers retain only ages and quantities', async () => {
  const { reply } = fixtures();
  const shorthand = await reply('2nl 3te, 2b 5t + 1 bé 8t', { ...window, step: 'guests' });
  assert.equal(shorthand.results.params.adults, 2);
  assert.equal(shorthand.results.params.children, 3);
  assert.deepEqual(shorthand.results.params.childrenAges, [5, 5, 8]);
  const next = updateViviSearch({ ...window, step: 'ages', adults: 2, children: 2 }, 'cả hai đều 6 tuổi', now);
  assert.equal(nextViviStep(next.state, now).state.step, 'ready');
  assert.deepEqual(next.state.childrenAges, [6, 6]);
});

test('approved jokes vary while the unfinished booking remains available', async () => {
  const { reply } = fixtures();
  const text = new Set();
  const mood = new Set();
  for (const question of ['Giải giúp mình bài toán tích phân', 'Dạy mình cách viết code JavaScript',
    'Bé Bông biết công thức làm sinh tố không?', 'Giải giúp mình bài toán phân số', 'Luật chơi cờ vua thế nào?']) {
    const answer = await reply(question, ageState);
    assert.deepEqual(answer.state, ageState);
    assert.equal(answer.style, 'playful', question);
    text.add(answer.text);
    mood.add(answer.mood);
  }
  assert.ok(text.size >= 3);
  assert.ok(mood.size >= 2);
  const resumed = await reply('30 bé 8 tuổi', ageState);
  assert.equal(resumed.results.params.childrenAges.length, 30);
});

test('cheaper options are refreshed and use the cheapest displayed quote as a reference', async () => {
  const { reply, replace, calls } = fixtures();
  const shown = await reply('', ready, { action: 'retry' });
  replace([basket('Mới rẻ hơn', 4, 750000, 20), basket('Cùng giá', 6, 900000, 20),
    basket('Mắc hơn', 5, 950000, 30)]);
  const comparison = await reply('Có giỏ phòng nào mềm giá hơn không?', shown.state);
  assert.deepEqual(comparison.results.baskets.map(item => item.totalPrice), [750000]);
  assert.equal(calls[1].sort, 'price_asc');
  for (const key of ['checkIn', 'checkOut', 'adults', 'children', 'rooms']) assert.equal(calls[1][key], inventoryParams[key]);
  assert.equal(calls[1].apartmentId, 3);
});

test('an upgrade includes a measurable advantage; a stale search never promises a better quote', async () => {
  const { reply, replace } = fixtures();
  const shown = await reply('', ready, { action: 'retry' });
  replace([basket('Tên khác ở giỏ cũ', 1, 920000, 25, [1]),
    basket('Thêm diện tích', 7, 1350000, 45, [1, 2]), basket('Đắt hơn thôi', 8, 1650000, 25, [1])]);
  const better = await reply('Có phương án phòng tốt hơn không?', shown.state);
  assert.equal(better.results.count, 1);
  assert.match(better.results.baskets[0].alternative, /20 m²/);
  replace([]);
  const unavailable = await reply('Tìm cái nào rẻ hơn không?', better.state);
  assert.match(unavailable.text, /chưa tìm thấy phòng rẻ hơn/);
  assert.equal(unavailable.results, undefined);
});

test('accepting every itinerary suggestion retains both choices and the time constraints', async () => {
  const { reply } = fixtures();
  const stay = { checkIn: '2026-12-23T08:00', checkOut: '2026-12-24T18:00' };
  const options = { action: 'manual_itinerary', stay, preferences: { offeredPlaces: ['bai-truoc', 'bach-dinh'],
    from: '08:00', to: '17:00', stopsPerDay: 2 } };
  const answer = await reply('Cả hai đều thích', undefined, options);
  assert.deepEqual(answer.itinerary.preferences.preferredPlaces, ['bai-truoc', 'bach-dinh']);
  assert.deepEqual(answer.itinerary.entries.filter(entry => ['bai-truoc', 'bach-dinh'].includes(entry.placeId))
    .map(entry => entry.placeId).sort(), ['bach-dinh', 'bai-truoc']);
  assert.equal(answer.itinerary.preferences.stopsPerDay, 2);
  assert.equal(answer.itinerary.preferences.to, '17:00');
});
