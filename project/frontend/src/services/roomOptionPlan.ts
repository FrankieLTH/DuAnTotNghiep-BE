import { childFeeForStay, findGuestRoomPlan, type bookingParty } from '@shared/guest-booking';
import type { RoomTypeOption } from './dataService';

export function roomOptionPlan(option: RoomTypeOption, party: ReturnType<typeof bookingParty>, roomCount?: number) {
  if (!party) return undefined;
  const rooms = option.roomIds.map(id => ({
    id, capacity: option.maxOccupancy ?? 1, childCapacity: option.childCapacity ?? 0,
    roomTotal: option.totalPrice, childFee: option.childFee ?? childFeeForStay(option.childSurcharge ?? 150000, option.nights),
  }));
  return findGuestRoomPlan(rooms, party, { roomCount });
}
