// ============================================================================
// [VIVI-LOCKED] Khu vực code thuộc về AI Vivi (xem docs/VIVI-PLAN.md).
// KHÔNG chỉnh sửa, xóa, tái sử dụng hoặc gọi tới phần này nếu không được yêu cầu
// thực hiện theo VIVI-PLAN.md.
// ============================================================================

import { validateChildrenPerAdult } from '@shared/occupancy';
import { computeStayWindow } from '@shared/stay-window';
import { bangkokDateString, isBangkokDateOnly, parseBangkokDate } from '../../common/utils/bangkok-date';
import { ViviSearchState } from './vivi.dto';

const DAY = 86_400_000;
const DATE_TOKEN = /(?<![\d/])(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\/\d{1,2}(?:\/\d{4})?)(?![\d/])/g;
const CHECK_IN = /\b(?:check[ -]?in|nhan(?: phong)?|den phong|vao phong)(?: vao)?(?: ngay)?\s*[:=]?\s*$/;
const CHECK_OUT = /\b(?:check[ -]?out|tra(?: phong)?|roi phong)(?: vao)?(?: ngay)?\s*[:=]?\s*$/;
const PAST_CHECK_IN = 'Ngày nhận phòng đã qua. Bạn chọn ngày nhận từ hôm nay và ghi rõ năm nếu đặt sang năm nhé.';
const PAST_CHECK_OUT = 'Ngày trả phòng đã qua. Bạn chọn lại và ghi rõ năm nếu trả phòng sang năm nhé.';
const ROOM_LIMIT = 'Bạn chọn từ 1 đến 10 phòng, hoặc để Vivi tự gợi ý số phòng nhé.';
const NUMBER_WORDS = ['khong', 'mot', 'hai', 'ba', 'bon', 'nam', 'sau', 'bay', 'tam', 'chin', 'muoi'];
const NUMBER = `(\\d+|${NUMBER_WORDS.join('|')})`;

export function foldViviText(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd');
}

const asNumber = (value?: string) => value
  ? (/^\d+$/.test(value) ? Number(value) : NUMBER_WORDS.indexOf(value))
  : undefined;

function nextDate(day: string, offset: number): string {
  return bangkokDateString(new Date(parseBangkokDate(day).getTime() + offset * DAY));
}

function explicitDate(token: string, today: string): string | undefined {
  const [day, month, year] = token.includes('-') ? token.split('-').reverse() : token.split('/');
  const candidate = `${year || today.slice(0, 4)}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  return isBangkokDateOnly(candidate) ? candidate : undefined;
}

function relativeStart(text: string, today: string): string | undefined {
  if (/\bcuoi\s+tuan\b/.test(text)) {
    const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
    const saturday = (6 - weekday + 7) % 7;
    const nextWeek = /\btuan (?:sau|toi|ke)\b/.test(text);
    return nextDate(today, nextWeek && weekday !== 0 ? saturday + 7 : saturday);
  }
  if (/\bngay kia\b/.test(text)) return nextDate(today, 2);
  if (/\b(?:ngay )?mai\b/.test(text)) return nextDate(today, 1);
  if (/\b(?:hom nay|toi nay|chieu nay)\b/.test(text)) return today;
  return undefined;
}

export function updateViviSearch(state: ViviSearchState, message: string, now: Date): {
  state: ViviSearchState; notice?: string;
} {
  const next = { ...state };
  const folded = foldViviText(message);
  const today = bangkokDateString(now);
  const tokens = [...folded.matchAll(DATE_TOKEN)];
  const text = folded.replace(DATE_TOKEN, ' ');
  const relative = relativeStart(text, today);
  const pastRelative = !relative && /\b(?:hom qua|hom kia|tuan truoc|thang truoc|\d+ ngay truoc)\b/.test(text);
  const stay = /\b(?:trong ngay|theo gio|ban ngay)\b/.test(text) ? 'daytime'
    : /\b(?:qua dem|o dem)\b/.test(text) ? 'overnight'
      : /\b(?:qua ngay|theo ngay)\b/.test(text) ? 'fullday' : undefined;
  if (stay) next.stayType = stay;

  if (tokens.length > 0 || relative || pastRelative || next.step === 'dates' || next.step === 'confirm_dates') {
    if (tokens.length > 2) {
      return { state: next, notice: 'Bạn cho Vivi một cặp ngày nhận và trả phòng để kiểm tra nhé.' };
    }
    const dates = tokens.map(([token]) => explicitDate(token, today));
    const badDate = dates.findIndex(date => !date);
    if (badDate !== -1) {
      return { state: next, notice: `Ngày ${tokens[badDate][0]} không hợp lệ. Bạn nhập lại theo dạng ngày/tháng/năm nhé.` };
    }
    const roles = tokens.map((token, index) => {
      const previous = tokens[index - 1];
      const label = folded.slice(previous ? previous.index + previous[0].length : 0, token.index);
      return CHECK_IN.test(label) ? 'in' : CHECK_OUT.test(label) ? 'out' : undefined;
    });
    if (dates.length === 2) {
      if (roles[0] && roles[0] === roles[1]) {
        return { state: next, notice: 'Bạn ghi rõ một ngày nhận phòng và một ngày trả phòng nhé.' };
      }
      const [checkIn, checkOut] = roles[0] === 'out' || roles[1] === 'in' ? [dates[1], dates[0]] : dates;
      if (checkIn < today) return { state: next, notice: PAST_CHECK_IN };
      if (checkOut < today) return { state: next, notice: PAST_CHECK_OUT };
      next.checkIn = checkIn;
      next.checkOut = checkOut;
      next.step = 'dates';
    } else if (dates.length === 1) {
      if (roles[0] === 'out' || (!roles[0] && next.checkIn && !next.checkOut)) {
        if (dates[0] < today) return { state: next, notice: PAST_CHECK_OUT };
        next.checkOut = dates[0];
      } else {
        if (dates[0] < today) return { state: next, notice: PAST_CHECK_IN };
        if (!roles[0] || (next.checkIn && next.stayType === 'daytime')) next.checkOut = undefined;
        next.checkIn = dates[0];
      }
      next.step = 'dates';
    } else {
      const start = relative || next.checkIn;
      const nights = asNumber(text.match(new RegExp(`\\b${NUMBER}\\s+dem\\b`))?.[1]);
      if (pastRelative) {
        return { state: next, notice: PAST_CHECK_IN };
      }
      if (nights === 0) {
        return { state: next, notice: 'Bạn chọn ít nhất một đêm, hoặc chọn loại ở trong ngày nhé.' };
      }
      if (nights > 90) {
        return { state: next, notice: 'Mỗi lượt lưu trú tối đa 90 đêm. Bạn chọn số đêm ít hơn nhé.' };
      }
      if (start && (relative || nights !== undefined)) {
        const originalNights = state.checkIn && state.checkOut && state.stayType !== 'daytime'
          ? (parseBangkokDate(state.checkOut).getTime() - parseBangkokDate(state.checkIn).getTime()) / DAY
          : 1;
        next.checkIn = start;
        next.checkOut = nextDate(start, next.stayType === 'daytime' ? 0 : nights ?? (originalNights > 0 ? originalNights : 1));
        next.step = 'confirm_dates';
      }
    }
    if (next.stayType === 'daytime' && next.checkIn && !next.checkOut) next.checkOut = next.checkIn;
  }

  const adults = asNumber(text.match(new RegExp(`\\b${NUMBER}\\s+(?:nguoi lon|ng lon|lon)\\b`))?.[1]);
  const children = asNumber(text.match(new RegExp(`\\b${NUMBER}\\s+(?:tre(?: em)?|be)\\b`))?.[1]);
  const total = asNumber(text.match(new RegExp(`\\b${NUMBER}\\s+(?:nguoi|khach)\\b(?!\\s+lon)`))?.[1]);
  const roomAmount = text.match(new RegExp(`(?<![\\w,.+\\-])(-?\\d+(?:[.,]\\d+)?|${NUMBER_WORDS.join('|')})\\s+phong\\b`))?.[1];
  const rooms = roomAmount && /\d/.test(roomAmount) ? Number(roomAmount.replace(',', '.')) : asNumber(roomAmount);
  if ((total !== undefined && (total < 1 || total > 60)) || adults === 0 || adults > 30 || children > 30) {
    return { state: next, notice: 'Bạn chọn từ 1 đến 30 người lớn và tối đa 30 trẻ em cho mỗi lượt tìm phòng nhé.' };
  }
  if (total !== undefined && total > 0 && total <= 60) next.totalGuests = total;
  if (adults !== undefined) next.adults = adults;
  if (children !== undefined) next.children = children;
  if (/\bkhong (?:co )?(?:tre|be)\b/.test(text)) next.children = 0;
  if (rooms !== undefined && (!Number.isInteger(rooms) || rooms < 1 || rooms > 10)) {
    return { state: next, notice: ROOM_LIMIT };
  }
  if (rooms !== undefined) next.rooms = rooms;
  else if (/\b(?:tu goi y so phong|tu chon so phong|khong (?:co dinh|bat buoc) so phong)\b/.test(text)) delete next.rooms;

  if (next.children === 0 || next.children !== state.children) next.childrenAges = undefined;
  if (next.children) {
    const simpleList = /^\s*\d+(?:\s*(?:[,;]|\bva\b|\s)\s*\d+)*(?:\s+tuoi)?\s*[.!]?\s*$/.test(text);
    const ages = next.step === 'ages' && simpleList
      ? [...text.matchAll(/\b(\d+)\b/g)].map(match => Number(match[1]))
      : [...text.matchAll(/\b(\d+)\s*tuoi\b/g)].map(match => Number(match[1]));
    if (ages.some(age => age > 14)) {
      return { state: next, notice: 'Trong bộ lọc, khách từ 15 tuổi được tính là người lớn. Bạn điều chỉnh số người hoặc nhập lại tuổi của các bé dưới 15 nhé.' };
    }
    if (ages.length) next.childrenAges = ages;
  }

  return { state: next };
}

export function nextViviStep(state: ViviSearchState, now: Date): { state: ViviSearchState; notice?: string } {
  const next = { ...state };
  const today = bangkokDateString(now);
  const validIn = next.checkIn && isBangkokDateOnly(next.checkIn) && next.checkIn >= today;
  const validOut = next.checkOut && isBangkokDateOnly(next.checkOut) && next.checkOut >= today;
  if (!validIn || !validOut) {
    const notice = !validIn && next.checkIn && next.checkIn < today ? PAST_CHECK_IN
      : !validOut && next.checkOut && next.checkOut < today ? PAST_CHECK_OUT : undefined;
    if (!validIn) delete next.checkIn;
    if (!validOut || notice === PAST_CHECK_IN) delete next.checkOut;
    return { state: { ...next, step: 'dates' }, notice };
  }
  const window = computeStayWindow(next.checkIn, next.checkOut, next.stayType || 'fullday');
  if (new Date(`${window.endAt}+07:00`) <= now) {
    return { state: { ...next, step: 'dates', checkIn: undefined, checkOut: undefined },
      notice: 'Khung ở trong ngày đã kết thúc. Bạn chọn ngày khác để Vivi kiểm tra phòng nhé.' };
  }
  if (window.nightsOrDays > 90) {
    return { state: { ...next, step: 'dates', checkOut: undefined },
      notice: 'Mỗi lượt lưu trú tối đa 90 đêm. Bạn chọn ngày trả phòng sớm hơn nhé.' };
  }
  if ((next.stayType === 'daytime' && next.checkOut !== next.checkIn)
      || (next.stayType !== 'daytime' && next.checkOut <= next.checkIn)) {
    const notice = next.stayType === 'daytime'
      ? 'Lượt ở trong ngày dùng cùng ngày nhận và trả phòng.'
      : 'Bạn chọn ngày trả phòng sau ngày nhận nhé.';
    delete next.checkOut;
    return { state: { ...next, step: 'dates' }, notice };
  }
  if (next.step === 'confirm_dates') return { state: next };
  if (next.adults == null || next.children == null) return { state: { ...next, step: 'guests' } };
  const ratio = validateChildrenPerAdult(next.adults, next.children);
  if (!ratio.valid || next.adults > 30 || next.children > 30
      || (next.totalGuests !== undefined && next.adults + next.children !== next.totalGuests)) {
    const notice = !ratio.valid ? ratio.error
      : 'Bạn xác nhận lại số người lớn và trẻ em để Vivi tìm đúng cho cả nhóm nhé.';
    return { state: { ...next, step: 'guests', adults: undefined, children: undefined,
      totalGuests: undefined, childrenAges: undefined }, notice };
  }
  if (next.rooms !== undefined && (next.rooms < 1 || next.rooms > Math.min(10, next.adults))) {
    return { state: { ...next, step: 'guests', rooms: undefined },
      notice: 'Số phòng phải từ 1 đến 10 và mỗi phòng cần ít nhất một người lớn. Bạn có thể nhập lại số phòng hoặc để Vivi tự gợi ý.' };
  }
  if (next.children > 0 && next.childrenAges?.length !== next.children) {
    return { state: { ...next, step: 'ages' } };
  }
  return { state: { ...next, step: 'ready' } };
}
