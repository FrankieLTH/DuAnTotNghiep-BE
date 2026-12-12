import { bangkokDateString } from '../../common/utils/bangkok-date';
import type { ItineraryStop, StayWindow } from './vivi-itinerary-schedule';
import type { ViviTourPreferences } from './vivi.dto';

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;

const MEAL_OPTIONS = [
  { title: 'Ăn sáng', from: 7 * 60, to: 9 * 60 + 30, minutes: 40,
    name: 'Bánh khọt Gốc Vú Sữa', area: '14 Nguyễn Trường Tộ, Vũng Tàu',
    suggestion: 'Thử bánh khọt tôm cùng rau sống.',
    source: 'https://vietnam.travel/things-to-do/essential-vung-tau-guide/' },
  { title: 'Ăn trưa', from: 11 * 60 + 30, to: 14 * 60, minutes: 45,
    name: 'Các quán quanh Bãi Trước', area: 'Khu Quang Trung – Hạ Long, Vũng Tàu',
    suggestion: 'Gợi ý cơm niêu, bánh canh chả cá hoặc hải sản.',
    source: 'https://hello.hochiminhcity.gov.vn/vi/discover/bai-truoc-va-cong-vien-bai-truoc' },
  { title: 'Ăn tối', from: 17 * 60 + 30, to: 20 * 60 + 30, minutes: 50,
    name: 'Khu chợ hải sản Xóm Lưới', area: 'Góc Nguyễn Công Trứ – Phan Bội Châu, Vũng Tàu',
    suggestion: 'Chọn hải sản và hỏi quầy về chế biến tại chỗ.',
    source: 'https://hello.hochiminhcity.gov.vn/vi/discover/cho-hai-san-xom-luoi' },
];

export interface ViviMeal {
  title: string; name: string; area: string; suggestion: string; source: string; start: string; end: string;
}

const minutesOfDay = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

export function suggestViviMeals(stay: StayWindow, now: Date, preferences: ViviTourPreferences, entries: ItineraryStop[]): ViviMeal[] {
  const earliest = Math.max(stay.checkIn.getTime() + 30 * MINUTE, now.getTime());
  const latest = stay.checkOut.getTime() - 45 * MINUTE;
  if (!(earliest < latest)) return [];
  const dayStart = Date.parse(bangkokDateString(new Date(earliest)) + 'T00:00:00+07:00');
  const selected = preferences.date ? Date.parse(preferences.date + 'T00:00:00+07:00') : dayStart;
  const start = Math.max(selected, dayStart);
  const end = Math.min(latest, start + 7 * DAY, preferences.date ? selected + DAY : latest);
  const busy = entries.map(entry => ({
    start: Date.parse(entry.start) - entry.travelMinutes * MINUTE,
    end: Date.parse(entry.returnAt || entry.end),
  })).sort((a, b) => a.start - b.start);
  const meals: ViviMeal[] = [];
  for (let day = start; day < end; day += DAY) {
    for (const { from, to, minutes, ...details } of MEAL_OPTIONS) {
      const firstMinute = Math.max(from, preferences.from ? minutesOfDay(preferences.from) : from);
      const lastMinute = Math.min(to, preferences.to ? minutesOfDay(preferences.to) : to);
      let slot = Math.max(earliest, day + firstMinute * MINUTE);
      const limit = Math.min(latest, day + lastMinute * MINUTE);
      const duration = (minutes + 30) * MINUTE; // Allow 15 min in each direction for a nearby alternative.
      for (const block of busy) {
        if (slot + duration <= block.start) break;
        if (slot < block.end) slot = block.end;
      }
      const rounded = Math.ceil(slot / (5 * MINUTE)) * 5 * MINUTE;
      if (rounded + duration > limit) continue;
      meals.push({ ...details, start: new Date(rounded + 15 * MINUTE).toISOString(),
        end: new Date(rounded + (15 + minutes) * MINUTE).toISOString() });
    }
  }
  return meals;
}
