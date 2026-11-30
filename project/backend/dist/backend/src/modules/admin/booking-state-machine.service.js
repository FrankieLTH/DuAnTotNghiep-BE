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
var BookingStateMachineService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.BookingStateMachineService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("typeorm");
const index_1 = require("../../../../shared/index");
const audit_log_service_1 = require("./audit-log.service");
const realtime_sync_service_1 = require("./realtime-sync.service");
let BookingStateMachineService = BookingStateMachineService_1 = class BookingStateMachineService {
    constructor(dataSource, auditLogService, realtimeSyncService) {
        this.dataSource = dataSource;
        this.auditLogService = auditLogService;
        this.realtimeSyncService = realtimeSyncService;
        this.logger = new common_1.Logger(BookingStateMachineService_1.name);
    }
    async transitionStatus(bookingId, targetStatus, actor, options) {
        const isExternalRunner = !!options?.existingQueryRunner;
        const queryRunner = options?.existingQueryRunner || this.dataSource.createQueryRunner();
        if (!isExternalRunner) {
            await queryRunner.connect();
            await queryRunner.startTransaction();
        }
        try {
            const [booking] = await queryRunner.query(`SELECT id, booking_code, booking_status, apartment_id, customer_id 
         FROM BOOKINGS 
         WHERE id = ? 
         FOR UPDATE`, [bookingId]);
            if (!booking) {
                throw new common_1.NotFoundException(`Không tìm thấy đơn đặt phòng #${bookingId}`);
            }
            const currentStatus = booking.booking_status;
            if (!(0, index_1.isValidStatusTransition)(currentStatus, targetStatus)) {
                throw new common_1.ConflictException(`Trạng thái chuyển đổi không hợp lệ từ '${currentStatus}' sang '${targetStatus}'. Trạng thái này bị từ chối theo quy tắc State Machine.`);
            }
            if (currentStatus === targetStatus) {
                if (!isExternalRunner) {
                    await queryRunner.commitTransaction();
                }
                return {
                    bookingId,
                    oldStatus: currentStatus,
                    newStatus: targetStatus,
                    success: true,
                };
            }
            await queryRunner.query(`UPDATE BOOKINGS 
         SET booking_status = ?, updated_at = NOW() 
         WHERE id = ?`, [targetStatus, bookingId]);
            await this.auditLogService.log({
                actor,
                action: `TRANSITION_${currentStatus.toUpperCase()}_TO_${targetStatus.toUpperCase()}`,
                entity_type: 'BOOKINGS',
                entity_id: bookingId,
                old_value: { booking_status: currentStatus },
                new_value: {
                    booking_status: targetStatus,
                    reason: options?.actionReason,
                    ...options?.customData,
                },
            });
            if (!isExternalRunner) {
                await queryRunner.commitTransaction();
            }
            this.realtimeSyncService.emitPostCommit(index_1.REALTIME_EVENTS.BOOKING_UPDATED, bookingId, {
                apartment_id: booking.apartment_id,
                customer_id: booking.customer_id,
            });
            if (targetStatus === index_1.BookingStatus.CONFIRMED ||
                targetStatus === index_1.BookingStatus.CANCELLED ||
                targetStatus === index_1.BookingStatus.EXPIRED ||
                targetStatus === index_1.BookingStatus.CHECKED_OUT) {
                this.realtimeSyncService.emitPostCommit(index_1.REALTIME_EVENTS.AVAILABILITY_CHANGED, booking.apartment_id, {
                    apartment_id: booking.apartment_id,
                });
            }
            return {
                bookingId,
                oldStatus: currentStatus,
                newStatus: targetStatus,
                success: true,
            };
        }
        catch (err) {
            if (!isExternalRunner) {
                await queryRunner.rollbackTransaction();
            }
            this.logger.error(`Lỗi chuyển trạng thái đơn #${bookingId} sang ${targetStatus}: ${err.message}`);
            throw err;
        }
        finally {
            if (!isExternalRunner) {
                await queryRunner.release();
            }
        }
    }
};
exports.BookingStateMachineService = BookingStateMachineService;
exports.BookingStateMachineService = BookingStateMachineService = BookingStateMachineService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeorm_1.DataSource,
        audit_log_service_1.AuditLogService,
        realtime_sync_service_1.RealtimeSyncService])
], BookingStateMachineService);
//# sourceMappingURL=booking-state-machine.service.js.map