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
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd')
    .replace(/[–—−]/g, '-').replace(/\b(?:hok|hong|khum|ko|k)\b/g, 'khong')
    .replace(/\b(?:dc|duocj)\b/g, 'duoc');
}

function normalizeDates(text: string): string {
  return text
    .replace(/(?<![\d/-])\b(\d{1,2})\s*-\s*(\d{1,2})\/(\d{1,2})(\/\d{4})?(?![\d/])/g,
      (_match, from, to, month, year) => `${from}/${month}${year || ''} - ${to}/${month}${year || ''}`)
    .replace(/\b(\d{1,2})\s+thang\s+(\d{1,2})(?:\s+nam\s+(\d{4}))?\b/g,
      (_match, day, month, year) => `${day}/${month}${year ? '/' + year : ''}`);
}

const asNumber = (value?: string) => value
  ? (/^\d+$/.test(value) ? Number(value) : NUMBER_WORDS.indexOf(value))
  : undefined;

const AGE_UNIT = '(?:tuoi|t|thang)';
const CHILD = '(?:tre(?:\\s+(?:em|nho))?|em\\s+be|be(?:\\s+so\\s+sinh)?|so\\s+sinh|baby|babies|kid(?:s)?|te|nho|b)';
const ADULT = '(?:nguoi\\s+lon|ng\\s+lon|nl|lon)';
const NO_CHILDREN = new RegExp(`\\b(?:(?:khong|0)\\s+(?:co\\s+)?${CHILD}|(?:toan|chi(?:\\s+co)?)\\s+${ADULT})\\b`);
const AGE_CORRECTION = /\b(?:sua|doi|nhap lai|cap nhat)\s+(?:danh sach\s+)?tuoi\b/;

function ageValue(value: string, unit: string | undefined): number {
  const number = asNumber(value);
  return unit === 'thang' ? Math.floor(number / 12) : number;
}

function updateGuestCounts(next: ViviSearchState, state: ViviSearchState, text: string): string | undefined {
  const grouped = new RegExp(`(?<![-\\d])\\b${NUMBER}\\s*${CHILD}\\s*(?:(?:deu|cung)\\s+)?${NUMBER}\\s*${AGE_UNIT}\\b`, 'g');
  const sameAge = new RegExp(`\\bca\\s+${NUMBER}\\s+(?:deu|cung)\\s+${NUMBER}\\s*${AGE_UNIT}\\b`, 'g');
  const ageGroups = [...text.matchAll(grouped), ...text.matchAll(sameAge)];
  const counts = text.replace(grouped, ' ').replace(sameAge, ' ');
  const standaloneAge = new RegExp(`\\b${CHILD}\\s+(?:duoc\\s+)?${NUMBER}\\s*${AGE_UNIT}\\b`, 'g');
  const describedChildren = [...counts.matchAll(standaloneAge)].length;
  const adults = asNumber(counts.match(new RegExp(`\\b${NUMBER}\\s*${ADULT}\\b`))?.[1]);
  const total = asNumber(counts.match(new RegExp(`\\b${NUMBER}\\s+(?:nguoi|khach)\\b(?!\\s+lon)`))?.[1]);
  const noChildren = NO_CHILDREN.test(text);
  const children = noChildren ? 0 : asNumber(counts.match(new RegExp(`\\b${NUMBER}\\s*${CHILD}\\b`))?.[1])
    ?? ((ageGroups.length || describedChildren) && state.step !== 'ages' && (state.children === undefined || state.assumedNoChildren)
      ? ageGroups.reduce((sum, match) => sum + asNumber(match[1]), describedChildren)
      : undefined);
  if ((total !== undefined && (total < 1 || total > 60)) || adults === 0 || adults > 30 || children > 30) {
    return 'Bạn chọn từ 1 đến 30 người lớn và tối đa 30 trẻ em cho mỗi lượt tìm phòng nhé.';
  }

  if (total !== undefined) next.totalGuests = total;
  else if (adults !== undefined && children !== undefined && next.totalGuests !== undefined) next.totalGuests = adults + children;
  if (children !== undefined) next.children = children;
  if (adults !== undefined) next.adults = adults;
  else if (next.totalGuests !== undefined && (total !== undefined || children !== undefined)) {
    next.adults = next.totalGuests - (next.children ?? 0);
  }
  if (next.adults !== undefined && next.children === undefined) {
    if (total !== undefined && adults !== undefined && total > adults) {
      next.children = total - adults;
    } else if (total !== undefined || adults !== undefined) {
      next.children = 0;
      next.assumedNoChildren = true;
    }
  }
  if (children !== undefined || state.children !== undefined && !state.assumedNoChildren) delete next.assumedNoChildren;

  if (next.children === 0 || next.children !== state.children) delete next.childrenAges;
  if (!next.children) return;

  if (/\b\d+\s*-\s*\d+\s*(?:tuoi|thang|t)\b/.test(text)) {
    return 'Bạn cho Vivi tuổi chính xác của từng bé, ví dụ 5 và 7 tuổi. Khách từ 15 tuổi được tính là người lớn.';
  }
  if (/\bso sinh\s+\d+\s*(?:tuoi|t)\b/.test(text)) {
    return 'Bạn ghi rõ bé sơ sinh bao nhiêu tháng, hoặc ghi “bé 3 tuổi” nếu bé đã 3 tuổi nhé.';
  }

  const listText = counts.replace(AGE_CORRECTION, '').trim();
  const simpleList = /^\d+(?:\s*(?:[,;+/]|\bva\b|\s)\s*\d+)*(?:\s+tuoi)?[.!]?$/.test(listText);
  const tagged = new RegExp(`(?<![-\\d])\\b${NUMBER}\\s*${AGE_UNIT}\\b`, 'g');
  const ages = [
    ...ageGroups.flatMap(match => Array(Math.min(asNumber(match[1]), 31)).fill(
      ageValue(match[2], /thang$/.test(match[0]) ? 'thang' : undefined),
    ) as number[]),
    ...(state.step === 'ages' && simpleList
      ? [...listText.matchAll(/\d+/g)].map(match => Number(match[0]))
      : [...counts.matchAll(tagged)].map(match => ageValue(match[1], /thang$/.test(match[0]) ? 'thang' : undefined))),
  ];
  if (/(?:^|[\s,;])-\d+\s*(?:tuoi|t|thang)\b/.test(counts) || ages.some(age => age > 14)) {
    return 'Bạn nhập tuổi từ 0 đến 14 nhé, khách từ 15 tuổi được tính là người lớn khi tìm phòng.';
  }
  const prior = AGE_CORRECTION.test(text) ? [] : (next.childrenAges || []);
  const combined = ages.length === next.children ? ages : [...prior, ...ages];
  if (combined.length > next.children) {
    return `Bạn đã khai ${next.children} trẻ em. Danh sách tuổi hiện có ${combined.length} mục. Bạn gửi lại đủ tuổi của ${next.children} bé trong một tin nhắn nhé.`;
  }
  if (ages.length) next.childrenAges = combined;
}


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
  const folded = normalizeDates(foldViviText(message));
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

  const guestNotice = updateGuestCounts(next, state, text);
  if (guestNotice) return { state: { ...state, checkIn: next.checkIn, checkOut: next.checkOut, stayType: next.stayType }, notice: guestNotice };
  const roomAmount = text.match(new RegExp(`(?<![\\w,.+\\-])(-?\\d+(?:[.,]\\d+)?|${NUMBER_WORDS.join('|')})\\s+phong\\b`))?.[1];
  const rooms = roomAmount && /\d/.test(roomAmount) ? Number(roomAmount.replace(',', '.')) : asNumber(roomAmount);
  if (rooms !== undefined && (!Number.isInteger(rooms) || rooms < 1 || rooms > 10)) {
    return { state: next, notice: ROOM_LIMIT };
  }
  if (rooms !== undefined) next.rooms = rooms;
  else if (/\b(?:tu goi y so phong|tu chon so phong|khong (?:co dinh|bat buoc) so phong)\b/.test(text)) delete next.rooms;

  return { state: next };
}

export function viviBookingSlots(text: string) {
  return {
    dates: Boolean(normalizeDates(text).match(DATE_TOKEN)),
    guests: new RegExp(`\\b(?:${NUMBER}\\s*(?:${ADULT}|${CHILD}|nguoi|khach)|${CHILD}\\s+${NUMBER}\\s*${AGE_UNIT})\\b`).test(text)
      || NO_CHILDREN.test(text),
  };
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
