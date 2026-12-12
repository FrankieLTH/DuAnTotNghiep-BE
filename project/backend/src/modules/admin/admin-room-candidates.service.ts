import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { StaffContext } from '../../common/config/permissions.config';

export type RoomCandidateReason =
  | 'available'
  | 'maintenance'
  | 'inactive'
  | 'dirty'
  | 'blocked'
  | 'occupied'
  | 'hidden';

@Injectable()
export class AdminRoomCandidatesService {
  constructor(private readonly dataSource: DataSource) {}

  async getCandidates(bookingId: number, staff: StaffContext, requestedRoomTypeId?: number) {
    const [booking] = await this.dataSource.query(
      `SELECT id, apartment_id, booked_start_time, booked_end_time
         FROM bookings WHERE id = ?`,
      [bookingId],
    );
    if (!booking) throw new NotFoundException(`Không tìm thấy đơn #${bookingId}`);
    if (staff.role === 'manager' && Number(staff.apartmentId) !== Number(booking.apartment_id)) {
      throw new ForbiddenException('Đơn đặt phòng không thuộc chi nhánh bạn quản lý.');
    }

    const [line] = await this.dataSource.query(
      `SELECT room_types_id FROM booking_rooms WHERE bookings_id = ? ORDER BY id LIMIT 1`,
      [bookingId],
    );
    const roomTypeId = Number(requestedRoomTypeId || line?.room_types_id || 0);
    if (!roomTypeId) throw new NotFoundException('Đơn chưa có loại phòng để tìm phòng ứng viên.');

    const rows = await this.dataSource.query(
      `SELECT r.room_id,
              r.room_number,
              r.status,
              r.housekeeping,
              r.is_hidden,
              r.deleted_at,
              EXISTS (
                SELECT 1 FROM room_blocks rb
                 WHERE rb.room_id = r.room_id
                   AND rb.from_at < ?
                   AND (rb.to_at IS NULL OR rb.to_at > ?)
              ) AS has_block,
              EXISTS (
                SELECT 1
                  FROM booking_rooms br
                  JOIN bookings b ON b.id = br.bookings_id
                 WHERE br.room_id = r.room_id
                   AND b.id <> ?
                   AND b.booking_status IN ('confirmed', 'checked_in')
                   AND b.booked_start_time < ?
                   AND b.booked_end_time > ?
              ) AS has_booking
         FROM rooms r
        WHERE r.apartment_id = ?
          AND r.room_type_id = ?
        ORDER BY r.room_number ASC`,
      [
        booking.booked_end_time,
        booking.booked_start_time,
        bookingId,
        booking.booked_end_time,
        booking.booked_start_time,
        booking.apartment_id,
        roomTypeId,
      ],
    );

    return {
      booking_id: bookingId,
      room_type_id: roomTypeId,
      rooms: rows.map((row: any) => {
        const reason = this.resolveReason(row);
        return {
          room_id: Number(row.room_id),
          room_number: row.room_number,
          status: row.status,
          housekeeping: row.housekeeping,
          is_available: reason === 'available',
          reason_code: reason,
          reason: this.reasonLabel(reason),
        };
      }),
    };
  }

  private resolveReason(row: any): RoomCandidateReason {
    if (row.deleted_at || Number(row.is_hidden) === 1) return 'hidden';
    if (row.status === 'maintenance') return 'maintenance';
    if (row.status === 'inactive') return 'inactive';
    if (row.status !== 'available') return 'occupied';
    if (row.housekeeping !== 'clean') return 'dirty';
    if (Number(row.has_block) > 0) return 'blocked';
    if (Number(row.has_booking) > 0) return 'occupied';
    return 'available';
  }

  private reasonLabel(reason: RoomCandidateReason): string {
    switch (reason) {
      case 'maintenance': return 'Đang bảo trì';
      case 'inactive': return 'Ngừng hoạt động';
      case 'dirty': return 'Chưa dọn phòng';
      case 'blocked': return 'Đang bị chặn lịch';
      case 'occupied': return 'Đang có khách hoặc đã được giữ';
      case 'hidden': return 'Đang ẩn';
      default: return 'Sẵn sàng nhận phòng';
    }
  }
}