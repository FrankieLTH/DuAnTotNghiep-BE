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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var AutoRoomAssignmentService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AutoRoomAssignmentService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("typeorm");
const dayjs_1 = __importDefault(require("dayjs"));
const audit_log_service_1 = require("./audit-log.service");
let AutoRoomAssignmentService = AutoRoomAssignmentService_1 = class AutoRoomAssignmentService {
    constructor(dataSource, auditLogService) {
        this.dataSource = dataSource;
        this.auditLogService = auditLogService;
        this.logger = new common_1.Logger(AutoRoomAssignmentService_1.name);
        this.emergencyAlerts = [];
    }
    async assignRoomsOnPaymentSuccess(bookingId, actor = 'system_payment_webhook') {
        const queryRunner = this.dataSource.createQueryRunner();
        await queryRunner.connect();
        await queryRunner.startTransaction();
        try {
            const [booking] = await queryRunner.query(`SELECT id, booking_code, booking_type, booked_start_time, booked_end_time, 
                booking_status, verification_status, customer_id
         FROM BOOKINGS WHERE id = ? FOR UPDATE`, [bookingId]);
            if (!booking) {
                throw new common_1.BadRequestException(`Không tìm thấy đơn đặt phòng #${bookingId}`);
            }
            if (booking.booking_status === 'confirmed') {
                await queryRunner.commitTransaction();
                return { message: 'Đơn hàng đã được gán phòng và xác nhận trước đó', booking_id: bookingId };
            }
            const bookingRooms = await queryRunner.query(`SELECT id, room_types_id, room_id FROM Booking_rooms WHERE bookings_id = ?`, [bookingId]);
            if (!bookingRooms || bookingRooms.length === 0) {
                throw new common_1.BadRequestException(`Đơn #${bookingId} chưa có danh sách phòng yêu cầu (Booking_rooms trống)`);
            }
            const assignedRooms = [];
            const usedRoomIds = new Set();
            for (const br of bookingRooms) {
                const vacantRooms = await queryRunner.query(`SELECT r.id, r.room_number, r.status
           FROM rooms r
           WHERE r.room_type_id = ?
             AND r.status = 'available'
             AND r.is_hidden = 0
             AND r.deleted_at IS NULL
             AND r.housekeeping = 'clean'
             AND r.id NOT IN (
               SELECT DISTINCT br2.room_id
               FROM Booking_rooms br2
               JOIN BOOKINGS b2 ON br2.bookings_id = b2.id
               WHERE br2.room_id IS NOT NULL
                 AND b2.id != ?
                 AND b2.booking_status NOT IN ('cancelled', 'expired', 'rejected')
                 AND (b2.booked_start_time < ? AND b2.booked_end_time > ?)
             )
           ORDER BY r.id ASC
           LIMIT 10
           FOR UPDATE`, [br.room_types_id, bookingId, booking.booked_end_time, booking.booked_start_time]);
                const chosenRoom = (vacantRooms || []).find((r) => !usedRoomIds.has(Number(r.id)));
                if (!chosenRoom) {
                    throw new common_1.ConflictException(`Hết phòng trống thuộc loại phòng #${br.room_types_id} trong khung giờ ${booking.booked_start_time} - ${booking.booked_end_time}`);
                }
                usedRoomIds.add(Number(chosenRoom.id));
                await queryRunner.query(`UPDATE Booking_rooms SET room_id = ? WHERE id = ?`, [chosenRoom.id, br.id]);
                assignedRooms.push({
                    booking_room_id: br.id,
                    room_types_id: br.room_types_id,
                    room_id: chosenRoom.id,
                    room_number: chosenRoom.room_number,
                });
            }
            await queryRunner.query(`UPDATE BOOKINGS SET booking_status = 'confirmed', updated_at = NOW() WHERE id = ?`, [bookingId]);
            await this.auditLogService.log({
                actor,
                action: 'AUTO_ASSIGN_ROOMS_SUCCESS',
                entity_type: 'BOOKINGS',
                entity_id: bookingId,
                old_value: { booking_status: booking.booking_status },
                new_value: { booking_status: 'confirmed', assigned_rooms: assignedRooms },
            });
            await queryRunner.commitTransaction();
            this.logger.log(`Tự động gán phòng thành công cho đơn #${bookingId}: ${JSON.stringify(assignedRooms)}`);
            return {
                success: true,
                booking_id: bookingId,
                status: 'confirmed',
                assigned_rooms: assignedRooms,
            };
        }
        catch (err) {
            await queryRunner.rollbackTransaction();
            this.logger.error(`Lỗi tự động gán phòng cho đơn #${bookingId}: ${err.message}`, err.stack);
            throw err;
        }
        finally {
            await queryRunner.release();
        }
    }
    async handleRoomMaintenance(roomId, actor = 'manager_user') {
        const queryRunner = this.dataSource.createQueryRunner();
        await queryRunner.connect();
        await queryRunner.startTransaction();
        try {
            await queryRunner.query(`UPDATE rooms SET status = 'maintenance' WHERE id = ?`, [roomId]);
            const affectedBookings = await queryRunner.query(`SELECT b.id AS booking_id, b.booking_code, b.booking_status, b.booked_start_time, 
                b.booked_end_time, br.id AS booking_room_id, br.room_types_id, r.room_number
         FROM Booking_rooms br
         JOIN BOOKINGS b ON br.bookings_id = b.id
         JOIN rooms r ON br.room_id = r.id
         WHERE br.room_id = ?
           AND b.booking_status IN ('confirmed', 'checked_in')
           AND b.booked_end_time > NOW()
         FOR UPDATE`, [roomId]);
            const reassignedResults = [];
            for (const item of affectedBookings) {
                const alternateRooms = await queryRunner.query(`SELECT r.id, r.room_number
           FROM rooms r
           WHERE r.room_type_id = ?
             AND r.id != ?
             AND r.status = 'available'
             AND r.is_hidden = 0
             AND r.deleted_at IS NULL
             AND r.housekeeping = 'clean'
             AND r.id NOT IN (
               SELECT DISTINCT br2.room_id
               FROM Booking_rooms br2
               JOIN BOOKINGS b2 ON br2.bookings_id = b2.id
               WHERE br2.room_id IS NOT NULL
                 AND b2.id != ?
                 AND b2.booking_status NOT IN ('cancelled', 'expired', 'rejected')
                 AND (b2.booked_start_time < ? AND b2.booked_end_time > ?)
             )
           ORDER BY r.id ASC
           LIMIT 1
           FOR UPDATE`, [item.room_types_id, roomId, item.booking_id, item.booked_end_time, item.booked_start_time]);
                if (alternateRooms && alternateRooms.length > 0) {
                    const newRoom = alternateRooms[0];
                    await queryRunner.query(`UPDATE Booking_rooms SET room_id = ? WHERE id = ?`, [newRoom.id, item.booking_room_id]);
                    await queryRunner.query(`UPDATE lock_pin SET status = 'reassigned', updated_at = NOW() WHERE booking_id = ?`, [item.booking_id]);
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
                }
                else {
                    const alertObj = {
                        id: `ALERT_${Date.now()}_${item.booking_id}`,
                        booking_id: item.booking_id,
                        booking_code: item.booking_code,
                        room_types_id: item.room_types_id,
                        previous_room_id: roomId,
                        reason: `Phòng ${item.room_number} bảo trì nhưng KHÔNG CÒN phòng trống cùng loại trong khung giờ ${(0, dayjs_1.default)(item.booked_start_time).format('DD/MM/YYYY HH:mm')} - ${(0, dayjs_1.default)(item.booked_end_time).format('DD/MM/YYYY HH:mm')}`,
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
                room_id: roomId,
                status: 'maintenance',
                affected_count: affectedBookings.length,
                results: reassignedResults,
            };
        }
        catch (err) {
            await queryRunner.rollbackTransaction();
            throw err;
        }
        finally {
            await queryRunner.release();
        }
    }
    getEmergencyAlerts() {
        return this.emergencyAlerts;
    }
    dismissAlert(alertId) {
        this.emergencyAlerts = this.emergencyAlerts.filter((a) => a.id !== alertId);
        return { success: true, alertId };
    }
};
exports.AutoRoomAssignmentService = AutoRoomAssignmentService;
exports.AutoRoomAssignmentService = AutoRoomAssignmentService = AutoRoomAssignmentService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeorm_1.DataSource,
        audit_log_service_1.AuditLogService])
], AutoRoomAssignmentService);
//# sourceMappingURL=auto-room-assignment.service.js.map