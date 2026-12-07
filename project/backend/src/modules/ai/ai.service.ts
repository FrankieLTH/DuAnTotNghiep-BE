// ============================================================================
// [VIVI-LOCKED] Khu vực code thuộc về AI Vivi (xem docs/VIVI-PLAN.md).
// KHÔNG chỉnh sửa, xóa, tái sử dụng hoặc gọi tới phần này nếu không được yêu cầu
// thực hiện theo VIVI-PLAN.md.
// ============================================================================

import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BasketService } from '../rooms/basket.service';
import { RoomsService } from '../rooms/rooms.service';
import { VoucherService } from '../customer/voucher.service';
import { ViviChatDto, ViviSearchState } from './vivi.dto';
import { formatViviVouchers, viviFaqAnswer, VOUCHER_QUESTION } from './vivi-faq';
import { foldViviText, nextViviStep, updateViviSearch } from './vivi-search';
import { ViviItineraryReply, ViviItineraryService } from './vivi-itinerary';

const CREATOR_REPLY = 'Vivi được xây dựng bởi code team: Dasani. Bao gồm 4 thành viên:\n\n'
  + '- Lê Trung Hiếu (leader)\n- Mai Thị Thu Hà\n- Nguyễn Nhật Huy\n- Y Sảo';
const ROOM_REPLIES = {
  ask_dates: 'Bạn dự định nhận phòng và trả phòng vào ngày nào ạ?',
  ask_guest_breakdown: 'Nhóm mình có bao nhiêu người lớn và bao nhiêu trẻ em ạ?',
  ask_child_ages: 'Bạn cho Vivi biết tuổi từng bé vào ngày nhận phòng nhé.',
  show_baskets: 'Vivi tìm thấy giỏ phòng phù hợp. Bạn xem các phương án bên dưới nhé.',
};

type RoomScenario = keyof typeof ROOM_REPLIES;
type ReplySource = 'model' | 'fallback' | 'fixed';
type PlainReply = { text: string; source: ReplySource; mood?: 'idle' | 'serious' | 'angry' };
type ModelReply = PlainReply & { intent?: string; scenario?: string; confidence?: number };
type SearchParams = {
  branchId: number; checkIn: string; checkOut: string; adults: number; children: number;
  childrenAges: number[]; rooms: number; stayType: NonNullable<ViviSearchState['stayType']>; autoRooms: boolean;
};
export type ChatReply = PlainReply & ViviItineraryReply & {
  state?: ViviSearchState;
  results?: {
    params: SearchParams;
    count: number;
    baskets: Array<{
      id: string; apartmentName?: string; totalPrice: number; totalRooms: number;
      rooms: Array<{ name: string; quantity: number }>; alternative?: string;
    }>;
  };
  retry?: boolean;
};

const fixed = (text: string, mood?: PlainReply['mood']): PlainReply => ({ text, source: 'fixed', mood });
const formatDate = (date: string) => date.split('-').reverse().join('/');

@Injectable()
export class AIService {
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

  async processChat(input: ViviChatDto, authorization?: string, now = new Date()): Promise<ChatReply> {
    if (!this.enabled()) throw new NotFoundException();
    const message = input.message?.trim() || '';
    if (!message && !input.action) throw new BadRequestException('Bạn cần nhập một câu hỏi.');
    const normalized = foldViviText(message);
    let state = input.action === 'start' ? undefined : input.state;
    const itineraryWords = /\b(?:len (?:lich|plan|ke hoach)|lap (?:lich|plan|ke hoach)|xep lich|lich trinh|plan di choi)\b/.test(normalized);
    if (input.action === 'start_itinerary' || input.action === 'manual_itinerary' || (!input.action && itineraryWords)) {
      return { ...await this.tripReply(input, authorization), state };
    }
    if (!input.action) {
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

    const model = input.action || !message ? undefined : await this.modelReply('/reply', { message });
    const creatorCue = /\b(?:tao|lam ra|lam nen|xay dung|lap trinh|phat trien|tac gia|thanh vien|leader|truong nhom|code)\b/.test(normalized);
    if (creatorCue && (model?.intent === 'nguoi_tao' || /\b(?:ai|team|dasani|thanh vien|tac gia|truong nhom)\b/.test(normalized))) {
      return { ...fixed(CREATOR_REPLY), state };
    }
    const typedSearch = /\b(?:tim|dat|con|thue|book|xem|hoi|can|kiem tra)\s+(?:[a-z0-9]+\s+){0,3}(?:phong+|pong|phog)\b/.test(normalized);
    if (!typedSearch && model?.intent === 'lap_lich_trinh' && (!state || state.step === 'complete')) {
      return { ...await this.tripReply(input, authorization), state };
    }

    const search = ['start', 'confirm_dates', 'retry'].includes(input.action)
      || (state && state.step !== 'complete') || typedSearch || model?.intent === 'tim_phong';
    if (!search) {
      const mood = model?.intent === 'ngoai_pham_vi' && model.scenario === 'redirect_general'
        && typeof model.confidence === 'number' && model.confidence >= 0.7 ? 'angry'
        : !model || model.scenario === 'ask_rephrase' || model.scenario === 'redirect_general' ? 'idle' : undefined;
      return { ...(model && !['nguoi_tao', 'xem_pin'].includes(model.intent) ? model : {
        text: 'Vivi đang tạm thời không xử lý được câu hỏi. Bạn có thể chọn Tìm phòng bên dưới.',
        source: 'fallback' as const,
      }), mood, state };
    }
    if (!state || state.step === 'complete') state = { step: 'dates' };

    if (input.action === 'confirm_dates' || (state.step === 'confirm_dates'
      && /^(?:ok(?:ay)?|dung(?: roi)?|dong y|xac nhan|chot|vang|da)[.!\s]*$/.test(normalized))) {
      state = { ...state, step: 'dates' };
    } else if (message && input.action !== 'retry') {
      const updated = updateViviSearch(state, message, now);
      state = updated.state;
      if (updated.notice) return { ...fixed(updated.notice, 'serious'), state };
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

    const validated = nextViviStep(state, now);
    state = validated.state;
    if (validated.notice) return { ...fixed(validated.notice, 'serious'), state };
    if (state.step === 'confirm_dates') {
      return {
        ...fixed(`Vivi hiểu là nhận phòng ${formatDate(state.checkIn)} và trả phòng ${formatDate(state.checkOut)}. Bạn xác nhận giúp mình nhé.`),
        state,
      };
    }
    if (state.step === 'dates') {
      if (state.checkIn) return { ...fixed(`Bạn muốn trả phòng ngày nào? Vivi đã ghi nhận ngày nhận phòng ${formatDate(state.checkIn)}.`), state };
      if (state.checkOut) return { ...fixed(`Bạn muốn nhận phòng ngày nào? Vivi đã ghi nhận ngày trả phòng ${formatDate(state.checkOut)}.`), state };
      return { ...await this.roomReply('ask_dates', message, model), state };
    }
    if (state.step === 'guests') return { ...await this.roomReply('ask_guest_breakdown', message, model), state };
    if (state.step === 'ages') return { ...await this.roomReply('ask_child_ages', message), state };

    const params: SearchParams = {
      branchId: state.branchId || 0,
      checkIn: state.checkIn,
      checkOut: state.checkOut,
      adults: state.adults,
      children: state.children,
      childrenAges: state.childrenAges || [],
      rooms: state.rooms ?? 1,
      stayType: state.stayType || 'fullday',
      autoRooms: state.rooms === undefined,
    };
    try {
      const { baskets, maxAvailableRoomsAtOneBranch } = await this.baskets.getBasketsWithAvailability({
        apartmentId: params.branchId || undefined,
        checkIn: params.checkIn, checkOut: params.checkOut, stayType: params.stayType,
        adults: params.adults, children: params.children, rooms: params.rooms, autoRooms: params.autoRooms,
      });
      const roomShortage = !params.autoRooms && params.rooms > maxAvailableRoomsAtOneBranch;
      const options = roomShortage ? [] : baskets.filter(option => option.relaxed?.field !== 'stayType');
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
        reply = await this.roomReply('show_baskets', message);
      }
      return {
        ...reply, state: { ...state, step: options.length ? 'complete' : 'ready' },
        results: {
          params, count: options.length,
          baskets: options.slice(0, 3).map(option => ({
            id: option.id, apartmentName: option.apartmentName, totalRooms: option.totalRooms,
            totalPrice: option.totalPrice, alternative: option.relaxed?.note,
            rooms: option.items.map(item => ({ name: item.roomTypeName, quantity: item.quantity })),
          })),
        },
      };
    } catch {
      return {
        text: 'Vivi chưa kiểm tra được tình trạng phòng. Bạn có thể thử lại hoặc dùng bộ lọc của website.',
        source: 'fallback', retry: true, state,
      };
    }
  }

  private async tripReply(input: ViviChatDto, authorization?: string): Promise<ChatReply> {
    let result: ViviItineraryReply;
    try {
      result = await this.itinerary.plan(input, authorization);
    } catch {
      return {
        text: 'Vivi chưa tải được giờ lưu trú từ đơn. Bạn có thể nhập giờ bên dưới hoặc thử lại.',
        source: 'fallback', needsStay: true,
      };
    }
    const places = result.itinerary?.entries.slice(0, 2).map(entry => entry.name);
    if (!places?.length || result.itinerary?.unscheduledPlaces.length) return { ...result, source: 'fixed' };
    const model = await this.modelReply('/itinerary-reply', { places });
    return { ...result, text: model?.text || result.text, source: model?.source || 'fallback' };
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
