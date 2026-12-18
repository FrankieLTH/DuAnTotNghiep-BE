// The counter always uses Vietnam wall time, even on a device in another time zone.
export function counterCheckout(value: unknown): Date | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}[T ](?:[01]\d|2[0-3]):[0-5]\d(?::00)?$/.test(value))
    return null;
  const local = value.slice(0, 16).replace(' ', 'T');
  const end = new Date(local + ':00+07:00');
  if (!Number.isFinite(+end) || new Date(+end + 7 * 3600000).toISOString().slice(0, 16) !== local)
    return null;
  return end;
}

export const ROOM_REMINDER_MINUTES = 60;

export function hourlyCharge(overnightRate: number, arrival: Date, departure: Date) {
  const elapsed = departure.getTime() - arrival.getTime();
  if (!Number.isFinite(elapsed) || elapsed < 0 || !Number.isFinite(overnightRate) || overnightRate <= 0) {
    throw new Error('Không thể tính tiền lưu trú theo giờ.');
  }
  const hours = Math.max(1, Math.ceil(elapsed / 3_600_000));
  return { hours, total: Math.round((overnightRate * (40 + 10 * (hours - 1))) / 100) };
}

type Position = { id: number; floor: number; roomNumber?: string };

/** Prefer nearby floors, then nearby room numbers. Fixed choices stay assigned. */
export function nearbyRooms<T extends Position>(pools: T[][]): T[] {
  let best: T[] = [];
  let bestScore = Infinity;
  const anchors = new Map(pools.flat().map((room) => [room.id, room]));
  const numbers = new Map(
    Array.from(anchors.values(), (room) => [room.id, Number(room.roomNumber?.match(/\d+$/)?.[0])]),
  );
  const distance = (a: T, b: T) => {
    const difference = Math.abs(numbers.get(a.id)! - numbers.get(b.id)!);
    return Math.abs(a.floor - b.floor) + (Number.isFinite(difference) ? difference / (difference + 1) : 0);
  };
  for (const anchor of anchors.values()) {
    const selected: T[] = [];
    const reserved = new Set(pools.filter((pool) => pool.length === 1).map((pool) => pool[0].id));
    for (const pool of pools) {
      const next = pool
        .filter(
          (room) =>
            !selected.some((item) => item.id === room.id) && (pool.length === 1 || !reserved.has(room.id)),
        )
        .sort((a, b) => distance(a, anchor) - distance(b, anchor) || a.id - b.id)[0];
      if (!next) break;
      selected.push(next);
    }
    if (selected.length !== pools.length) continue;
    const score = selected.reduce(
      (sum, a) => sum + selected.reduce((count, b) => count + (a.id === b.id ? 0 : distance(a, b)), 0),
      0,
    );
    if (score < bestScore) {
      best = selected;
      bestScore = score;
    }
  }
  return best;
}
