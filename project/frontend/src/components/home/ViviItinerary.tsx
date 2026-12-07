// ============================================================================
// [VIVI-LOCKED] Khu vực code thuộc về AI Vivi (xem docs/VIVI-PLAN.md).
// KHÔNG chỉnh sửa, xóa, tái sử dụng hoặc gọi tới phần này nếu không được yêu cầu
// thực hiện theo VIVI-PLAN.md.
// ============================================================================

import { FormEvent } from 'react';

export interface ViviStayTimes {
  checkIn: string;
  checkOut: string;
}

export interface ViviTourPreferences {
  date?: string;
  from?: string;
  to?: string;
  stopsPerDay?: number;
  totalStops?: number;
  preferredPlaces?: string[];
  excludedPlaces?: string[];
  minutesPerStop?: number;
}

export interface ViviItinerary extends ViviStayTimes {
  fromBooking: boolean;
  bookingId?: number;
  apartment?: string;
  preferences: ViviTourPreferences;
  availablePlaces: Array<{ id: string; name: string }>;
  entries: Array<{
    name: string; activity: string; start: string; end: string; source: string;
    travelMinutes: number; returnAt?: string;
  }>;
}

const timeZone = 'Asia/Ho_Chi_Minh';
const dateTime = new Intl.DateTimeFormat('vi-VN', {
  timeZone, day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
});
const day = new Intl.DateTimeFormat('vi-VN', { timeZone, weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
const clock = new Intl.DateTimeFormat('vi-VN', { timeZone, hour: '2-digit', minute: '2-digit', hour12: false });

export function formatStayTime(value: string) {
  return dateTime.format(new Date(value));
}

export function vietnamLocalTime(value: string) {
  return new Date(Date.parse(value) + 7 * 60 * 60_000).toISOString().slice(0, 16);
}

const field = 'mt-1 block w-full rounded border border-[#E8DFD1] p-1.5';

export function ViviItineraryCard({ itinerary, busy, onAdjust }: {
  itinerary: ViviItinerary;
  busy?: boolean;
  onAdjust?: (preferences: ViviTourPreferences) => void;
}) {
  const preferences = itinerary.preferences;
  function adjust(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const preferredPlaces = data.getAll('preferredPlaces').map(String);
    onAdjust?.({
      date: String(data.get('date') || '') || undefined,
      from: String(data.get('from') || '') || undefined,
      to: String(data.get('to') || '') || undefined,
      stopsPerDay: Number(data.get('stopsPerDay')),
      totalStops: Number(data.get('totalStops')) || undefined,
      preferredPlaces,
      excludedPlaces: preferences.excludedPlaces?.filter(id => !preferredPlaces.includes(id)),
      minutesPerStop: Number(data.get('minutesPerStop')) || undefined,
    });
  }

  return (
    <section aria-label="Lịch trình du lịch" className="mt-2 rounded-xl border border-[#E8DFD1] bg-white p-3 text-sm text-[#3E2C23]">
      <h3 className="font-semibold">Lịch đi chơi ở Vũng Tàu</h3>
      <p className="mt-1 text-xs">{itinerary.fromBooking ? itinerary.apartment || 'Theo đơn đã xác thực' : 'Theo giờ bạn nhập'} · Giờ Việt Nam</p>
      <dl className="mt-2 grid grid-cols-2 gap-2 rounded-lg bg-[#FAF7F2] p-2 text-xs">
        <div><dt>Nhận phòng</dt><dd className="font-semibold">{formatStayTime(itinerary.checkIn)}</dd></div>
        <div><dt>Trả phòng</dt><dd className="font-semibold">{formatStayTime(itinerary.checkOut)}</dd></div>
      </dl>
      {(preferences.date || preferences.from || preferences.to) && (
        <p className="mt-2 text-xs font-semibold">
          Khung đi chơi {preferences.from || '08:00'}–{preferences.to || '17:30'}
          {preferences.date && ` · ${preferences.date.split('-').reverse().join('/')}`}
        </p>
      )}
      {!!itinerary.entries.length && (
        <>
          <ol className="mt-3 space-y-3">
            {itinerary.entries.map(entry => (
              <li key={entry.start} className="border-l-2 border-[#E8DFD1] pl-3">
                <p className="text-xs">{day.format(new Date(entry.start))} · {clock.format(new Date(entry.start))}–{clock.format(new Date(entry.end))}</p>
                <p className="font-semibold">{entry.name}</p>
                <p className="text-xs">{entry.activity}</p>
                <p className="text-xs">Di chuyển đến điểm này khoảng {entry.travelMinutes} phút.</p>
                {entry.returnAt && (
                  <p className="text-xs">Dự kiến quay về lúc {clock.format(new Date(entry.returnAt))}.</p>
                )}
                <a className="text-xs font-semibold text-[#883C23] underline" href={entry.source} target="_blank" rel="noreferrer">Thông tin điểm đến</a>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-xs leading-relaxed">Thời gian di chuyển là ước tính theo khu vực. Lịch chừa ít nhất 45 phút trước giờ trả phòng.</p>
        </>
      )}
      {onAdjust && (
        <details className="mt-3 border-t border-[#E8DFD1] pt-2 text-xs">
          <summary className="cursor-pointer font-semibold text-[#883C23]">Điều chỉnh lịch</summary>
          <form onSubmit={adjust} className="mt-2 grid grid-cols-2 gap-2">
            <label className="col-span-2">Ngày đi chơi (để trống cho tất cả các ngày)
              <input type="date" name="date" defaultValue={preferences.date} className={field} />
            </label>
            <label>Bắt đầu đi chơi<input type="time" name="from" defaultValue={preferences.from} className={field} /></label>
            <label>Kết thúc đi chơi<input type="time" name="to" defaultValue={preferences.to} className={field} /></label>
            <label>Tối đa mỗi ngày
              <select name="stopsPerDay" defaultValue={preferences.stopsPerDay ?? 2} className={field}>
                {[1, 2, 3, 4, 5, 6].map(count => <option key={count} value={count}>{count} điểm</option>)}
              </select>
            </label>
            <label>Tối đa cả chuyến
              <input name="totalStops" type="number" min={1} max={30} defaultValue={preferences.totalStops} className={field} />
            </label>
            <label className="col-span-2">Phút ở mỗi điểm (để trống nếu dùng thời lượng gợi ý)
              <input name="minutesPerStop" type="number" min={15} max={180} defaultValue={preferences.minutesPerStop} className={field} />
            </label>
            <fieldset className="col-span-2 grid gap-1.5">
              <legend className="mb-1 font-semibold">Điểm muốn ưu tiên</legend>
              {itinerary.availablePlaces.map(place => (
                <label key={place.id} className="flex items-start gap-2">
                  <input name="preferredPlaces" type="checkbox" value={place.id}
                    defaultChecked={preferences.preferredPlaces?.includes(place.id)} />
                  <span>{place.name}{preferences.excludedPlaces?.includes(place.id) && ' (đã bỏ qua)'}</span>
                </label>
              ))}
            </fieldset>
            <button type="submit" disabled={busy} className="col-span-2 w-fit rounded-lg bg-[#A74A2A] px-2 py-1.5 font-semibold text-white disabled:opacity-60">
              Xếp lại lịch
            </button>
          </form>
        </details>
      )}
    </section>
  );
}

export function ViviStayForm({ busy, onPlan, onLookup }: {
  busy: boolean;
  onPlan: (stay: ViviStayTimes) => void;
  onLookup: () => void;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    onPlan({ checkIn: String(data.get('checkIn')), checkOut: String(data.get('checkOut')) });
  }

  return (
    <form onSubmit={submit} className="mt-2 space-y-2 rounded-xl border border-[#E8DFD1] bg-white p-3 text-xs text-[#3E2C23]">
      <p className="font-semibold">Nhập giờ lưu trú theo giờ Việt Nam</p>
      <label className="block">Giờ nhận phòng
        <input name="checkIn" type="datetime-local" step={60} required className="mt-1 block w-full rounded border border-[#E8DFD1] p-1.5" />
      </label>
      <label className="block">Giờ trả phòng
        <input name="checkOut" type="datetime-local" step={60} required className="mt-1 block w-full rounded border border-[#E8DFD1] p-1.5" />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className="rounded-lg bg-[#A74A2A] px-2 py-1.5 font-semibold text-white disabled:opacity-60">Lên lịch theo giờ đã nhập</button>
        <button type="button" onClick={onLookup} className="rounded-lg border border-[#E8DFD1] px-2 py-1.5 font-semibold text-[#883C23]">Tra cứu đơn</button>
      </div>
    </form>
  );
}
