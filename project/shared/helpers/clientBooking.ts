/** Client booking rules. Missing child ages are counted conservatively. */
export function guestOccupancy(adults: number, ages: number[], children = ages.length) {
  const validAges = ages.length === children && ages.every(age => Number.isInteger(age) && age >= 0 && age < 15);
  const freeChildren = Math.min(adults, ages.slice(0, children).filter(age => age >= 0 && age < 10).length);
  const chargeableChildren = Math.max(0, children - freeChildren);
  return {
    valid: Number.isInteger(adults) && adults >= 1 && Number.isInteger(children) && children >= 0 && children <= adults * 2 && validAges,
    freeChildren,
    chargeableChildren,
    capacityGuests: adults + chargeableChildren,
  };
}

export function suggestedRooms(adults: number, ages: number[], children = ages.length, capacity = 2) {
  return Math.max(1, Math.ceil(guestOccupancy(adults, ages, children).capacityGuests / Math.max(1, capacity)));
}

/** Preserve manual choices; only add rooms when the recommendation increases. */
export function roomsAfterGuestChange(rooms: number, previous: number, next: number, manual: boolean) {
  return manual ? Math.max(rooms, next > previous ? next : rooms) : next;
}

export function isValidIdentityNumber(value: string): boolean {
  return /^\d{12}$/.test(value.trim());
}
