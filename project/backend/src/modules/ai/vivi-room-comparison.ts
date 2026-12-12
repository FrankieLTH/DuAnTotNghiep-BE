import { createHash } from 'node:crypto';
import type { Basket } from '@shared/index';
import type { ViviRoomOffer } from './vivi.dto';

export type RoomComparison = 'room_cheaper' | 'room_better';

export function roomComparison(text: string, learned?: string): RoomComparison | undefined {
  if (/\b(?:re|it tien|it ton|gia thap|gia mem|mem gia|mem|tiet kiem|nhe tien|do ton|binh dan)\s+hon\b/.test(text)) {
    return 'room_cheaper';
  }
  if (/\b(?:(?:tot|rong(?: rai)?|xin|dep|thoai mai|cao cap|(?:nhieu\s+)?tien ich|tien nghi|chat luong|view tot)\s+hon|nang hang)\b/.test(text)) {
    return 'room_better';
  }
  if (/\bhon\b/.test(text) && /\b(?:phong|gio|phuong an|lua chon|option)\b/.test(text)
    && (learned === 'room_cheaper' || learned === 'room_better')) return learned;
}

export function viviRoomOffer(basket: Basket): ViviRoomOffer {
  const rooms = basket.items.map(item => JSON.stringify([item.roomTypeId, item.variantKey, item.quantity])).sort();
  return {
    signature: createHash('sha256').update(JSON.stringify([basket.apartmentId, rooms])).digest('hex').slice(0, 24),
    price: Math.round(basket.totalPrice),
    area: basket.items.every(item => item.area > 0)
      ? Math.round(basket.items.reduce((sum, item) => sum + item.area * item.quantity, 0)) : 0,
    features: new Set(basket.items.flatMap(item => (item.features ?? []).map(feature => feature.id))).size,
    capacity: basket.totalCapacity || 0,
  };
}

export function compareViviRooms(options: Basket[], previous: ViviRoomOffer[], mode: RoomComparison, text: string) {
  const selected = /\b(?:gio|phong|phuong an|lua chon)\s+(?:so\s+|thu\s+)?([1-3])\b/.exec(text);
  const reference = selected ? previous[Number(selected[1]) - 1]
    : mode === 'room_cheaper' ? previous.reduce((low, item) => item.price < low.price ? item : low)
      : previous[0];
  if (!reference) return { reference, ranked: [] };
  const candidates = options
    .filter(basket => !basket.relaxed || basket.relaxed.field === 'spare')
    .map(basket => ({ basket, offer: viviRoomOffer(basket) }))
    .filter(({ offer }) => offer.signature !== reference.signature);
  if (mode === 'room_cheaper') {
    return { reference, ranked: candidates.filter(({ offer }) => offer.price < reference.price)
      .sort((a, b) => a.offer.price - b.offer.price)
      .map(({ basket }) => ({ basket, reason: undefined as string | undefined })) };
  }
  const wantsSpace = /\brong(?: rai)? hon\b/.test(text);
  const wantsFeatures = /\b(?:tien nghi|(?:nhieu\s+)?tien ich) hon\b/.test(text);
  return { reference, ranked: candidates.flatMap(({ basket, offer }) => {
    const extraArea = reference.area > 0 ? offer.area - reference.area : 0;
    const extraFeatures = offer.features - reference.features;
    const extraCapacity = reference.capacity > 0 ? offer.capacity - reference.capacity : 0;
    const reason = extraArea > 0 && !wantsFeatures ? `Tổng diện tích lớn hơn ${extraArea} m²`
      : extraFeatures > 0 && !wantsSpace ? `Có thêm ${extraFeatures} tiện nghi được ghi nhận`
        : extraCapacity > 0 && !wantsSpace && !wantsFeatures ? `Có thêm chỗ cho ${extraCapacity} người lớn` : undefined;
    return reason ? [{ basket, reason }] : [];
  }).sort((a, b) => a.basket.totalPrice - b.basket.totalPrice) };
}
