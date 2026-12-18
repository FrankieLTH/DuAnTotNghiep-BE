export const BOOKING_ADULT_AGE = 13;

export interface ChildGroups {
  children0To6: number;
  children7To12: number;
}

export function groupChildAges(ages: number[]): ChildGroups {
  return {
    children0To6: ages.filter(age => age >= 0 && age <= 6).length,
    children7To12: ages.filter(age => age >= 7 && age < BOOKING_ADULT_AGE).length,
  };
}

export function guestAgeOnDate(birthDate: string, arrivalDate: string): number | null {
  const parts = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const date = new Date(`${value}T00:00:00Z`);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
    return date;
  };
  const birth = parts(birthDate);
  const arrival = parts(arrivalDate);
  if (!birth || !arrival || birth > arrival) return null;
  const birthdayPassed = arrivalDate.slice(5) >= birthDate.slice(5);
  return arrival.getUTCFullYear() - birth.getUTCFullYear() - (birthdayPassed ? 0 : 1);
}

export function bookingParty(adults: number, children: number, groups: ChildGroups) {
  const { children0To6, children7To12 } = groups;
  if (![adults, children, children0To6, children7To12].every(Number.isSafeInteger)
    || adults < 1 || children0To6 < 0 || children7To12 < 0
    || children0To6 + children7To12 !== children) return null;

  const free = Math.min(children0To6, Math.floor(adults / 2));
  const paid = children - free;
  return { adults, children, free, paid, capacity: adults + Math.floor(paid / 2) };
}

type Party = NonNullable<ReturnType<typeof bookingParty>>;

export interface GuestBookingRoom {
  id: number;
  capacity: number;
  childCapacity: number;
  roomTotal: number;
  childFee: number;
}

export interface RoomAssignment<T extends GuestBookingRoom = GuestBookingRoom> {
  room: T;
  adults: number;
  children: number;
  freeChildren: number;
  paidChildren: number;
  childSurcharge: number;
}

export interface GuestRoomPlan<T extends GuestBookingRoom = GuestBookingRoom> {
  assignments: RoomAssignment<T>[];
  capacity: number;
  roomTotal: number;
  childSurcharge: number;
  total: number;
}

interface Allocation {
  adults: number;
  free: number;
  paid: number;
  half: number;
}

interface SearchState<T extends GuestBookingRoom> extends Allocation {
  count: number;
  total: number;
  capacity: number;
  last?: RoomAssignment<T>;
  previous?: SearchState<T>;
}

function roomAllocations(room: GuestBookingRoom, party: Party): Allocation[] {
  const options: Allocation[] = [];
  for (let adults = 1; adults <= Math.min(room.capacity, party.adults); adults++) {
    for (let free = 0; free <= Math.min(room.childCapacity, party.free); free++) {
      for (let paid = 0; paid <= Math.min(room.childCapacity - free, party.paid); paid++) {
        const overflow = Math.max(0, 2 * adults + paid - 2 * room.capacity);
        // Allow the single half-place lost when rounding down the entire party.
        if (overflow <= party.paid % 2) options.push({ adults, free, paid, half: overflow });
      }
    }
  }
  return options;
}

export function childFeeForStay(ratePerNight: number, nights: number) {
  return Math.round(ratePerNight * 0.5) * nights;
}

// For the same remaining guests and rounding allowance, keep the cheapest partial
// assignment. Track room count separately when the customer requires an exact count.
export function findGuestRoomPlan<T extends GuestBookingRoom>(
  rooms: readonly T[], party: Party, options: { roomCount?: number; useAll?: boolean } = {},
): GuestRoomPlan<T> | undefined {
  const maxRooms = options.roomCount ?? party.adults;
  if (maxRooms < 1 || maxRooms > party.adults || (options.roomCount !== undefined && rooms.length < maxRooms)
    || (options.useAll && rooms.length !== maxRooms)) return undefined;
  const trackCount = options.roomCount !== undefined && !options.useAll;
  const empty: SearchState<T> = { adults: 0, free: 0, paid: 0, half: 0, count: 0, total: 0, capacity: 0 };
  let states = new Map<number, SearchState<T>>([[0, empty]]);
  // Identical pricing/capacity is interchangeable; at most maxRooms such units
  // can appear in a winning plan. Keep physical IDs on the selected units.
  const byTerms = new Map<string, number>();
  const available = options.useAll ? rooms : rooms.filter(room => {
    const key = `${room.capacity}/${room.childCapacity}/${room.roomTotal}/${room.childFee}`;
    const seen = byTerms.get(key) ?? 0;
    byTerms.set(key, seen + 1);
    return seen < maxRooms;
  });
  for (const [index, room] of available.entries()) {
    const allocations = roomAllocations(room, party);
    const remaining = available.length - index - 1;
    const previous = [...states.values()];
    const next = options.useAll ? new Map<number, SearchState<T>>() : states;
    for (const state of previous) {
      if (state.count >= maxRooms || state.adults >= party.adults) continue;
      const count = state.count + 1;
      if (options.roomCount !== undefined && count + remaining < maxRooms) continue;
      for (const allocation of allocations) {
        const adults = state.adults + allocation.adults;
        const free = state.free + allocation.free;
        const paid = state.paid + allocation.paid;
        const half = state.half + allocation.half;
        if (adults > party.adults || free > party.free || paid > party.paid || half > party.paid % 2) continue;
        if (options.roomCount !== undefined && count + party.adults - adults < maxRooms) continue;
        const childSurcharge = room.childFee * allocation.paid;
        const total = state.total + room.roomTotal + childSurcharge;
        const capacity = state.capacity + room.capacity;
        const guestsKey = ((adults * (party.free + 1) + free) * (party.paid + 1) + paid) * 2 + half;
        const key = trackCount ? guestsKey * (maxRooms + 1) + count : guestsKey;
        const current = next.get(key);
        if (current && (current.total < total || (current.total === total
          && (current.count < count || (current.count === count && current.capacity <= capacity))))) continue;
        next.set(key, {
          adults, free, paid, half, count, total, capacity, previous: state,
          last: { room, adults: allocation.adults, children: allocation.free + allocation.paid,
            freeChildren: allocation.free, paidChildren: allocation.paid, childSurcharge },
        });
      }
    }
    states = next;
  }
  let best: SearchState<T> | undefined;
  for (const state of states.values()) {
    if (state.adults !== party.adults || state.free !== party.free || state.paid !== party.paid
      || state.capacity < party.capacity || (options.roomCount !== undefined && state.count !== options.roomCount)) continue;
    if (!best || state.total < best.total || (state.total === best.total
      && (state.count < best.count || (state.count === best.count && state.capacity < best.capacity)))) {
      best = state;
    }
  }
  if (!best) return undefined;
  const assignments: RoomAssignment<T>[] = [];
  for (let step: SearchState<T> | undefined = best; step?.last; step = step.previous) assignments.push(step.last);
  assignments.reverse();
  const childSurcharge = assignments.reduce((sum, assignment) => sum + assignment.childSurcharge, 0);
  return { assignments, capacity: best.capacity, roomTotal: best.total - childSurcharge, childSurcharge, total: best.total };
}
