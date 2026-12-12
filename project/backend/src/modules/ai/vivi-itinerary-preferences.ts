// ============================================================================
// [VIVI-LOCKED] Khu vực code thuộc về AI Vivi (xem docs/VIVI-PLAN.md).
// KHÔNG chỉnh sửa, xóa, tái sử dụng hoặc gọi tới phần này nếu không được yêu cầu
// thực hiện theo VIVI-PLAN.md.
// ============================================================================

import { bangkokDateString, isBangkokDateOnly } from '../../common/utils/bangkok-date';
import { ViviTourPreferences } from './vivi.dto';
import { VIVI_PLACES } from './vivi-itinerary-schedule';
import { foldViviText } from './vivi-search';

const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const NUMBER_WORDS = ['khong', 'mot', 'hai', 'ba', 'bon', 'nam', 'sau'];
const COUNT = '(\\d{1,2}|mot|hai|ba|bon|nam|sau)';
const CLOCK = '(\\d{1,2})(?::\\s*(\\d{2})|(?:h|\\s+gio)(?:\\s*(\\d{2}))?)(?:\\s*(sang|trua|chieu|toi)\\b)?(?![\\d:/])';

export function acceptsAllViviPlaces(text: string): boolean {
  return /\b(?:(?:thich|chon|lay|me|di|ghe|tham quan)\s+(?:het|tat ca|tat tan tat|ca hai|ca ba)|ca (?:hai|ba|bon) (?:deu thich|cai luon)|muc nao (?:minh )?cung (?:thich|muon ghe)|chon giup (?:minh|toi|em))\b/.test(text)
    && !/\b(?:khong|ko|k|chang)\s+(?:thich|chon|muon|di|ghe)\b/.test(text);
}

function clock(hour: string, minute?: string, part?: string): string {
  const value = Number(hour);
  const later = part && ['trua', 'chieu', 'toi'].includes(part) && value < 12;
  return `${String(later ? value + 12 : value).padStart(2, '0')}:${minute || '00'}`;
}

export function itineraryPreferences(message: string, saved: ViviTourPreferences, now: Date): ViviTourPreferences {
  const text = foldViviText(message);
  const next = { ...saved };
  const range = [...text.matchAll(
    /(?<![\d/:-])\b(\d{1,2})(?:(:|h|\s+gio)(?:\s*(\d{2}))?)?(?:\s+(sang|trua|chieu|toi)\b)?\s*(?:-+|–|den|toi)\s*(\d{1,2})(?:(:|h|\s+gio)(?:\s*(\d{2}))?)?(?:\s+(sang|trua|chieu|toi)\b)?(?![\d/:])/g,
  )].find(match => match[2] || match[4] || match[6] || match[8]);
  if (range) {
    const part = range[4] || (Number(range[1]) <= Number(range[5]) && range[8]) || undefined;
    next.from = clock(range[1], range[3], part);
    next.to = clock(range[5], range[7], range[8]);
  } else if (/\b(?:buoi sang|sang mai)\b/.test(text)) {
    next.from = '08:00';
    next.to = '11:30';
  } else if (/\b(?:buoi chieu|chieu mai)\b/.test(text)) {
    next.from = '13:30';
    next.to = '17:30';
  } else if (/\b(?:buoi toi|toi mai)\b/.test(text)) {
    next.from = '17:30';
    next.to = '20:30';
  }
  if (!range) {
    const from = new RegExp(`\\b(?:bat dau(?: di)?(?: luc| tu)?|khoi hanh(?: luc| tu)?|di choi tu|tu)\\s+${CLOCK}`).exec(text);
    const to = new RegExp(`\\b(?:ve(?: lai)?(?: truoc(?: luc)?| luc)|quay ve(?: truoc(?: luc)?| luc)|ket thuc(?: truoc(?: luc)?| luc)|muon nhat)\\s+${CLOCK}`).exec(text);
    if (from) next.from = clock(from[1], from[2] || from[3], from[4]);
    if (to) next.to = clock(to[1], to[2] || to[3], to[4]);
  }

  const day = /\b(?:chi(?: di| tham quan)?|tham quan|di choi)(?: vao)?\s+ngay\s+(\d{1,2})\/(\d{1,2})\/(\d{4})\b/.exec(text);
  if (day) {
    next.date = `${day[3]}-${day[2].padStart(2, '0')}-${day[1].padStart(2, '0')}`;
  } else if (/\b(?:ngay mai|sang mai|chieu mai|toi mai)\b/.test(text)) {
    next.date = bangkokDateString(new Date(now.getTime() + 86_400_000));
  } else if (/\b(?:hom nay|sang nay|chieu nay|toi nay)\b/.test(text)) {
    next.date = bangkokDateString(now);
  }

  const daily = new RegExp(`\\bmoi ngay\\s+${COUNT}\\s+diem\\b`).exec(text)
    || new RegExp(`\\b${COUNT}\\s+diem\\s*(?:/\\s*ngay|moi ngay|mot ngay)\\b`).exec(text);
  const total = daily ? undefined : new RegExp(`\\b${COUNT}\\s+diem\\b`).exec(text);
  const count = (value: string) => /^\d+$/.test(value) ? Number(value) : NUMBER_WORDS.indexOf(value);
  if (daily) next.stopsPerDay = count(daily[1]);
  if (total) next.totalStops = count(total[1]);

  const duration = /\b(?:moi diem|moi cho|moi noi)\s+(?:tham quan\s+)?(?:khoang\s+)?(\d{1,3})\s*(?:phut|p)\b/.exec(text);
  if (duration) next.minutesPerStop = Number(duration[1]);
  const placesText = text.replace(/\b(?:co so|chi nhanh|homestay)\s+(?:doi bong gon\s*[-:]?\s*)?hai dang\b/g, '');
  const all = acceptsAllViviPlaces(placesText);
  if (all) {
    const offered = saved.offeredPlaces?.length ? saved.offeredPlaces : VIVI_PLACES.map(place => place.id);
    next.preferredPlaces = [...new Set([...(saved.preferredPlaces || []), ...offered])];
    if (next.excludedPlaces) next.excludedPlaces = next.excludedPlaces.filter(id => !offered.includes(id));
  }
  const mentioned = VIVI_PLACES.filter(place => place.alias.test(placesText));
  if (mentioned.length) {
    const excluded = mentioned.filter(place => {
      const match = place.alias.exec(placesText);
      return /\b(?:bo qua|bo|khong (?:di|ghe|tham quan))\s+$/.test(placesText.slice(0, match.index));
    });
    const keepExisting = all || excluded.length > 0 || /\bthem\b/.test(placesText);
    const preferred = new Set(keepExisting ? next.preferredPlaces : []);
    const skipped = new Set(next.excludedPlaces);
    for (const place of mentioned) {
      if (excluded.includes(place)) {
        preferred.delete(place.id);
        skipped.add(place.id);
      } else {
        preferred.add(place.id);
        skipped.delete(place.id);
      }
    }
    next.preferredPlaces = [...preferred];
    if (skipped.size || next.excludedPlaces) next.excludedPlaces = [...skipped];
  }
  return next;
}

export function invalidItineraryPreferences(preferences: ViviTourPreferences): string | undefined {
  if ((preferences.from && !TIME.test(preferences.from)) || (preferences.to && !TIME.test(preferences.to))
      || (preferences.from || '08:00') >= (preferences.to || '17:30')) {
    return 'Bạn chọn giờ kết thúc đi chơi sau giờ bắt đầu nhé.';
  }
  if (preferences.date && !isBangkokDateOnly(preferences.date)) return 'Bạn nhập ngày tham quan hợp lệ nhé.';
  if (preferences.stopsPerDay !== undefined && (preferences.stopsPerDay < 1 || preferences.stopsPerDay > 6)) {
    return 'Bạn chọn từ 1 đến 6 điểm tham quan mỗi ngày nhé.';
  }
  if (preferences.totalStops !== undefined && (preferences.totalStops < 1 || preferences.totalStops > 30)) {
    return 'Bạn nhập số điểm tham quan hợp lệ nhé.';
  }
  if (preferences.minutesPerStop !== undefined && (preferences.minutesPerStop < 15 || preferences.minutesPerStop > 180)) {
    return 'Bạn chọn thời lượng từ 15 đến 180 phút cho mỗi điểm nhé.';
  }
  return undefined;
}
