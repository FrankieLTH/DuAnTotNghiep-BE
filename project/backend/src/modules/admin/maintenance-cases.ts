import { liveStay } from './property.service';

// Keep the stay live for capacity, payment and lock checks until it is resolved.
export const pendingCase = `mc.booking_id=b.id AND mc.apartment_id=b.apartment_id
  AND ${liveStay}
  AND (EXISTS(SELECT 1 FROM booking_rooms br WHERE br.bookings_id=b.id AND br.room_id=mc.room_id)
    OR (b.room_id=mc.room_id AND NOT EXISTS(SELECT 1 FROM booking_rooms br WHERE br.bookings_id=b.id)))
  AND (mc.ends_on IS NULL OR COALESCE(b.start_at,b.booked_start_time)<DATE_ADD(mc.ends_on,INTERVAL 1 DAY))
  AND (b.booking_status='checked_in' OR COALESCE(b.end_at,b.booked_end_time)>mc.starts_on)`;

export const hasPendingCase = `EXISTS(SELECT 1 FROM maintenance_cases mc WHERE ${pendingCase})`;
