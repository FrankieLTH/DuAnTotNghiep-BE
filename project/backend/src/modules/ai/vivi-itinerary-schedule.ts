// ============================================================================
// [VIVI-LOCKED] Khu vực code thuộc về AI Vivi (xem docs/VIVI-PLAN.md).
// KHÔNG chỉnh sửa, xóa, tái sử dụng hoặc gọi tới phần này nếu không được yêu cầu
// thực hiện theo VIVI-PLAN.md.
// ============================================================================

import { bangkokDateString } from '../../common/utils/bangkok-date';
import { foldViviText } from './vivi-search';
import { ViviPlaceId, ViviTourPreferences } from './vivi.dto';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const RETURN_BUFFER = 45 * MINUTE;
const CHECK_IN_BUFFER = 30 * MINUTE;
const DAY_START = 8 * 60;
const DAY_END = 17 * 60 + 30;
const DEFAULT_WINDOWS: ReadonlyArray<readonly [number, number]> = [[DAY_START, 11 * 60 + 30], [13 * 60 + 30, DAY_END]];

type Zone = 'north' | 'center' | 'south';
const ZONE_ORDER: Record<Zone, number> = { north: 0, center: 1, south: 2 };
const TOURISM = 'https://vietnam.travel/things-to-do/vung-tau-sightseeing-wonderland/';
export const VIVI_PLACES: ReadonlyArray<{
  id: ViviPlaceId; name: string; alias: RegExp; activity: string; zone: Zone;
  minutes: number; source: string; steep?: boolean; suggestedUntil?: number;
  openingHours?: ReadonlyArray<readonly [number, number]>;
  referenceTicketVnd?: number;
}> = [
  { id: 'bai-truoc', name: 'Bãi Trước và Công viên Bãi Trước', alias: /\bbai truoc\b/, activity: 'Dạo ven biển và nghỉ ở công viên', zone: 'center', minutes: 60, suggestedUntil: 20 * 60 + 30, referenceTicketVnd: 0, source: 'https://hello.hochiminhcity.gov.vn/vi/discover/bai-truoc-va-cong-vien-bai-truoc' },
  { id: 'bach-dinh', name: 'Bạch Dinh', alias: /\bbach dinh\b/, activity: 'Tham quan kiến trúc và khuôn viên nếu điểm mở cửa', zone: 'north', minutes: 75,
    openingHours: [[7 * 60, 11 * 60 + 30], [13 * 60 + 30, 17 * 60]], referenceTicketVnd: 15_000, source: 'https://hello.hochiminhcity.gov.vn/vi/discover/bach-dinh' },
  { id: 'bai-sau', name: 'Bãi Sau', alias: /\bbai sau\b/, activity: 'Dạo dọc bờ biển và chụp ảnh', zone: 'south', minutes: 60, source: TOURISM },
  { id: 'hai-dang', name: 'Ngọn Hải Đăng Vũng Tàu', alias: /\b(?:ngon )?hai dang\b/, activity: 'Ngắm toàn cảnh từ khu vực hải đăng', zone: 'south', minutes: 75, steep: true, referenceTicketVnd: 0, source: 'https://hello.hochiminhcity.gov.vn/vi/discover/hai-dang-vung-tau' },
  { id: 'bai-dua', name: 'Bãi Dứa', alias: /\bbai dua\b/, activity: 'Dừng ngắm biển và chụp ảnh ven bờ', zone: 'south', minutes: 45, source: TOURISM },
  { id: 'nghinh-phong', name: 'Mũi Nghinh Phong', alias: /\b(?:mui )?nghinh phong\b/, activity: 'Ngắm cảnh biển tại khu vực được phép tham quan', zone: 'south', minutes: 60, steep: true, source: TOURISM },
];

export interface StayWindow {
  checkIn: Date;
  checkOut: Date;
  apartment?: string;
  children?: number;
}

export interface ItineraryStop {
  placeId: ViviPlaceId;
  name: string;
  activity: string;
  start: string;
  end: string;
  source: string;
  travelMinutes: number;
  returnAt?: string;
  estimatedTicketVnd?: number;
}

interface OutingWindow { day: number; start: number; end: number }
interface Route { stops: ItineraryStop[]; travel: number; returnAt: number; mask: number; preferredCount: number }
const EMPTY_ROUTE: Route = { stops: [], travel: 0, returnAt: 0, mask: 0, preferredCount: 0 };

function preferredZone(apartment?: string): Zone {
  const name = foldViviText(apartment || '');
  if (name.includes('hai dang')) return 'south';
  if (name.includes('thien mon') || name.includes('trien nui')) return 'north';
  return 'center';
}

function travelMinutes(from: Zone, to: Zone): number {
  return [15, 25, 40][Math.abs(ZONE_ORDER[from] - ZONE_ORDER[to])];
}

function minutesOfDay(time?: string): number | undefined {
  if (!time) return undefined;
  const [hour, minutes] = time.split(':').map(Number);
  return hour * 60 + minutes;
}

function outingWindows(stay: StayWindow, now: Date, preferences: ViviTourPreferences): OutingWindow[] {
  const earliest = Math.max(stay.checkIn.getTime() + CHECK_IN_BUFFER, now.getTime());
  const deadline = stay.checkOut.getTime() - RETURN_BUFFER;
  if (!Number.isFinite(earliest) || !Number.isFinite(deadline) || earliest >= deadline) return [];
  const midnight = Date.parse(`${bangkokDateString(new Date(earliest))}T00:00:00+07:00`);
  const selectedDay = preferences.date ? Date.parse(`${preferences.date}T00:00:00+07:00`) : undefined;
  const firstDay = Math.max(midnight, selectedDay ?? midnight);
  const lastDay = Math.min(deadline, selectedDay === undefined ? deadline : selectedDay + DAY);
  const preferredFrom = minutesOfDay(preferences.from);
  const preferredTo = minutesOfDay(preferences.to);
  const spans = preferredFrom !== undefined || preferredTo !== undefined
    ? [[preferredFrom ?? DAY_START, preferredTo ?? DAY_END]] : DEFAULT_WINDOWS;
  const windows: OutingWindow[] = [];
  // Each additional full day can add at least one distinct feasible stop.
  for (let day = firstDay; day < lastDay && day <= firstDay + VIVI_PLACES.length * DAY; day += DAY) {
    for (const [from, to] of spans) {
      const start = Math.max(earliest, day + from * MINUTE);
      const end = Math.min(deadline, day + to * MINUTE);
      if (start < end) windows.push({ day, start, end });
    }
  }
  return windows;
}

function buildOutings(window: OutingWindow, available: number, limit: number, base: Zone,
  preferred: Set<ViviPlaceId>, minutesPerStop?: number,
): Route[] {
  const best = new Map<number, Route>([[0, EMPTY_ROUTE]]);
  function visit(mask: number, stops: ItineraryStop[], at: number, from: Zone, travel: number) {
    if (stops.length >= limit) return;
    for (let index = 0; index < VIVI_PLACES.length; index++) {
      const bit = 1 << index;
      if (!(available & bit) || (mask & bit)) continue;
      const place = VIVI_PLACES[index];
      const transfer = travelMinutes(from, place.zone);
      const tick = 5 * MINUTE;
      const earliest = Math.max(at + transfer * MINUTE, window.day + DAY_START * MINUTE);
      const duration = (minutesPerStop ?? place.minutes) * MINUTE;
      const opening = place.openingHours || [[DAY_START, place.suggestedUntil ?? DAY_END]];
      const start = opening.map(([opens, closes]) => {
        const candidate = Math.ceil(Math.max(earliest, window.day + opens * MINUTE) / tick) * tick;
        return candidate + duration <= window.day + closes * MINUTE ? candidate : undefined;
      }).find(candidate => candidate !== undefined);
      if (start === undefined) continue;
      const end = start + duration;
      const returnMinutes = travelMinutes(place.zone, base);
      const returnAt = end + returnMinutes * MINUTE;
      if (returnAt > window.end) continue;
      const stop = {
        placeId: place.id, name: place.name, activity: place.activity, source: place.source,
        start: new Date(start).toISOString(), end: new Date(end).toISOString(), travelMinutes: transfer,
      };
      const next = [...stops, stop];
      const nextMask = mask | bit;
      const cost = travel + transfer;
      const route = {
        stops: [...stops, { ...stop, returnAt: new Date(returnAt).toISOString() }],
        travel: cost + returnMinutes, returnAt, mask: nextMask,
        preferredCount: next.filter(entry => preferred.has(entry.placeId)).length,
      };
      const old = best.get(nextMask);
      if (!old || better(route, old)) best.set(nextMask, route);
      visit(nextMask, next, end, place.zone, cost);
    }
  }
  visit(0, [], window.start, base, 0);
  return [...best.values()];
}

function better(candidate: Route, current: Route): boolean {
  if (candidate.preferredCount !== current.preferredCount) return candidate.preferredCount > current.preferredCount;
  if (candidate.stops.length !== current.stops.length) return candidate.stops.length > current.stops.length;
  if (candidate.travel !== current.travel) return candidate.travel < current.travel;
  return candidate.returnAt < current.returnAt;
}

export function buildViviItinerary(stay: StayWindow, now: Date, preferences: ViviTourPreferences = {}): ItineraryStop[] {
  const windows = outingWindows(stay, now, preferences);
  const dailyLimit = preferences.stopsPerDay ?? 2;
  const totalLimit = preferences.totalStops ?? VIVI_PLACES.length;
  const base = preferredZone(stay.apartment);
  const preferred = new Set(preferences.preferredPlaces);
  const available = VIVI_PLACES.reduce((mask, place, index) => {
    if (preferences.excludedPlaces?.includes(place.id) || (stay.children && place.steep)) return mask;
    return mask | (1 << index);
  }, 0);
  const memo = new Map<string, Route>();
  function choose(index: number, unused: number, usedToday: number, remaining: number): Route {
    if (index >= windows.length || !unused || !remaining) return EMPTY_ROUTE;
    const key = `${index}:${unused}:${usedToday}:${remaining}`;
    const previous = memo.get(key);
    if (previous) return previous;
    let best = EMPTY_ROUTE;
    const window = windows[index];
    const sameDay = window.day === windows[index + 1]?.day;
    for (const route of buildOutings(window, unused, Math.min(dailyLimit - usedToday, remaining), base,
      preferred, preferences.minutesPerStop)) {
      const count = route.stops.length;
      const after = choose(index + 1, unused & ~route.mask, sameDay ? usedToday + count : 0, remaining - count);
      const combined = {
        stops: [...route.stops, ...after.stops], travel: route.travel + after.travel,
        returnAt: after.returnAt || route.returnAt, mask: route.mask | after.mask,
        preferredCount: route.preferredCount + after.preferredCount,
      };
      if (better(combined, best)) best = combined;
    }
    memo.set(key, best);
    return best;
  }
  return choose(0, available, 0, totalLimit).stops;
}
