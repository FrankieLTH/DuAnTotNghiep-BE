"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminRoomCandidatesService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("typeorm");
let AdminRoomCandidatesService = class AdminRoomCandidatesService {
    constructor(dataSource) {
        this.dataSource = dataSource;
    }
    async getCandidates(bookingId, staff, requestedRoomTypeId) {
        const [booking] = await this.dataSource.query(`SELECT id, apartment_id, booked_start_time, booked_end_time
         FROM bookings WHERE id = ?`, [bookingId]);
        if (!booking)
            throw new common_1.NotFoundException(`Không tìm thấy đơn #${bookingId}`);
        if (staff.role === 'manager' && Number(staff.apartmentId) !== Number(booking.apartment_id)) {
            throw new common_1.ForbiddenException('Đơn đặt phòng không thuộc chi nhánh bạn quản lý.');
        }
        const [line] = await this.dataSource.query(`SELECT room_types_id FROM booking_rooms WHERE bookings_id = ? ORDER BY id LIMIT 1`, [bookingId]);
        const roomTypeId = Number(requestedRoomTypeId || line?.room_types_id || 0);
        if (!roomTypeId)
            throw new common_1.NotFoundException('Đơn chưa có loại phòng để tìm phòng ứng viên.');
        const rows = await this.dataSource.query(`SELECT r.id AS room_id,
              r.room_number,
              r.status,
              r.housekeeping,
              r.is_hidden,
              r.deleted_at,
              EXISTS (
                SELECT 1 FROM room_blocks rb
                 WHERE rb.room_id = r.id
                   AND rb.from_at < ?
                   AND (rb.to_at IS NULL OR rb.to_at > ?)
              ) AS has_block,
              EXISTS (
                SELECT 1
                  FROM booking_rooms br
                  JOIN bookings b ON b.id = br.bookings_id
                 WHERE br.room_id = r.id
                   AND b.id <> ?
                   AND b.booking_status IN ('confirmed', 'checked_in')
                   AND b.booked_start_time < ?
                   AND b.booked_end_time > ?
              ) AS has_booking
         FROM rooms r
        WHERE r.apartment_id = ?
          AND r.room_type_id = ?
        ORDER BY r.room_number ASC`, [
            booking.booked_end_time,
            booking.booked_start_time,
            bookingId,
            booking.booked_end_time,
            booking.booked_start_time,
            booking.apartment_id,
            roomTypeId,
        ]);
        return {
            booking_id: bookingId,
            room_type_id: roomTypeId,
            rooms: rows.map((row) => {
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
    resolveReason(row) {
        if (row.deleted_at || Number(row.is_hidden) === 1)
            return 'hidden';
        if (row.status === 'maintenance')
            return 'maintenance';
        if (row.status === 'inactive')
            return 'inactive';
        if (row.status !== 'available')
            return 'occupied';
        if (row.housekeeping !== 'clean')
            return 'dirty';
        if (Number(row.has_block) > 0)
            return 'blocked';
        if (Number(row.has_booking) > 0)
            return 'occupied';
        return 'available';
    }
    reasonLabel(reason) {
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
};
exports.AdminRoomCandidatesService = AdminRoomCandidatesService;
exports.AdminRoomCandidatesService = AdminRoomCandidatesService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeorm_1.DataSource])
], AdminRoomCandidatesService);
//# sourceMappingURL=admin-room-candidates.service.js.map