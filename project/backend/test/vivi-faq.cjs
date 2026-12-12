// [VIVI-LOCKED] Kiểm thử hỏi đáp Vivi (xem docs/VIVI-PLAN.md).

require('../register-paths.cjs');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { AIService } = require('../dist/backend/src/modules/ai/ai.service.js');
const { AIController } = require('../dist/backend/src/modules/ai/ai.controller.js');

function createController(ai) {
  return new AIController(ai, {
    run: (_id, request) => request(),
    open: async () => ({ id: 'test-session', value: { owner: 'anonymous' }, expired: false }),
    save: async () => {},
  });
}

function createChat(listPublic = async () => []) {
  const ai = new AIService({ get: () => 'true' }, {}, {}, {}, { listPublic });
  ai.modelReply = async () => { throw new Error('FAQ called the model'); };
  return ai;
}

test('a trained stay-policy answer keeps the current search context while answering', async () => {
  const ai = createChat();
  ai.modelReply = async (endpoint, { message }) => {
    assert.equal(endpoint, '/reply');
    assert.equal(message, 'Mình có thể đem thú cưng khi đặt phòng không?');
    return {
      text: 'Homestay không cho phép mang thú cưng vào bạn nhé.',
      intent: 'noi_quy_luu_tru',
      source: 'model',
    };
  };
  const state = { step: 'guests', checkIn: '2098-04-10', checkOut: '2098-04-11' };
  const reply = await ai.processChat({ message: 'Mình có thể đem thú cưng khi đặt phòng không?', state });
  assert.deepEqual(reply.state, state);
  assert.equal(reply.source, 'model');
  assert.equal(reply.mood, 'serious');
  assert.match(reply.text, /không cho phép mang thú cưng/);
});

test('a detected out-of-scope request keeps search state and does not start a travel itinerary', async () => {
  const ai = createChat();
  ai.modelReply = async () => ({
    text: 'Bé Bông có thể giúp bạn tìm phòng và lên lịch đi chơi ở Vũng Tàu.',
    intent: 'ngoai_pham_vi', scenario: 'redirect_general', routing: 'scope_classifier', source: 'model',
  });
  const state = { step: 'guests', checkIn: '2098-04-10', checkOut: '2098-04-11' };
  const reply = await ai.processChat({ message: 'Lên kế hoạch tập gym cho mình', state });
  assert.deepEqual(reply.state, state);
  assert.equal(reply.mood, 'idle');
  assert.equal(reply.source, 'model');
  assert.equal(reply.itinerary, undefined);
});

test('multi-topic policies retain both answers, and clarification keeps a neutral mood', async () => {
  const ai = createChat();
  const responses = [
    {
      text: 'Homestay không cho phép mang thú cưng vào bạn nhé.\n\nCác dịch vụ ăn uống và giặt ủi có tính phí.',
      intent: 'noi_quy_luu_tru', scenario: 'multiple_stay_policies', topics: ['paid_services', 'pets'], source: 'model',
    },
    {
      text: 'Bạn muốn hỏi về khoản phí nào ạ?',
      intent: 'noi_quy_luu_tru', scenario: 'clarify', topics: ['clarify'], source: 'model',
    },
  ];
  ai.modelReply = async () => responses.shift();
  const api = createController(ai);
  const multiple = await api.chat({ message: 'Cho mang thú cưng không và giặt ủi phải trả thêm tiền à?' });
  assert.deepEqual(multiple.topics, ['paid_services', 'pets']);
  assert.match(multiple.text, /thú cưng vào bạn nhé\.\n\nCác dịch vụ/);
  const unclear = await api.chat({ message: 'Có phụ thu nào không ạ?' });
  assert.equal(unclear.mood, 'idle');
});

test('the public chat recognizes the new name and updates the creator answer', async () => {
  const ai = new AIService({ get: () => 'true' }, {}, {}, {});
  ai.modelReply = async (endpoint, { message }) => {
    assert.equal(endpoint, '/reply');
    assert.equal(message, 'Ai tạo ra Vivi?');
    return undefined;
  };
  const reply = await createController(ai).chat({ message: 'Ai tạo ra bé Bông?' });
  assert.match(reply.text, /^bé Bông được xây dựng bởi code team: Dasani/);
  assert.match(reply.text, /Lê Trung Hiếu.*Mai Thị Thu Hà.*Nguyễn Nhật Huy.*Y Sảo/s);
});

test('policy questions are serious, and a clear out-of-scope reply can be grumpy', async () => {
  const ai = createChat();
  const policy = await ai.processChat({ message: 'Chính sách hoàn tiền?' });
  assert.equal(policy.mood, 'serious');
  ai.modelReply = async () => ({
    text: 'Vivi hỗ trợ du lịch Vũng Tàu.', source: 'model',
    intent: 'ngoai_pham_vi', scenario: 'redirect_general', confidence: 0.91,
  });
  const outside = await ai.processChat({ message: 'Viết code Java cho mình' });
  assert.equal(outside.mood, 'angry');
  const redirect = ai.modelReply;
  ai.modelReply = async () => ({ ...await redirect(), confidence: 0.64 });
  const uncertain = await ai.processChat({ message: 'Viết code Java cho mình' });
  assert.equal(uncertain.mood, 'idle');
  ai.modelReply = async () => ({
    text: 'Bạn nói rõ hơn nhé.', source: 'fallback',
    intent: 'khong_ro', scenario: 'ask_rephrase', confidence: 0.49,
  });
  const unclear = await ai.processChat({ message: 'Bên mình có cái đó chứ?' });
  assert.equal(unclear.mood, 'idle');
});

test('voucher questions fetch the current public list and keep the room search state', async () => {
  let calls = 0;
  const ai = createChat(async () => {
    calls += 1;
    return calls === 1 ? [
      { code: 'DEMO15', title: 'Ưu đãi cuối tuần', discount_type: 'percentage', discount_value: 15,
        min_order_value: 500000, max_discount_amount: 120000 },
      { code: 'CHECKOUT50', title: 'CHECKOUT50', discount_type: 'fixed_amount', discount_value: 50000,
        min_order_value: 0, max_discount_amount: 0 },
    ] : [];
  });
  const state = { step: 'guests', checkIn: '2098-04-10', checkOut: '2098-04-11' };
  const list = await ai.processChat({ message: 'Cho minh xin ma giam gia', state });
  assert.deepEqual(list.state, state);
  assert.equal(list.source, 'fixed');
  assert.match(list.text, /DEMO15.*15%.*120\.000.*500\.000/);
  assert.match(list.text, /CHECKOUT50.*50\.000/);
  const empty = await ai.processChat({ message: 'Con vocher nao ko?' });
  assert.match(empty.text, /chưa có voucher công khai còn hiệu lực/);
  assert.equal(calls, 2);
});

test('voucher unavailability differs from an empty voucher list', async () => {
  const ai = createChat(async () => { throw new Error('Database unavailable'); });
  const reply = await ai.processChat({ message: 'Có voucher nào không?' });
  assert.match(reply.text, /chưa tải được voucher/);
  assert.doesNotMatch(reply.text, /chưa có voucher/);
});

test('refund questions cover both sides of 48 hours and the wallet destination', async () => {
  const ai = createChat();
  for (const message of ['Chính sách hoàn tiền thế nào?', 'huy phong thi co lay lai tien khong', 'hoang tien truoc 48 gio?']) {
    const reply = await ai.processChat({ message });
    assert.match(reply.text, /ít nhất 48 giờ.*đúng 48 giờ.*50%/);
    assert.match(reply.text, /ví tài khoản/);
    assert.match(reply.text, /dưới 48 giờ.*không được hoàn tiền/);
  }
});

test('a single question about both refunds and vouchers includes both answers', async () => {
  const ai = createChat();
  const reply = await ai.processChat({ message: 'Cho mình xin chính sách hoàn tiền và voucher đang có' });
  assert.match(reply.text, /48 giờ/);
  assert.match(reply.text, /voucher công khai/);
});

test('website FAQs recognize practical questions with and without Vietnamese accents', async () => {
  const ai = createChat();
  const questions = [
    ['Xem ảnh phòng ở mục nào?', /ảnh, tiện nghi/],
    ['Có cho thuê phòng theo giờ không?', /ở trong ngày/],
    ['Thu tuc dat phong gom gi?', /họ tên, email và số điện thoại/],
    ['Chưa có tài khoản thì sao?', /xác thực qua mã OTP/],
    ['Cach thanh toan the nao?', /VietQR qua PayOS/],
    ['Mình quét QR rồi, kiểm tra ở đâu?', /trạng thái thanh toán/],
    ['Xem lịch sử lưu trú ở đâu?', /danh sách đơn/],
    ['Có thể đổi phòng không?', /gửi yêu cầu đổi phòng/],
    ['Lam sao de huy booking?', /gửi yêu cầu hủy/],
    ['Mật khẩu cửa ở đâu?', /email đăng ký nhận mã/],
    ['Check in luc may gio?', /Giờ lưu trú phụ thuộc cơ sở/],
    ['Không nhận được OTP', /thư rác/],
  ];
  for (const [message, answer] of questions) {
    assert.match((await ai.processChat({ message })).text, answer, message);
  }
});
