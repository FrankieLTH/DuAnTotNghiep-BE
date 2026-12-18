import {pendingCase} from './maintenance-cases';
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
      `SELECT id, apartment_id, booking_status, booking_type, booked_start_time, booked_end_time
         FROM bookings WHERE id = ?`,
      [bookingId],
    );
    if (!booking) throw new NotFoundException(`Không tìm thấy đơn #${bookingId}`);
    if (staff.role !== 'admin' && Number(staff.apartmentId) !== Number(booking.apartment_id)) {
      throw new ForbiddenException('Đơn đặt phòng không thuộc chi nhánh bạn quản lý.');
    }

    const pending=await this.dataSource.query(`SELECT mc.excluded_rooms FROM maintenance_cases mc JOIN bookings b ON b.id=mc.booking_id WHERE b.id=? AND ${pendingCase}`,[bookingId]);
    const excluded=new Set(pending.flatMap(c=>c.excluded_rooms));
    const [line] = await this.dataSource.query(
      `SELECT room_types_id FROM booking_rooms WHERE bookings_id = ? ORDER BY id LIMIT 1`,
      [bookingId],
    );
    const roomTypeId = Number(requestedRoomTypeId || line?.room_types_id || 0);
    if (!roomTypeId) throw new NotFoundException('Đơn chưa có loại phòng để tìm phòng ứng viên.');
    const now = new Date();
    const inHouse = booking.booking_status==='checked_in';
    const start = inHouse ? now : new Date(booking.booked_start_time);
    const originalEnd = new Date(booking.booked_end_time);
    const end = inHouse && originalEnd<=now && booking.booking_type==='hourly'
      ? new Date(+now+6*3600000) : originalEnd;
    const immediate = start<=now;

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
                  FROM bookings b LEFT JOIN booking_rooms br ON b.id = br.bookings_id
                 WHERE IF(br.id IS NULL,b.room_id,br.room_id) = r.room_id
                   AND b.id <> ?
                   AND (b.booking_status IN ('confirmed','checked_in') OR
                     (b.booking_status IN ('draft','pending_payment') AND b.hold_expires_at>NOW()))
                   AND ((b.booked_start_time < ? AND b.booked_end_time > ?) OR (?=1 AND b.booking_status='checked_in'))
              ) AS has_booking
         FROM rooms r
        WHERE r.apartment_id = ?
          AND r.room_type_id = ?
        ORDER BY r.room_number ASC`,
      [
        end,
        start,
        bookingId,
        end,
        start,
        Number(immediate),
        booking.apartment_id,
        roomTypeId,
      ],
    );

    return {
      booking_id: bookingId,
      room_type_id: roomTypeId,
      rooms: rows.map((row: any) => {
        const reason = excluded.has(row.room_id) ? 'maintenance' : this.resolveReason(row,immediate);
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

  private resolveReason(row: any, immediate: boolean): RoomCandidateReason {
    if (row.deleted_at || Number(row.is_hidden) === 1) return 'hidden';
    if (row.status === 'maintenance') return 'maintenance';
    if (row.status === 'inactive') return 'inactive';
    if (immediate && row.status !== 'available') return 'occupied';
    if (immediate && row.housekeeping !== 'clean') return 'dirty';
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
