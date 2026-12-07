// ============================================================================
// [VIVI-LOCKED] Khu vực test thuộc về AI Vivi (xem docs/VIVI-PLAN.md).
// KHÔNG chỉnh sửa, xóa hoặc sử dụng nếu không làm theo VIVI-PLAN.md.
// ============================================================================

require('../register-paths.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { AIService } = require('../dist/backend/src/modules/ai/ai.service.js');
const { BasketService } = require('../dist/backend/src/modules/rooms/basket.service.js');
const { nextViviStep, updateViviSearch } = require('../dist/backend/src/modules/ai/vivi-search.js');

test('relative dates are computed at UTC+7 and require confirmation', () => {
  const now = new Date('2026-12-05T19:30:00Z'); // Sunday in Vũng Tàu
  const { state } = updateViviSearch({ step: 'dates' }, 'Cuối tuần này đi 4 người', now);
  assert.equal(state.checkIn, '2026-12-12');
  assert.equal(state.checkOut, '2026-12-13');
  assert.equal(state.totalGuests, 4);
  assert.equal(nextViviStep(state, now).state.step, 'confirm_dates');
});

test('a child count is never added to the list of ages', () => {
  const now = new Date('2026-12-07T00:00:00Z');
  const initial = { step: 'guests', checkIn: '2026-12-21', checkOut: '2026-12-22' };
  const { state } = updateViviSearch(initial, '2 người lớn và 2 bé, một bé 5 tuổi', now);
  assert.deepEqual(state.childrenAges, [5]);
  const waiting = nextViviStep(state, now).state;
  assert.equal(waiting.step, 'ages');
  const done = updateViviSearch(waiting, '5 và 8 tuổi', now).state;
  assert.deepEqual(done.childrenAges, [5, 8]);
  assert.equal(nextViviStep(done, now).state.step, 'ready');
});

test('the feature switch disables the chat route in the service', async () => {
  const ai = new AIService({ get: () => 'false' }, {}, {});
  await assert.rejects(ai.processChat({ message: 'Tìm phòng' }), error => error.getStatus() === 404);
});

test('a guest-count follow-up takes precedence over an unrelated model guess', async () => {
  const ai = new AIService({ get: () => 'true' }, {}, {});
  ai.modelReply = async path => path === '/reply'
    ? { intent: 'nguoi_tao', scenario: 'identify_creator', text: 'Dasani', source: 'fixed' }
    : undefined;
  const reply = await ai.processChat({
    message: '2 người lớn và 1 bé',
    state: { step: 'guests', checkIn: '2098-04-10', checkOut: '2098-04-11' },
  });
  assert.equal(reply.state.step, 'ages');
  assert.equal(reply.state.adults, 2);
  assert.equal(reply.state.children, 1);
  assert.match(reply.text, /tuổi/i);
});

test('an uncertain classifier can still start an explicit room request with a typo', async () => {
  const ai = new AIService({ get: () => 'true' }, {}, {});
  ai.modelReply = async path => path === '/reply'
    ? { intent: 'khong_ro', scenario: 'ask_rephrase', text: 'Bạn nói rõ hơn nhé.', source: 'model' }
    : undefined;
  const reply = await ai.processChat({ message: 'Bạn xem pòng trốg cho nhà mình với' });
  assert.equal(reply.state.step, 'dates');
  assert.match(reply.text, /ngày nào/i);
});

test('empty inventory differs from a search failure when the model is offline', async () => {
  const base = {
    step: 'ready', checkIn: '2098-04-10', checkOut: '2098-04-11',
    adults: 2, children: 1, childrenAges: [6], branchId: 3,
  };
  const ai = new AIService({ get: key => key === 'VIVI_ENABLED' ? 'true' : 'about:blank' }, {
    getBasketsWithAvailability: async criteria => {
      assert.equal(criteria.apartmentId, 3);
      assert.equal(criteria.autoRooms, true);
      return { baskets: [], maxAvailableRoomsAtOneBranch: 0 };
    },
  }, {});
  const empty = await ai.processChat({ action: 'retry', state: base });
  assert.equal(empty.state.step, 'ready');
  assert.deepEqual(empty.results.params.childrenAges, [6]);
  assert.equal(empty.results.count, 0);
  assert.match(empty.text, /không còn phòng trống/i);

  ai.baskets.getBasketsWithAvailability = async () => { throw new Error('database unavailable'); };
  const failed = await ai.processChat({ action: 'retry', state: base });
  assert.equal(failed.results, undefined);
  assert.equal(failed.retry, true);
  assert.equal(failed.state.step, 'ready');
  assert.match(failed.text, /chưa kiểm tra được/i);
});

test('availability counts match the largest single branch, not the property-wide total', async () => {
  const roomType = (roomTypeId, apartmentId, availableCount) => ({
    roomTypeId, apartmentId, availableCount, maxOccupancy: 2, basePrice: 300000, name: 'Phòng thử',
  });
  const baskets = new BasketService({}, {
    getAvailableRoomTypes: async () => [roomType(1, 1, 2), roomType(2, 1, 1), roomType(3, 2, 2)],
  });
  const criteria = { checkIn: '2098-04-10', checkOut: '2098-04-11', stayType: 'fullday',
    adults: 4, children: 0, rooms: 4 };
  const result = await baskets.getBasketsWithAvailability(criteria);
  assert.equal(result.maxAvailableRoomsAtOneBranch, 3);
  assert.deepEqual(result.baskets, []);
  assert.deepEqual(await baskets.getBaskets(criteria), []);
});

const edgeCases = fs.readFileSync(path.join(__dirname, '../../vivi/data/booking-edge-cases.jsonl'), 'utf8')
  .trim().split(/\r?\n/).map(line => JSON.parse(line));

for (const example of edgeCases) {
  test(`booking example: ${example.id}`, async () => {
    const now = new Date(example.now || '2026-12-07T10:00:00+07:00');
    let queries = 0;
    const ai = new AIService({ get: () => 'true' }, {
      getBasketsWithAvailability: async criteria => {
        queries++;
        assert.ok(example.available !== undefined, 'A rejected request must not query inventory');
        const offer = example.offerRooms && criteria.autoRooms
          ? [{ id: 'available', items: [], totalRooms: example.offerRooms, totalPrice: 500000 }]
          : [];
        return { baskets: offer, maxAvailableRoomsAtOneBranch: example.available };
      },
    }, {});
    ai.modelReply = async () => undefined;
    let reply;
    for (const message of example.messages) {
      reply = await ai.processChat({ message, state: reply?.state }, undefined, now);
    }
    assert.ok(reply.text.includes(example.target), reply.text);
    assert.equal(reply.state.step, example.step);
    assert.equal(queries, example.queries);
    if (example.stay) {
      for (const [key, value] of Object.entries(example.stay)) assert.equal(reply.state[key], value, key);
    }
    if (example.autoRooms) {
      assert.equal(reply.results.params.autoRooms, true);
      assert.equal(reply.results.baskets[0].totalRooms, example.offerRooms);
    } else if (example.step === 'ready' && example.available !== undefined) {
      assert.equal(reply.results.count, 0);
    } else {
      assert.equal(reply.results, undefined);
    }
  });
}
