// ============================================================================
// [VIVI-LOCKED] Khu vực code thuộc về AI Vivi (xem docs/VIVI-PLAN.md).
// KHÔNG chỉnh sửa, xóa, tái sử dụng hoặc gọi tới phần này nếu không được yêu cầu
// thực hiện theo VIVI-PLAN.md.
// ============================================================================

import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { computeStayWindow } from '@shared/stay-window';
import { MAX_CHILDREN_PER_ADULT } from '@shared/occupancy';
import type { Basket } from '@shared/index';
import { BasketService } from '../rooms/basket.service';
import { RoomsService } from '../rooms/rooms.service';
import { VoucherService } from '../customer/voucher.service';
import { ViviChatDto, ViviSearchState } from './vivi.dto';
import { formatViviVouchers, viviFaqAnswer, VOUCHER_QUESTION } from './vivi-faq';
import { foldViviText, nextViviStep, updateViviSearch, viviBookingSlots } from './vivi-search';
import { ViviItineraryReply, ViviItineraryService } from './vivi-itinerary';
import { budgetRequest, formatVnd, planViviBudget, ViviBudgetEstimate } from './vivi-budget';
import { acceptsAllViviPlaces, invalidItineraryPreferences, itineraryPreferences } from './vivi-itinerary-preferences';
import { compareViviRooms, roomComparison, viviRoomOffer } from './vivi-room-comparison';
import { matchesRoomFeatures, roomFeatureRequest } from './vivi-room-features';

const CREATOR_REPLY = 'Vivi được xây dựng bởi code team: Dasani. Bao gồm 4 thành viên:\n\n'
  + '- Lê Trung Hiếu (leader)\n- Mai Thị Thu Hà\n- Nguyễn Nhật Huy\n- Y Sảo';
const ROOM_REPLIES = {
  ask_dates: 'Bạn dự định nhận phòng và trả phòng vào ngày nào ạ?',
  ask_guest_breakdown: 'Nhóm mình có bao nhiêu người lớn và bao nhiêu trẻ em ạ?',
  show_baskets: 'Vivi tìm thấy giỏ phòng phù hợp. Bạn xem các phương án bên dưới nhé.',
};

type RoomScenario = keyof typeof ROOM_REPLIES;
type ReplySource = 'model' | 'fallback' | 'fixed';
type PlainReply = { text: string; source: ReplySource; mood?: 'idle' | 'happy' | 'serious' | 'angry' };
type ModelReply = PlainReply & { intent?: string; scenario?: string; confidence?: number; routing?: string; followup?: string };
type SearchParams = {
  branchId: number; checkIn: string; checkOut: string; adults: number; children: number;
  childrenAges: number[]; rooms: number; stayType: NonNullable<ViviSearchState['stayType']>; autoRooms: boolean;
};
type RoomResults = {
  params: SearchParams;
  count: number;
  baskets: Array<{
    id: string; apartmentName?: string; totalPrice: number; totalRooms: number;
    rooms: Array<{ name: string; quantity: number; roomTypeId?: number }>; alternative?: string;
    apartmentId?: number;
    budget?: ViviBudgetEstimate;
    itinerary?: ViviItineraryReply['itinerary'];
  }>;
};
export type ChatReply = PlainReply & ViviItineraryReply & {
  session_id?: string;
  sessionExpired?: boolean;
  roomHistory?: RoomResults[];
  state?: ViviSearchState;
  choiceContext?: 'tourism';
  results?: RoomResults;
  bookingSearch?: SearchParams;
  roomVariants?: Awaited<ReturnType<BasketService['getAvailableRoomVariants']>>;
  retry?: boolean;
};

const fixed = (text: string, mood?: PlainReply['mood']): PlainReply => ({ text, source: 'fixed', mood });
const formatDate = (date: string) => date.split('-').reverse().join('/');
const asksBookingHelp = (text: string) => /\b(?:dat(?:\s+phong)?|book(?:\s+phong)?|giu phong|thanh toan)(?:\s+luon)?\s+(?:giup|dum|gium|ho|thay|cho (?:toi|minh|em))\b/.test(text)
  || /\b(?:tu dong|thay mat)\s+(?:dat phong|giu phong|thanh toan)\b/.test(text);
const dateAgreement = /^(?:co|ok(?:ay)?|oke|dong y|xac nhan(?: ngay)?|chot|vang|da|u|uh|duoc|dung(?:\s+(?:roi|vay|the|a))?|chinh xac)(?:\s+(?:a|nhe|nha|roi|luon|duoc|ban|em|bong|vivi))*[.!\s]*$/;

function searchParams(state: ViviSearchState): SearchParams {
  return { branchId: state.branchId || 0, checkIn: state.checkIn, checkOut: state.checkOut, adults: state.adults,
    children: state.children, childrenAges: state.childrenAges || [], rooms: state.rooms ?? 1,
    stayType: state.stayType || 'fullday', autoRooms: state.rooms === undefined };
}

@Injectable()
export class AIService {
  private readonly logger = new Logger(AIService.name);
  constructor(
    private readonly config: ConfigService,
    private readonly baskets: BasketService,
    private readonly rooms: RoomsService,
    private readonly itinerary: ViviItineraryService,
    private readonly vouchers: VoucherService,
  ) {}

  enabled(): boolean {
    return this.config.get<string>('VIVI_ENABLED') === 'true';
  }

  async processChat(input: ViviChatDto, authorization?: string, now = new Date(), latestRooms?: RoomResults): Promise<ChatReply> {
    if (!this.enabled()) throw new NotFoundException();
    const message = input.message?.trim() || '';
    if (!message && !input.action) throw new BadRequestException('Bạn cần nhập một câu hỏi.');
    const normalized = foldViviText(message);
    let state = input.action === 'start' ? undefined : input.state;
    const previousState = state;
    const confirmedDates = input.action === 'confirm_dates' || (state?.step === 'confirm_dates' && dateAgreement.test(normalized));
    const slots = viviBookingSlots(normalized);
    const typedSearch = /\b(?:tim|dat|con|thue|book|xem|hoi|can|kiem tra)\s+(?:[a-z0-9]+\s+){0,3}(?:phong+|pong|phog)\b/.test(normalized);
    const newGroup = Boolean(state?.checkIn && /\b(?:nhom khach khac|nhom khac|doan khac|doi nhom khach)\b/.test(normalized));
    const alternate = Boolean(state?.checkIn && !newGroup && (input.action === 'alternate' || /\b(?:nhom phong khac|gio phong khac|phuong an khac|phong khac)\b/.test(normalized)));
    const choose = Boolean(state?.roomOffers?.length && /\bchon giup (?:minh|toi|em)\b/.test(normalized));
    const bookingEvidence = typedSearch || newGroup || alternate || choose || (slots.dates && slots.guests)
      || Boolean(state && (slots.dates || slots.guests));
    const itineraryWords = /\b(?:len (?:lich|plan|ke hoach)|lap (?:lich|plan|ke hoach)|xep lich|lich trinh|plan di choi)\b/.test(normalized);
    if (input.action === 'start_itinerary' || input.action === 'manual_itinerary') {
      return { ...await this.tripReply({ ...input, state }, authorization, now), state };
    }
    if (!input.action && asksBookingHelp(normalized)) {
      const ready = state && nextViviStep(state, now).state.step === 'ready';
      return { ...fixed('Vivi không thể đặt phòng hoặc thanh toán thay bạn. Bạn chọn giỏ phòng, bấm “Tiếp tục với giỏ này”, điền thông tin khách rồi xác nhận và thanh toán trên website.'),
        bookingSearch: ready ? searchParams(state) : undefined, state };
    }
    const feature = !input.action && state?.step === 'complete' && roomFeatureRequest(normalized);
    if (feature) return this.roomFeatureReply(state, feature, latestRooms, now);
    if (!input.action && input.choiceContext === 'tourism' && acceptsAllViviPlaces(normalized)) {
      const catalog = await this.modelReply('/reply', { message: 'Liệt kê toàn bộ các điểm tham quan ở Vũng Tàu' });
      return { ...(catalog?.scenario === 'tourism_list' ? catalog
        : fixed('Bé Bông chưa tải được danh mục địa điểm. Bạn thử hỏi lại sau nhé.')), state };
    }
    const budget = budgetRequest(normalized, state?.step === 'budget');
    const hasBudgetState = state?.budgetVnd !== undefined || state?.step === 'budget';
    const changingTripDates = /\b(?:doi|chuyen|thay|sua) (?:ngay|lich)\b/.test(normalized);
    const budgetFlow = input.action !== 'start' && (budget.requested
      || hasBudgetState && (state.step !== 'complete' || budget.adjustsBudget || changingTripDates || alternate || choose || input.action === 'retry'));
    if (!input.action && !itineraryWords && !budgetFlow) {
      const answer = viviFaqAnswer(normalized);
      if (VOUCHER_QUESTION.test(normalized)) {
        let voucherAnswer: string;
        try {
          voucherAnswer = formatViviVouchers(await this.vouchers.listPublic());
        } catch {
          voucherAnswer = 'Vivi chưa tải được voucher. Bạn có thể thử hỏi lại hoặc mở mục Voucher trên website.';
        }
        return { ...fixed([answer?.answer, voucherAnswer].filter(Boolean).join('\n\n'),
          answer?.serious ? 'serious' : undefined), state };
      }
      if (answer) return { ...fixed(answer.answer, answer.serious ? 'serious' : undefined), state };
    }

    const model = input.action || confirmedDates || !message || budgetFlow ? undefined : await this.modelReply('/reply', { message });
    const comparison = !itineraryWords && state?.step === 'complete' && state.roomOffers?.length
      ? roomComparison(normalized, model?.followup) : undefined;
    const guestEntry = state && ['guests', 'ages'].includes(state.step)
      && (/^(?:\d|mot\b|hai\b|ba\b)/.test(normalized) || /\b(?:nl|nguoi lon|khong co tre|ko co be)\b/.test(normalized)
        || model?.followup === 'guest_counts' || model?.followup === 'child_ages');
    this.logger.debug(JSON.stringify({ event: 'vivi_routing', intent: model?.intent, confidence: model?.confidence,
      routing: model?.routing, step: state?.step, slots, bookingEvidence }));
    if (model?.intent === 'noi_quy_luu_tru') {
      return { ...model, mood: model.scenario === 'clarify' ? 'idle' : 'serious', state };
    }
    if (!bookingEvidence && !comparison && !guestEntry && model?.intent === 'ngoai_pham_vi' && model.routing === 'scope_classifier') {
      return { ...model, mood: model.mood ?? 'idle', state };
    }
    if (!bookingEvidence && !comparison && !guestEntry && model?.routing === 'tourism_catalog') {
      return { ...model, choiceContext: model.scenario === 'tourism_list' ? 'tourism' : undefined, state };
    }
    if (!bookingEvidence && !comparison && !guestEntry && !itineraryWords && model?.scenario === 'ask_travel_interest') {
      return { ...model, choiceContext: 'tourism', state };
    }
    if (!input.action && itineraryWords && !budgetFlow) {
      return { ...await this.tripReply({ ...input, state }, authorization, now), state };
    }
    const creatorCue = /\b(?:tao|lam ra|lam nen|xay dung|lap trinh|phat trien|tac gia|thanh vien|leader|truong nhom|code)\b/.test(normalized);
    if (!budgetFlow && creatorCue && (model?.intent === 'nguoi_tao' || /\b(?:ai|team|dasani|thanh vien|tac gia|truong nhom)\b/.test(normalized))) {
      return { ...fixed(CREATOR_REPLY), state };
    }
    if (!bookingEvidence && model?.intent === 'lap_lich_trinh' && (!state || state.step === 'complete')) {
      return { ...await this.tripReply({ ...input, state }, authorization, now), state };
    }

    const search = comparison || budgetFlow || ['start', 'confirm_dates', 'retry'].includes(input.action)
      || (state && state.step !== 'complete') || bookingEvidence || model?.intent === 'tim_phong';
    if (!search) {
      const mood = model?.intent === 'ngoai_pham_vi' && model.scenario === 'redirect_general'
        && typeof model.confidence === 'number' && model.confidence >= 0.7 ? 'angry'
        : !model || model.scenario === 'ask_rephrase' || model.scenario === 'redirect_general' ? 'idle' : undefined;
      return { ...(model && model.scenario !== 'show_baskets' && !['nguoi_tao', 'xem_pin'].includes(model.intent) ? model : {
        text: 'Vivi đang tạm thời không xử lý được câu hỏi. Bạn có thể chọn Tìm phòng bên dưới.',
        source: 'fallback' as const,
      }), mood: model?.mood ?? mood, state };
    }
    if (!state) state = { step: 'dates' };
    else if (state.step === 'budget' || state.step === 'complete') state = { ...state, step: 'dates' };
    if (newGroup) state = { ...state, step: 'guests', adults: undefined, children: undefined,
      childrenAges: undefined, totalGuests: undefined, rooms: undefined, assumedNoChildren: undefined, roomOffers: undefined };

    if (budgetFlow) {
      if (budget.invalid) {
        return { ...fixed('Bạn nhập một mức ngân sách tổng bằng đồng, ví dụ 2 triệu hoặc 2.000.000đ nhé.', 'serious'),
          state: { ...state, step: 'budget', budgetVnd: undefined } };
      }
      state = { ...state, budgetVnd: budget.budgetVnd ?? state.budgetVnd };
      const preferences = itineraryPreferences(message, state.tripPreferences || {}, now);
      if (!/\b(?:chi (?:di|tham quan)|(?:sang|chieu|toi) (?:mai|nay))\b/.test(normalized)) {
        preferences.date = state.tripPreferences?.date;
      }
      const error = invalidItineraryPreferences(preferences);
      if (error) return { ...fixed(error, 'serious'), state };
      state.tripPreferences = preferences;
    }

    if (confirmedDates) {
      state = { ...state, step: 'dates' };
    } else if (message && input.action !== 'retry') {
      const updated = updateViviSearch(state, message, now);
      state = updated.state;
      if (updated.notice) return { ...fixed(updated.notice, 'serious'),
        state: budgetFlow && state.budgetVnd === undefined ? { ...state, step: 'budget' } : state };
    }

    if (budgetFlow) {
      if (state.adults === undefined && state.children === undefined && state.totalGuests === undefined
        && /\b(?:(?:toi|minh|em) (?:va|voi|cung) (?:nguoi yeu|ban trai|ban gai|vo|chong)|(?:hai|2) vo chong)\b/.test(normalized)) {
        state = { ...state, adults: 2, children: 0, totalGuests: 2 };
      }
      if (state.budgetVnd === undefined) {
        return { ...fixed('Bạn dự tính chi tổng cộng bao nhiêu cho tiền phòng, ăn uống và đi chơi? Ví dụ 2 triệu đồng.'),
          state: { ...state, step: 'budget' } };
      }
    }

    if (/\b(?:tat ca co so|moi co so|bat ky co so)\b/.test(normalized)) {
      state.branchId = 0;
    } else if (/\b(?:co so|chi nhanh|hai dang|thien mon|trien nui)\b/.test(normalized)) {
      try {
        const apartments = await this.rooms.getApartments();
        const branch = apartments.find(({ name }) => {
          const alias = foldViviText(name.split(':').pop().trim());
          return alias && ` ${normalized.replace(/[^a-z0-9 ]/g, ' ')} `.includes(` ${alias} `);
        });
        if (branch) state.branchId = branch.id;
      } catch {
        return { ...fixed('Vivi chưa tải được danh sách cơ sở. Bạn có thể thử lại hoặc tìm ở tất cả cơ sở.'), state };
      }
    }

    if (state.children >= 10 && state.adults && state.adults * MAX_CHILDREN_PER_ADULT < state.children) {
      const adults = Math.ceil(state.children / MAX_CHILDREN_PER_ADULT);
      const hypothetical = nextViviStep({ ...state, adults, rooms: undefined, totalGuests: undefined }, now).state;
      let rooms: number | undefined;
      if (hypothetical.step === 'ready' || hypothetical.step === 'ages') {
        try {
          const inventory = await this.baskets.getBasketsWithAvailability({ apartmentId: state.branchId || undefined,
            checkIn: state.checkIn, checkOut: state.checkOut, stayType: state.stayType || 'fullday', adults,
            children: state.children, rooms: 1, autoRooms: true });
          const available = inventory.baskets.filter(basket => !basket.relaxed || basket.relaxed.field === 'spare');
          if (available.length) rooms = Math.min(...available.map(basket => basket.totalRooms));
        } catch { this.logger.debug('Vivi group estimate inventory unavailable.'); }
      }
      return { ...fixed(`Với ${state.children} bé, đoàn cần ít nhất ${adults} người lớn đi kèm. ${rooms
        ? `Theo phòng đang trống, Vivi ước tính cần ít nhất ${rooms} phòng nếu đủ người lớn. ` : 'Vivi sẽ tính số phòng theo ngày và sức chứa khi có đủ thông tin. '
        }Bạn xác nhận lại số người lớn giúp Vivi nhé.`, 'serious'), state: { ...state, step: 'guests' } };
    }
    const validated = nextViviStep(state, now);
    state = validated.state;
    if (validated.notice) return { ...fixed(validated.notice, 'serious'), state };
    const assumption = state.assumedNoChildren && (!previousState?.assumedNoChildren || previousState.adults !== state.adults)
      ? `Bé Bông tạm tính ${state.adults} người lớn. Nếu có trẻ em, bạn có thể bổ sung. ` : '';
    if (state.step === 'confirm_dates') {
      return {
        ...fixed(`${assumption}Vivi hiểu là nhận phòng ${formatDate(state.checkIn)} và trả phòng ${formatDate(state.checkOut)}. Bạn xác nhận giúp mình nhé.`),
        state,
      };
    }
    if (state.step === 'dates') {
      if (budgetFlow && !state.checkIn && !state.checkOut) {
        return { ...fixed(`Vivi đã ghi nhận ngân sách ${formatVnd(state.budgetVnd)} cho cả chuyến. Bạn muốn nhận và trả phòng ngày nào?`), state };
      }
      if (state.checkIn) return { ...fixed(`${assumption}Bạn muốn trả phòng ngày nào? Vivi đã ghi nhận ngày nhận phòng ${formatDate(state.checkIn)}.`), state };
      if (state.checkOut) return { ...fixed(`${assumption}Bạn muốn nhận phòng ngày nào? Vivi đã ghi nhận ngày trả phòng ${formatDate(state.checkOut)}.`), state };
      const reply = await this.roomReply('ask_dates', message, model);
      return { ...reply, text: assumption + reply.text, state };
    }
    if (state.step === 'guests') {
      return { ...(state.children === undefined ? await this.roomReply('ask_guest_breakdown', message, model)
        : fixed('Nhóm mình có bao nhiêu người lớn ạ?')), state };
    }
    if (state.step === 'ages') {
      const missing = state.children - (state.childrenAges?.length ?? 0);
      const details = state.childrenAges?.length ? `Bé Bông đã ghi ${state.childrenAges.length} tuổi. ` : '';
      return { ...fixed(`${details}Bạn gửi tuổi của ${missing} bé${details ? ' còn thiếu' : ''} vào cùng một tin nhắn nhé. Ví dụ: 5, 7, 8 tuổi hoặc 2 bé 5 tuổi, 1 bé 8 tuổi.`), state };
    }

    const params = searchParams(state);
    try {
      const { baskets, maxAvailableRoomsAtOneBranch } = await this.baskets.getBasketsWithAvailability({
        apartmentId: params.branchId || undefined,
        checkIn: params.checkIn, checkOut: params.checkOut, stayType: params.stayType,
        adults: params.adults, children: params.children, rooms: params.rooms, autoRooms: params.autoRooms,
        ...(budgetFlow || comparison === 'room_cheaper' ? { sort: 'price_asc' as const } : {}),
      });
      const roomShortage = !params.autoRooms && params.rooms > maxAvailableRoomsAtOneBranch;
      let options = roomShortage ? [] : baskets.filter(option => option.relaxed?.field !== 'stayType');
      if (alternate || choose) {
        options = options.filter(option => !option.relaxed || option.relaxed.field === 'spare');
        if (alternate) options = options.filter(option => !previousState.roomOffers?.some(offer => offer.signature === viviRoomOffer(option).signature));
        if (!options.length) return { ...fixed('Vivi chưa tìm thấy phương án khác phù hợp với các điều kiện hiện tại.'), state: previousState };
        if (choose) options = options.slice(0, 1);
      }
      if (comparison) {
        const { reference, ranked } = compareViviRooms(options, previousState.roomOffers, comparison, normalized);
        if (!reference) return { ...fixed('Bạn chọn số thứ tự của một phương án đã hiển thị nhé.'), state: previousState };
        const description = comparison === 'room_cheaper' ? `rẻ hơn mức ${formatVnd(reference.price)}` : 'có ưu điểm rõ hơn phương án vừa so sánh';
        if (!ranked.length) return { ...fixed(`Bé Bông chưa tìm thấy phòng ${description} đáp ứng các điều kiện hiện tại. Bạn có thể thử đổi ngày hoặc cơ sở.`), state: previousState };
        if (state.budgetVnd) return this.budgetReply(params, state, ranked.map(({ basket }) => basket), now);
        const shown = ranked.slice(0, 3);
        return {
          ...fixed(`Bé Bông tìm được ${ranked.length} phương án ${description}.`),
          state: { ...state, step: 'complete', roomOffers: shown.map(({ basket }) => viviRoomOffer(basket)) },
          results: { params, count: ranked.length, baskets: shown.map(({ basket, reason }) => this.roomCard(basket, reason)) },
        };
      }
      if (budgetFlow && options.length) return this.budgetReply(params, state, options, now);
      let reply: PlainReply;
      if (maxAvailableRoomsAtOneBranch === 0) {
        reply = fixed('Hiện không còn phòng trống theo ngày và cơ sở bạn chọn. Bạn muốn đổi ngày hoặc xem cơ sở khác không?');
      } else if (roomShortage) {
        const scope = params.branchId ? 'cơ sở đã chọn chỉ còn' : 'cơ sở còn nhiều nhất có';
        reply = fixed(`Bạn cần ${params.rooms} phòng. Trong khoảng ngày này, ${scope} ${maxAvailableRoomsAtOneBranch} phòng trống. Bạn có thể đổi ngày, đổi cơ sở hoặc nhờ Vivi tự gợi ý số phòng.`);
      } else if (!options.length) {
        reply = fixed('Vẫn còn phòng trống, nhưng Vivi chưa tìm được giỏ phù hợp với số khách và số phòng đã chọn. Bạn có thể đổi ngày hoặc nhờ Vivi tự gợi ý số phòng.');
      } else if (options.every(option => option.relaxed)) {
        reply = fixed('Vivi tìm được phương án gần nhất. Bạn xem ghi chú điều chỉnh trên từng giỏ nhé.');
      } else {
        reply = alternate ? fixed('Vivi tìm được nhóm phòng khác cho cùng kỳ lưu trú. Bạn có thể so sánh với nhóm trước.')
          : choose ? fixed('Vivi chọn phương án ưu tiên độ phù hợp với nhóm và số phòng cần dùng.')
            : await this.roomReply('show_baskets', message);
      }
      const shown = options.slice(0, 3);
      return {
        ...reply, text: assumption + reply.text,
        state: { ...state, step: options.length ? 'complete' : 'ready', roomOffers: shown.map(viviRoomOffer) },
        results: {
          params, count: options.length,
          baskets: shown.map(option => this.roomCard(option)),
        },
      };
    } catch {
      return {
        text: 'Vivi chưa kiểm tra được tình trạng phòng. Bạn có thể thử lại hoặc dùng bộ lọc của website.',
        source: 'fallback', retry: true, state,
      };
    }
  }

  private async roomFeatureReply(state: ViviSearchState, feature: NonNullable<ReturnType<typeof roomFeatureRequest>>,
    latest: RoomResults | undefined, now: Date): Promise<ChatReply> {
    if (nextViviStep(state, now).state.step !== 'ready') {
      return { ...fixed('Bạn cập nhật ngày lưu trú để Vivi kiểm tra biến thể phòng đang trống nhé.'), state };
    }
    const params = searchParams(state);
    const chosen = latest && latest.params.checkIn === params.checkIn && latest.params.checkOut === params.checkOut
      && latest.params.branchId === params.branchId && latest.params.adults === params.adults && latest.params.children === params.children;
    if (feature.scoped && !chosen) return { ...fixed('Vivi chưa có giỏ phòng gần đây cho kỳ lưu trú này để đối chiếu.'), state };
    try {
      const inventory = await this.baskets.getAvailableRoomVariants({ ...params, apartmentId: params.branchId || undefined });
      const matches = inventory.filter(variant => matchesRoomFeatures(variant.features, feature.terms)
        && (!feature.scoped || latest.baskets.some(basket => (!basket.apartmentId || basket.apartmentId === variant.apartmentId)
          && basket.rooms.some(room => room.roomTypeId ? room.roomTypeId === variant.roomTypeId : room.name === variant.roomTypeName))));
      return { ...fixed(matches.length
        ? `Vivi tìm được ${matches.length} biến thể phòng trống có đặc điểm bạn hỏi trong kỳ lưu trú đã chọn.`
        : `Vivi không tìm thấy phòng trống có đặc điểm bạn hỏi ${feature.scoped ? 'trong các loại phòng của giỏ vừa xem' : 'trong kỳ lưu trú đã chọn'}.`),
        roomVariants: matches, state };
    } catch {
      return { ...fixed('Vivi chưa kiểm tra được đặc điểm phòng. Bạn gửi lại câu hỏi sau nhé.'), state };
    }
  }

  private roomCard(option: Basket, reason?: string): ChatReply['results']['baskets'][number] {
    return {
      id: option.id, apartmentId: option.apartmentId, apartmentName: option.apartmentName, totalRooms: option.totalRooms,
      totalPrice: option.totalPrice, alternative: [reason, option.relaxed?.note].filter(Boolean).join(' · ') || undefined,
      rooms: option.items.map(item => ({ name: item.roomTypeName, quantity: item.quantity, roomTypeId: item.roomTypeId })),
    };
  }

  private budgetReply(params: SearchParams, state: ViviSearchState, options: Basket[], now: Date): ChatReply {
    const window = computeStayWindow(params.checkIn, params.checkOut, params.stayType);
    const checkIn = new Date(window.startAt + '+07:00');
    const checkOut = new Date(window.endAt + '+07:00');
    const days = params.stayType === 'daytime' ? 1 : window.nightsOrDays + 1;
    let minimumVnd = Infinity;
    const qualified: Array<{ card: ChatReply['results']['baskets'][number]; offer: ReturnType<typeof viviRoomOffer> }> = [];
    for (const option of options) {
      // Those fallback quotes can change the requested dates, property or room count.
      if (option.relaxed && option.relaxed.field !== 'spare') continue;
      const { plan, minimumVnd: minimum } = planViviBudget({
        checkIn, checkOut, apartment: option.apartmentName, children: params.children,
      }, now, state.tripPreferences || {}, days, params.adults + params.children, option.totalPrice, state.budgetVnd);
      if (minimum !== undefined) minimumVnd = Math.min(minimumVnd, minimum);
      if (!plan) continue;
      qualified.push({ card: { ...this.roomCard(option), budget: plan.estimate, itinerary: plan.itinerary }, offer: viviRoomOffer(option) });
    }
    qualified.sort((a, b) => a.card.budget.totalVnd - b.card.budget.totalVnd);
    const text = qualified.length
      ? `Vivi tìm được ${qualified.length} phương án phòng kèm lịch đi chơi trong ngân sách ${formatVnd(state.budgetVnd)}. Bạn xem chi phí và lịch riêng của từng phương án nhé.`
      : Number.isFinite(minimumVnd)
        ? `Ngân sách ${formatVnd(state.budgetVnd)} chưa đủ cho các giỏ phòng và lịch đi chơi Vivi tìm được. Phương án thấp nhất ước tính ${formatVnd(minimumVnd)} (thiếu ${formatVnd(minimumVnd - state.budgetVnd)}). Bạn có thể đổi ngày hoặc điều chỉnh ngân sách.`
        : 'Vivi chưa tìm được phương án phòng đúng yêu cầu kèm một điểm tham quan có chi phí tham khảo trong khung giờ này. Bạn có thể đổi giờ hoặc ngày đi.';
    const shown = qualified.slice(0, 3);
    return {
      ...fixed(text, qualified.length ? undefined : 'serious'),
      state: { ...state, step: qualified.length ? 'complete' : 'ready', roomOffers: shown.map(({ offer }) => offer) },
      results: { params, count: qualified.length, baskets: shown.map(({ card }) => card) },
    };
  }

  private async tripReply(input: ViviChatDto, authorization: string | undefined, now: Date): Promise<ChatReply> {
    let result: ViviItineraryReply;
    try {
      result = await this.itinerary.plan(input, authorization, now);
    } catch {
      return {
        text: 'Vivi chưa tải được giờ lưu trú từ đơn. Bạn có thể nhập giờ bên dưới hoặc thử lại.',
        source: 'fallback', needsStay: true,
      };
    }
    const places = result.itinerary?.entries.slice(0, 2).map(entry => entry.name);
    const model = places?.length && !result.itinerary.unscheduledPlaces.length
      ? await this.modelReply('/itinerary-reply', { places }) : undefined;
    const itinerary = result.itinerary;
    if (!itinerary) return { ...result, source: 'fixed' };
    const choices = itinerary.availablePlaces.filter(place => !itinerary.preferences.excludedPlaces?.includes(place.id));
    const prompt = !itinerary.preferences.preferredPlaces?.length && choices.length > 1
      ? ` Bạn thích ghé điểm nào trong các lựa chọn ${choices.map(place => place.name).join(', ')}? Bạn có thể trả lời “thích hết”.` : '';
    return {
      ...result,
      text: (model?.text || result.text) + prompt,
      source: model?.source || (places?.length && !itinerary.unscheduledPlaces.length ? 'fallback' : 'fixed'),
      itinerary: { ...itinerary, preferences: { ...itinerary.preferences, offeredPlaces: choices.map(place => place.id) } },
    };
  }

  private async roomReply(scenario: RoomScenario, message: string, model?: ModelReply): Promise<PlainReply> {
    const answer = model?.scenario === scenario
      ? model : await this.modelReply('/room-reply', { message: message || 'Tìm phòng', scenario });
    return answer || { text: ROOM_REPLIES[scenario], source: 'fallback' };
  }

  private async modelReply(path: '/reply' | '/room-reply' | '/itinerary-reply',
    body: Record<string, string | string[]>,
  ): Promise<ModelReply | undefined> {
    const base = this.config.get<string>('VIVI_MODEL_URL', 'http://127.0.0.1:18082');
    try {
      const url = new URL(path, base);
      if (url.protocol !== 'http:' || !['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)) return undefined;
      const response = await fetch(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
        signal: AbortSignal.timeout(1500), redirect: 'error',
      });
      if (!response.ok) return undefined;
      const answer = await response.json() as ModelReply;
      if (typeof answer.text !== 'string' || !answer.text.trim() || answer.text.length > 1000
          || !['model', 'fallback', 'fixed'].includes(answer.source)) return undefined;
      return answer;
    } catch {
      return undefined;
    }
  }
}
