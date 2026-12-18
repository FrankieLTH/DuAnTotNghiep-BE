import { EntityManager } from 'typeorm';

// Older bookings may have only bookings.room_id. Prefer the current room assignments.
export async function markCheckoutRoomsDirty(manager: EntityManager, bookingId: number) {
  await manager.query(
    `UPDATE rooms r JOIN bookings b ON b.id=?
     LEFT JOIN booking_rooms d ON d.bookings_id=b.id
     SET r.housekeeping='dirty', r.status=IF(r.status='occupied','available',r.status)
     WHERE r.room_id=IF(d.id IS NULL,b.room_id,d.room_id)`,
    [bookingId],
  );
}
