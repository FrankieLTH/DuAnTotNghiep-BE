import { useEffect, useState } from 'react';
import { bookingParty, groupChildAges } from '@shared/guest-booking';
import { getBasketRoomOptions, getRooms, type RoomItem, type SearchParams } from '../../services/dataService';
import { roomOptionPlan } from '../../services/roomOptionPlan';
import { bangkokDateString } from '../../utils/bangkokDate';
import { groupRoomTypes, RoomCard, typeId } from '../room-list/RoomCard';

type Suggestion = {
  room: RoomItem;
  stay?: { total: number; nights: number; rooms: number; childSurcharge: number };
};

function rank(items: Suggestion[], current: RoomItem) {
  const capacityGap = (r: RoomItem) => Math.abs(r.max_occupancy - current.max_occupancy);
  const priceGap = (r: RoomItem) => Math.abs(Number(r.base_price) - Number(current.base_price));
  return items.sort(({ room: a }, { room: b }) =>
    Number(b.apartment_id === current.apartment_id) - Number(a.apartment_id === current.apartment_id)
    || capacityGap(a) - capacityGap(b) || priceGap(a) - priceGap(b)).slice(0, 3);
}

async function availableSuggestions(catalog: RoomItem[], current: RoomItem, filters: SearchParams, signal: AbortSignal) {
  const party = bookingParty(filters.adults, filters.children, filters.childGroups ?? groupChildAges(filters.childrenAges));
  if (!party || filters.checkIn < bangkokDateString() || filters.checkOut <= filters.checkIn) return [];
  const byId = new Map(catalog.map(item => [item.id, item]));
  const requested = filters.autoRooms === false ? filters.rooms : undefined;

  async function forBranch(branchId: number) {
    const offers = await getBasketRoomOptions(branchId, filters, filters.stayType ?? 'fullday', signal);
    const best = new Map<number, Suggestion>();
    for (const offer of offers) {
      const item = byId.get(offer.roomIds[0]);
      if (!item || item.apartment_id !== branchId || item.room_type_id !== offer.roomTypeId) continue;
      const plan = roomOptionPlan(offer, party, requested);
      if (!plan || (best.get(typeId(item))?.stay?.total ?? Infinity) <= plan.total) continue;
      best.set(typeId(item), { room: item, stay: {
        total: plan.total, rooms: plan.assignments.length, nights: offer.nights, childSurcharge: plan.childSurcharge,
      } });
    }
    return [...best.values()];
  }

  // Other branches are only needed when there are fewer than three local matches.
  const local = await forBranch(current.apartment_id);
  if (local.length >= 3 || signal.aborted) return rank(local, current);
  const others = [...new Set(catalog.map(item => item.apartment_id))].filter(id => id !== current.apartment_id);
  const results = await Promise.allSettled(others.map(forBranch));
  const extra = results.flatMap(result => result.status === 'fulfilled' ? result.value : []);
  if (!local.length && !extra.length && results.some(result => result.status === 'rejected')) {
    throw new Error('Không kiểm tra được phòng trống.');
  }
  return rank([...local, ...extra], current);
}

export function RelatedRooms({ room, filters, onSelect }: {
  room: RoomItem;
  filters: SearchParams;
  onSelect: (id: number, filters: SearchParams) => void;
}) {
  const [catalog, setCatalog] = useState<RoomItem[]>();
  const [result, setResult] = useState<{ filters: SearchParams; items: Suggestion[] }>();
  const [error, setError] = useState(false);
  const [attempt, retry] = useState(0);
  const dated = !!filters.checkIn && !!filters.checkOut;
  useEffect(() => {
    let active = true;
    setError(false);
    getRooms().then(rooms => {
      if (active) setCatalog(rooms.filter(r => r.status !== 'maintenance' && r.status !== 'inactive'
        && r.id !== room.id && (r.apartment_id !== room.apartment_id || typeId(r) !== typeId(room))));
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [room.id, room.apartment_id, room.room_type_id, room.room_type_parent_id, attempt]);

  useEffect(() => {
    if (!catalog || !dated) return;
    const controller = new AbortController();
    setError(false);
    const timer = window.setTimeout(() => {
      availableSuggestions(catalog, room, filters, controller.signal).then(items => {
        if (!controller.signal.aborted) setResult({ filters, items });
      }).catch(() => { if (!controller.signal.aborted) setError(true); });
    }, 180);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [catalog, room, dated, filters]);

  const items = dated ? (result?.filters === filters ? result.items : undefined)
    : catalog && rank(groupRoomTypes(catalog).map(item => ({ room: item })), room);
  return <section aria-labelledby="related-rooms" className="mt-12 border-t border-[#ded4c6] pt-8">
    <h2 id="related-rooms" className="mb-5 font-serif text-3xl text-[#29372f]">Phòng tương tự</h2>
    {error ? <p role="alert">Chưa tải được gợi ý. <button type="button" className="min-h-11 underline" onClick={() => retry(n => n + 1)}>Thử lại</button></p>
      : !items ? <p role="status">Đang tìm phòng phù hợp…</p>
      : !items.length ? <p role="status">Chưa có phòng tương tự phù hợp với lựa chọn của bạn.</p>
      : <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {items.map(item => <RoomCard key={item.room.id} room={item.room} stay={item.stay}
          onSelect={id => onSelect(id, { ...filters, branchId: item.room.apartment_id })} />)}
      </div>}
  </section>;
}
