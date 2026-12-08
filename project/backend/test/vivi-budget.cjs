require('../register-paths.cjs');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { AIService } = require('../dist/backend/src/modules/ai/ai.service.js');
const { budgetRequest, planViviBudget } = require('../dist/backend/src/modules/ai/vivi-budget.js');

const now = new Date('2026-12-08T10:00:00+07:00');
const question = 'Tôi và người yêu còn 2 triệu VND trong tài khoảng, lên kế hoạch đi chơi cho tôi.';
const quote = (id, totalPrice, extra = {}) => ({
  id, totalPrice, totalRooms: 1, apartmentId: 2, apartmentName: 'Đồi Bông Gòn',
  items: [{ roomTypeName: 'Phòng đôi', quantity: 1 }], ...extra,
});

function budgetService(options = []) {
  const searches = [];
  const ai = new AIService({ get: () => 'true' }, {
    getBasketsWithAvailability: async criteria => {
      searches.push(criteria);
      return { baskets: options, maxAvailableRoomsAtOneBranch: options.length ? 1 : 0 };
    },
  }, {});
  ai.modelReply = async () => undefined;
  return { ai, searches };
}

test('accepts common Vietnamese budget amounts and rejects ambiguous ones', () => {
  for (const [text, expected] of [
    ['2 trieu vnd', 2000000], ['2,5 trieu', 2500000], ['2.000.000d', 2000000],
    ['500k', 500000], ['hai trieu', 2000000], ['ngan sach 2.000.000', 2000000],
  ]) {
    assert.equal(budgetRequest(text, false).budgetVnd, expected, text);
  }
  assert.equal(budgetRequest('2000000', true).budgetVnd, 2000000);
  assert.equal(budgetRequest('0 dong', false).invalid, true);
  assert.equal(budgetRequest('-2 trieu', false).invalid, true);
  assert.equal(budgetRequest('1 trieu hoac 2 trieu', false).invalid, true);
  assert.equal(budgetRequest('ve bach dinh 15000d ha', false).adjustsBudget, false);
});

test('the requested couple scenario keeps the budget across turns and quotes only affordable full trips', async () => {
  const { ai, searches } = budgetService([
    quote('expensive', 1800000), quote('good', 1120000),
    quote('date-shift', 100000, { relaxed: { field: 'date', note: 'Other dates' } }),
  ]);
  const first = await ai.processChat({ message: question }, undefined, now);
  assert.equal(first.state.budgetVnd, 2000000);
  assert.equal(first.state.adults, 2);
  assert.equal(first.state.children, 0);
  assert.equal(first.state.step, 'dates');
  assert.equal(searches.length, 0);

  const result = await ai.processChat({ message: '21/12 đến 22/12', state: first.state }, undefined, now);
  assert.equal(searches.length, 1);
  assert.equal(searches[0].sort, 'price_asc');
  assert.equal(searches[0].adults, 2);
  assert.equal(result.state.step, 'complete');
  assert.equal(result.results.count, 1);
  const [basket] = result.results.baskets;
  assert.equal(basket.id, 'good');
  assert.equal(basket.budget.roomVnd, 1120000);
  assert.equal(basket.budget.foodVnd, 400000);
  assert.ok(basket.itinerary.entries.length > 0);
  assert.equal(basket.itinerary.fromRoomQuote, true);
  assert.equal(basket.itinerary.checkIn, '2026-12-21T07:00:00.000Z');
  assert.equal(basket.itinerary.checkOut, '2026-12-22T05:00:00.000Z');
  const { roomVnd, foodVnd, transportVnd, ticketsVnd, totalVnd, remainingVnd } = basket.budget;
  assert.equal(totalVnd, roomVnd + foodVnd + transportVnd + ticketsVnd);
  assert.equal(remainingVnd, 2000000 - totalVnd);
  assert.ok(remainingVnd >= 0);
});

test('asks for an unspecified budget and lets the guest revise an unaffordable offer', async () => {
  const { ai } = budgetService([quote('room', 1800000)]);
  const missing = await ai.processChat({ message: 'Lên kế hoạch đi chơi theo ngân sách' }, undefined, now);
  assert.equal(missing.state.step, 'budget');
  const request = await ai.processChat({
    state: missing.state, message: '2 triệu, hai vợ chồng, 21/12 đến 22/12',
  }, undefined, now);
  assert.equal(request.results.count, 0);
  assert.match(request.text, /chưa đủ.*thiếu/);
  const revised = await ai.processChat({ state: request.state, message: 'Ngân sách tăng lên 3 triệu' }, undefined, now);
  assert.equal(revised.results.count, 1);
  assert.equal(revised.results.baskets[0].budget.limitVnd, 3000000);
});

test('a room shortage and invalid dates keep their normal validation', async () => {
  const { ai, searches } = budgetService();
  const first = await ai.processChat({ message: question }, undefined, now);
  const invalid = await ai.processChat({ state: first.state, message: '21/12 đến 20/12' }, undefined, now);
  assert.equal(invalid.state.step, 'dates');
  assert.equal(searches.length, 0);
  const empty = await ai.processChat({ state: first.state, message: '21/12 đến 22/12' }, undefined, now);
  assert.equal(empty.results.count, 0);
  assert.match(empty.text, /không còn phòng trống/);
});

test('uses published opening windows for paid stops and never schedules unknown ticket prices', () => {
  const stay = {
    checkIn: new Date('2026-12-21T07:00:00+07:00'),
    checkOut: new Date('2026-12-21T17:00:00+07:00'),
  };
  const desired = { preferredPlaces: ['bach-dinh', 'bai-sau'], from: '11:00', to: '16:00' };
  const { plan } = planViviBudget(stay, now, desired, 1, 2, 400000, 2000000);
  const paid = plan.itinerary.entries.find(stop => stop.placeId === 'bach-dinh');
  assert.equal(paid.estimatedTicketVnd, 30000);
  assert.ok(Date.parse(paid.start) >= Date.parse('2026-12-21T13:30:00+07:00'));
  assert.ok(Date.parse(paid.returnAt) <= Date.parse('2026-12-21T16:00:00+07:00'));
  assert.ok(!plan.itinerary.entries.some(stop => stop.placeId === 'bai-sau'));
  assert.ok(plan.itinerary.unscheduledPlaces.includes('Bãi Sau'));
});
