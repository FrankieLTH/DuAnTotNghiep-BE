import { Injectable, Logger, BadRequestException, ConflictException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import dayjs from 'dayjs';
import { AuditLogService } from './audit-log.service';
import { nearbyRooms } from '@shared/front-desk';
import { record } from './property.service';

export interface EmergencyAlert {
  id: string;
  booking_id: number;
  booking_code?: string;
  room_types_id: number;
  room_type_name?: string;
  previous_room_id: number;
  reason: string;
  created_at: string;
  severity: 'URGENT' | 'HIGH';
}

interface BookingToAssign {
  id: number;
  apartment_id: number;
  booking_status: string;
  booked_start_time: Date | string;
  booked_end_time: Date | string;
}

@Injectable()
export class AutoRoomAssignmentService {
  private readonly logger = new Logger(AutoRoomAssignmentService.name);
  private emergencyAlerts: EmergencyAlert[] = [];

  constructor(
    private readonly dataSource: DataSource,
    private readonly auditLogService: AuditLogService,
  ) {}

  async assignRoomsOnPaymentSuccess(bookingId: number, actor = 'system_payment_webhook') {
    const assigned = await this.dataSource.transaction('READ COMMITTED', async manager => {
      const [booking]: BookingToAssign[] = await manager.query(
        'SELECT id, apartment_id, booking_status, booked_start_time, booked_end_time FROM bookings WHERE id = ? FOR UPDATE',
        [bookingId],
      );
      if (!booking) throw new BadRequestException(`Không tìm thấy đơn đặt phòng #${bookingId}`);
      if (booking.booking_status === 'confirmed') return null;
      if (booking.booking_status !== 'pending_payment') {
        throw new ConflictException('Chỉ có thể gán phòng cho đơn đang chờ thanh toán.');
      }

      return this.assignRoomsWithinTransaction(manager, booking, []);
    });

    if (!assigned) {
      return { message: 'Đơn hàng đã được gán phòng và xác nhận trước đó', booking_id: bookingId };
    }
    await this.auditLogService.log({
      actor,
      action: 'AUTO_ASSIGN_ROOMS_SUCCESS',
      entity_type: 'BOOKINGS',
      entity_id: bookingId,
      old_value: { booking_status: 'pending_payment' },
      new_value: { booking_status: 'confirmed', assigned_rooms: assigned },
    });
    this.logger.log(`Tự động gán phòng thành công cho đơn #${bookingId}`);
    return { success: true, booking_id: bookingId, status: 'confirmed', assigned_rooms: assigned };
  }

  /** The caller holds a lock on the booking and owns the transaction. */
  async assignRoomsWithinTransaction(manager: EntityManager, booking: BookingToAssign, roomIds: number[]) {
    const slots: Array<{ id: number; room_types_id: number; room_id: number | null }> = await manager.query(
      'SELECT id, room_types_id, room_id FROM booking_rooms WHERE bookings_id = ? ORDER BY id FOR UPDATE',
      [booking.id],
    );
    if (!slots.length) throw new BadRequestException('Đơn chưa có danh sách phòng để gán.');
    if (roomIds.length && roomIds.length !== slots.length) {
      throw new BadRequestException('Số phòng đã chọn không khớp số phòng của đơn.');
    }

    const selectedIds = slots.map((slot, index) => roomIds.length ? roomIds[index] : slot.room_id);
    const presets = selectedIds.filter((id): id is number => id !== null);
    if (presets.some(id => !Number.isInteger(id) || id < 1) || new Set(presets).size !== presets.length) {
      throw new BadRequestException('Phòng đã chọn không hợp lệ hoặc bị trùng.');
    }

    const typeIds = [...new Set(slots.map(slot => slot.room_types_id))];
    // Lock candidate rooms in a consistent order before checking overlap with other bookings.
    const rooms: Array<{
      room_id: number; room_type_id: number; parent_id: number | null; room_number: string;
      floor: number;
      status: string; housekeeping: string; is_hidden: number; deleted_at: Date | null;
    }> = await manager.query(
      `SELECT r.room_id, r.room_type_id, rt.parent_id, r.room_number, r.status,r.floor,
              r.housekeeping, r.is_hidden, r.deleted_at
       FROM rooms r JOIN room_types rt ON rt.id = r.room_type_id
       WHERE r.apartment_id = ? AND (r.room_type_id IN (?) OR r.room_id IN (?))
       ORDER BY r.room_id FOR UPDATE`,
      [booking.apartment_id, typeIds, presets.length ? presets : [0]],
    );
    if (!rooms.length) throw new ConflictException('Không có phòng phù hợp tại chi nhánh của đơn.');
    const immediate = new Date(booking.booked_start_time).getTime() <= Date.now();

    const candidateIds = rooms.map(room => room.room_id);
    const unavailable: Array<{ room_id: number }> = await manager.query(
      `SELECT br.room_id FROM booking_rooms br JOIN bookings b ON b.id = br.bookings_id
       WHERE br.room_id IN (?) AND b.id <> ?
         AND ((b.booked_start_time < ? AND b.booked_end_time > ?) OR (?=1 AND b.booking_status='checked_in'))
         AND (b.booking_status IN ('confirmed', 'checked_in')
           OR (b.booking_status IN ('draft', 'pending_payment')
             AND (b.hold_expires_at IS NULL OR b.hold_expires_at > NOW())))
       UNION
       SELECT b.room_id FROM bookings b
       WHERE b.room_id IN (?) AND b.id <> ?
         AND ((b.booked_start_time < ? AND b.booked_end_time > ?) OR (?=1 AND b.booking_status='checked_in'))
         AND (b.booking_status IN ('confirmed', 'checked_in')
           OR (b.booking_status IN ('draft', 'pending_payment')
             AND (b.hold_expires_at IS NULL OR b.hold_expires_at > NOW())))
       UNION
       SELECT room_id FROM room_blocks
       WHERE room_id IN (?) AND from_at < ? AND (to_at IS NULL OR to_at > ?)`,
      [candidateIds, booking.id, booking.booked_end_time, booking.booked_start_time, Number(immediate),
        candidateIds, booking.id, booking.booked_end_time, booking.booked_start_time, Number(immediate),
        candidateIds, booking.booked_end_time, booking.booked_start_time],
    );
    const unavailableIds = new Set(unavailable.map(room => room.room_id));
    const ready = (r: typeof rooms[number]) => !r.is_hidden && !r.deleted_at &&
      !['maintenance','inactive'].includes(r.status) && !unavailableIds.has(r.room_id) &&
      (!immediate || (r.status==='available' && r.housekeeping==='clean'));
    const pools = slots.map((slot,index) => rooms.filter(r => ready(r) &&
      (selectedIds[index] ? r.room_id===selectedIds[index] &&
        (r.room_type_id===slot.room_types_id || r.parent_id===slot.room_types_id) : r.room_type_id===slot.room_types_id))
      .map(r => ({...r,id:r.room_id,roomNumber:r.room_number})));
    const nearby = nearbyRooms(pools);
    if (nearby.length!==slots.length) throw new ConflictException('Không còn đủ phòng sẵn sàng cho khung giờ của đơn.');
    const assigned = [];

    for (const [index, slot] of slots.entries()) {
      const selectedId = selectedIds[index];
      const selected = selectedId == null ? undefined : rooms.find(room => room.room_id === selectedId);
      if (selectedId != null) {
        if (!selected || (selected.room_type_id !== slot.room_types_id && selected.parent_id !== slot.room_types_id)) {
          throw new BadRequestException('Phòng đã chọn không đúng chi nhánh hoặc loại phòng.');
        }
        if (selected.is_hidden || selected.deleted_at || ['maintenance', 'inactive'].includes(selected.status) ||
            unavailable.some(room => room.room_id === selectedId)) {
          throw new ConflictException(`Phòng ${selected.room_number} không còn trống trong khung giờ của đơn.`);
        }
      }

      const room = selected ?? nearby[index];
      if (!room) throw new ConflictException(`Hết phòng trống thuộc loại phòng #${slot.room_types_id}.`);

      unavailableIds.add(room.room_id);
      await manager.query('UPDATE booking_rooms SET room_id = ? WHERE id = ?', [room.room_id, slot.id]);
      assigned.push({ booking_room_id: slot.id, room_types_id: slot.room_types_id, room_id: room.room_id, room_number: room.room_number });
    }

    await manager.query(
      "UPDATE bookings SET booking_status = 'confirmed', hold_expires_at = NULL, updated_at = NOW() WHERE id = ?",
      [booking.id],
    );
    return assigned;
  }

  private async endMaintenance(manager: EntityManager, room: {id:number;status:string}, actor:string, reason?:string) {
    const roomId = room.id;
    let nextStatus = room.status;
    if (room.status === 'maintenance') {
      const [activeStay] = await manager.query(
        `SELECT b.id FROM bookings b WHERE b.booking_status='checked_in' AND (
          EXISTS(SELECT 1 FROM booking_rooms br WHERE br.bookings_id=b.id AND br.room_id=?)
          OR (b.room_id=? AND NOT EXISTS(SELECT 1 FROM booking_rooms br WHERE br.bookings_id=b.id))
        ) LIMIT 1`,
        [roomId, roomId],
      );
      nextStatus = activeStay ? 'occupied' : 'available';
    }
    const closeResult = await manager.query(
      `UPDATE room_blocks
       SET to_at = NOW()
       WHERE room_id = ? AND retirement_state IS NULL
         AND from_at <= NOW()
         AND (to_at IS NULL OR to_at > NOW())`,
      [roomId],
    );
    const closedBlocks = Number(closeResult.affectedRows);
    if (nextStatus !== room.status || closedBlocks) {
      await manager.query('UPDATE rooms SET status=?,updated_at=NOW() WHERE room_id=?', [nextStatus, roomId]);
      await record(manager, actor, 'END_ROOM_MAINTENANCE', 'ROOMS', roomId, { status: room.status }, {
        status: nextStatus,
        closed_blocks: closedBlocks,
        reason: reason?.trim() || null,
      });
    }

    return {nextStatus, closedBlocks};
  }

  async endSelected(branch:number, ids:number[], actor:string) {
    if (!Array.isArray(ids) || !ids.length || ids.length > 500 ||
        ids.some(id=>!Number.isSafeInteger(id) || id<1) || new Set(ids).size!==ids.length)
      throw new BadRequestException('Danh sách phòng không hợp lệ.');
    return this.dataSource.transaction(async manager => {
      const rooms = await manager.query(
        'SELECT room_id AS id,status FROM rooms WHERE apartment_id=? AND room_id IN (?) AND deleted_at IS NULL ORDER BY room_id FOR UPDATE',
        [branch, ids],
      );
      if (rooms.length !== ids.length) throw new BadRequestException('Có phòng không thuộc chi nhánh này.');
      for (const room of rooms) {
        const {closedBlocks} = await this.endMaintenance(manager, room, actor);
        if (!closedBlocks && room.status !== 'maintenance')
          throw new ConflictException('Trạng thái bảo trì đã thay đổi. Hãy tải lại sơ đồ.');
      }
      return {ended:rooms.length};
    });
  }

  /**
   * 2. TỰ ĐỘNG GÁN LẠI PHÒNG KHI PHÒNG CHUYỂN SANG BẢO TRÌ
   * Quy tắc: Nếu phòng đã gán chuyển sang bảo trì, hệ thống tự gán lại phòng khác cùng loại còn trống,
   * cập nhật lock_pin. Không còn phòng để gán -> gửi cảnh báo khẩn cho admin và manager.
   */
  async handleRoomMaintenance(
    roomId: number,
    enabled: boolean | undefined = true,
    actor: string = 'manager_user',
    reason?: string,
  ) {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const [room] = await queryRunner.query(
        `SELECT room_id AS id, room_number, status
         FROM rooms
         WHERE room_id = ? AND deleted_at IS NULL
         FOR UPDATE`,
        [roomId],
      );
      if (!room) {
        throw new BadRequestException(`Khong tim thay phong #${roomId}`);
      }

      if (enabled === false) {
        const {nextStatus,closedBlocks} = await this.endMaintenance(queryRunner.manager, room, actor, reason);
        await queryRunner.commitTransaction();
        return {
          success: true,
          room_id: roomId,
          room_number: room.room_number,
          enabled: false,
          status: nextStatus,
          closed_blocks: closedBlocks,
          message: `Đã kết thúc bảo trì phòng ${room.room_number}.`,
        };
      }

      // 1. Cập nhật phòng sang trạng thái maintenance
      await queryRunner.query(
        `UPDATE rooms SET status = 'maintenance', updated_at = NOW() WHERE room_id = ?`,
        [roomId],
      );

      const [activeBlock] = await queryRunner.query(
        `SELECT id
         FROM room_blocks
         WHERE room_id = ?
           AND from_at <= NOW()
           AND (to_at IS NULL OR to_at > NOW())
         LIMIT 1
         FOR UPDATE`,
        [roomId],
      );
      let blockId = activeBlock?.id || null;
      if (!blockId) {
        const blockResult = await queryRunner.query(
          `INSERT INTO room_blocks (room_id, from_at, to_at, reason, created_by, created_at)
           VALUES (?, NOW(), NULL, ?, ?, NOW())`,
          [roomId, reason?.trim() || 'Bao tri tu quan ly phong', actor],
        );
        blockId = blockResult.insertId;
      }

      // 2. Tìm các đơn đặt phòng ĐÃ THANH TOÁN (confirmed, checked_in) hoặc giữ chỗ còn hạn đang chiếm phòng này trong tương lai
      const affectedBookings = await queryRunner.query(
        `SELECT b.id AS booking_id, b.booking_code, b.booking_status, b.booked_start_time, 
                b.booked_end_time, br.id AS booking_room_id, br.room_types_id, r.room_number
         FROM Booking_rooms br
         JOIN BOOKINGS b ON br.bookings_id = b.id
         JOIN rooms r ON br.room_id = r.room_id
         WHERE br.room_id = ?
           AND b.booking_status IN ('confirmed', 'checked_in')
           AND b.booked_end_time > NOW()
         FOR UPDATE`,
        [roomId],
      );

      const reassignedResults: any[] = [];

      for (const item of affectedBookings) {
        // Tìm phòng khác cùng loại còn trống
        const alternateRooms = await queryRunner.query(
          `SELECT r.room_id AS id, r.room_number
           FROM rooms r
           WHERE r.room_type_id = ?
             AND r.room_id != ?
             AND r.status = 'available'
             AND r.is_hidden = 0
             AND r.deleted_at IS NULL
             AND r.housekeeping = 'clean'
             AND r.room_id NOT IN (
               SELECT DISTINCT br2.room_id
               FROM Booking_rooms br2
               JOIN BOOKINGS b2 ON br2.bookings_id = b2.id
               WHERE br2.room_id IS NOT NULL
                 AND b2.id != ?
                 AND b2.booking_status NOT IN ('cancelled', 'expired', 'rejected')
                 AND (b2.booked_start_time < ? AND b2.booked_end_time > ?)
             )
           ORDER BY r.room_id ASC
           LIMIT 1
           FOR UPDATE`,
          [item.room_types_id, roomId, item.booking_id, item.booked_end_time, item.booked_start_time],
        );

        if (alternateRooms && alternateRooms.length > 0) {
          const newRoom = alternateRooms[0];
          // Gán lại phòng
          await queryRunner.query(
            `UPDATE Booking_rooms SET room_id = ? WHERE id = ?`,
            [newRoom.id, item.booking_room_id],
          );

          // Cập nhật lại lock_pin nếu có
          await queryRunner.query(
            `UPDATE lock_pin SET status = 'reassigned' WHERE booking_id = ?`,
            [item.booking_id],
          );

          reassignedResults.push({
            booking_id: item.booking_id,
            booking_code: item.booking_code,
            old_room: item.room_number,
            new_room: newRoom.room_number,
            status: 'REASSIGNED_SUCCESS',
          });

          await this.auditLogService.log({
            actor,
            action: 'AUTO_REASSIGN_MAINTENANCE_ROOM',
            entity_type: 'Booking_rooms',
            entity_id: item.booking_room_id,
            old_value: { room_id: roomId, room_number: item.room_number },
            new_value: { room_id: newRoom.id, room_number: newRoom.room_number },
          });
        } else {
          // KHÔNG CÒN PHÒNG ĐỂ GÁN LẠI -> CẢNH BÁO KHẨN CẤP
          const alertObj: EmergencyAlert = {
            id: `ALERT_${Date.now()}_${item.booking_id}`,
            booking_id: item.booking_id,
            booking_code: item.booking_code,
            room_types_id: item.room_types_id,
            previous_room_id: roomId,
            reason: `Phòng ${item.room_number} bảo trì nhưng KHÔNG CÒN phòng trống cùng loại trong khung giờ ${dayjs(item.booked_start_time).format('DD/MM/YYYY HH:mm')} - ${dayjs(item.booked_end_time).format('DD/MM/YYYY HH:mm')}`,
            created_at: new Date().toISOString(),
            severity: 'URGENT',
          };

          this.emergencyAlerts.unshift(alertObj);

          await this.auditLogService.log({
            actor,
            action: 'EMERGENCY_OVERBOOKING_ALERT',
            entity_type: 'BOOKINGS',
            entity_id: item.booking_id,
            new_value: alertObj,
          });

          reassignedResults.push({
            booking_id: item.booking_id,
            booking_code: item.booking_code,
            status: 'URGENT_NO_ROOM_AVAILABLE',
            alert: alertObj,
          });
        }
      }

      await queryRunner.commitTransaction();

      return {
        success: true,
        room_id: roomId,
        room_number: room.room_number,
        enabled: true,
        status: 'maintenance',
        block_id: blockId,
        affected_count: affectedBookings.length,
        results: reassignedResults,
      };
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * Lấy danh sách cảnh báo khẩn cấp (cho Admin & Manager)
   */
  getEmergencyAlerts(): EmergencyAlert[] {
    return this.emergencyAlerts;
  }

  /**
   * Xóa / giải quyết cảnh báo
   */
  dismissAlert(alertId: string) {
    this.emergencyAlerts = this.emergencyAlerts.filter((a) => a.id !== alertId);
    return { success: true, alertId };
  }
}
