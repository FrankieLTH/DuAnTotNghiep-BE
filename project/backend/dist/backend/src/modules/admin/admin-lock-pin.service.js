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
var AdminLockPinService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminLockPinService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("typeorm");
const audit_log_service_1 = require("./audit-log.service");
const pin_delivery_service_1 = require("../locks/pin-delivery.service");
let AdminLockPinService = AdminLockPinService_1 = class AdminLockPinService {
    constructor(dataSource, auditLogService, pinDelivery) {
        this.dataSource = dataSource;
        this.auditLogService = auditLogService;
        this.pinDelivery = pinDelivery;
        this.logger = new common_1.Logger(AdminLockPinService_1.name);
    }
    async getLockPins(filter) {
        let sql = `
      SELECT 
        lp.id,
        lp.booking_id,
        lp.lock_id,
        lp.pin,
        lp.lock_pin_start_time,
        lp.lock_pin_end_time,
        lp.status AS pin_status,
        b.booking_code,
        b.booking_status,
        b.verification_status,
        b.lock_email,
        c.full_name AS customer_name,
        c.email AS customer_email,
        r.room_number,
        l.cloud_lock_id,
        l.lock_name,
        l.lock_status
      FROM lock_pin lp
      JOIN BOOKINGS b ON lp.booking_id = b.id
      LEFT JOIN CUSTOMER c ON b.customer_id = c.customer_id
      LEFT JOIN locks l ON lp.lock_id = l.id
      LEFT JOIN rooms r ON l.room_id = r.id
      WHERE 1=1
    `;
        const params = [];
        if (filter?.status) {
            sql += ` AND lp.status = ?`;
            params.push(filter.status);
        }
        if (filter?.search) {
            sql += ` AND (b.booking_code LIKE ? OR c.full_name LIKE ? OR r.room_number LIKE ?)`;
            const s = `%${filter.search}%`;
            params.push(s, s, s);
        }
        sql += ` ORDER BY lp.created_at DESC LIMIT 100`;
        return await this.dataSource.query(sql, params);
    }
    async issueOrRegeneratePin(bookingId, lockId, actor) {
        const [booking] = await this.dataSource.query(`SELECT id, booking_code, booking_status, verification_status, 
              booked_start_time, booked_end_time, lock_email, customer_id
       FROM BOOKINGS WHERE id = ?`, [bookingId]);
        if (!booking) {
            throw new common_1.NotFoundException(`Không tìm thấy đơn #${bookingId}`);
        }
        if (booking.booking_status !== 'confirmed') {
            throw new common_1.BadRequestException(`Không thể phát mã khóa: Đơn hàng #${booking.booking_code} chưa được thanh toán thành công (Trạng thái hiện tại: ${booking.booking_status}).`);
        }
        if (booking.verification_status !== 'passed') {
            throw new common_1.BadRequestException(`Không thể phát mã khóa: Hồ sơ giấy tờ của đơn #${booking.booking_code} chưa được duyệt đạt (Trạng thái hiện tại: ${booking.verification_status}).`);
        }
        const newPin = Math.floor(100000 + Math.random() * 900000).toString();
        const startTime = booking.booked_start_time;
        const endTime = booking.booked_end_time;
        const [existing] = await this.dataSource.query(`SELECT id FROM lock_pin WHERE booking_id = ? AND lock_id = ?`, [bookingId, lockId]);
        if (existing) {
            await this.dataSource.query(`UPDATE lock_pin 
         SET pin = ?, lock_pin_start_time = ?, lock_pin_end_time = ?, status = 'sent'
         WHERE id = ?`, [newPin, startTime, endTime, existing.id]);
        }
        else {
            await this.dataSource.query(`INSERT INTO lock_pin (booking_id, lock_id, pin, lock_pin_start_time, lock_pin_end_time, status, created_at)
         VALUES (?, ?, ?, ?, ?, 'sent', NOW())`, [bookingId, lockId, newPin, startTime, endTime]);
        }
        await this.auditLogService.log({
            actor,
            action: existing ? 'REGENERATE_LOCK_PIN' : 'ISSUE_NEW_LOCK_PIN',
            entity_type: 'lock_pin',
            entity_id: bookingId,
            new_value: { pin: '******', lock_id: lockId, status: 'sent' },
        });
        const delivery = await this.pinDelivery.ensureAndSend(bookingId, actor, false);
        return {
            success: true,
            booking_id: bookingId,
            lock_id: lockId,
            pin: newPin,
            status: 'sent',
            email_sent: delivery.sent,
            email: delivery.sent ? delivery.email : null,
            message: delivery.sent
                ? `Đã cấp mã PIN và gửi tới email ${delivery.email}.`
                : `Đã cấp mã PIN nhưng chưa gửi được email (${delivery.reason}).`,
        };
    }
    async revokePin(bookingId, reason, actor) {
        await this.dataSource.query(`UPDATE lock_pin SET status = 'revoked', updated_at = NOW() WHERE booking_id = ?`, [bookingId]);
        await this.auditLogService.log({
            actor,
            action: 'REVOKE_LOCK_PIN',
            entity_type: 'lock_pin',
            entity_id: bookingId,
            new_value: { status: 'revoked', reason },
        });
        return {
            success: true,
            booking_id: bookingId,
            status: 'revoked',
            message: `Đã thu hồi mã khóa của đơn #${bookingId} thành công.`,
        };
    }
    async resendPinEmail(bookingId, actor) {
        const delivery = await this.pinDelivery.ensureAndSend(bookingId, actor, true);
        if (!delivery.sent) {
            const reasons = {
                NOT_CONFIRMED: 'Đơn chưa được xác nhận thanh toán.',
                VERIFICATION_PENDING: 'Hồ sơ giấy tờ chưa được duyệt đạt.',
                NO_ROOM: 'Đơn chưa được gán phòng.',
                NO_LOCK: 'Phòng chưa được gán khóa.',
                NO_EMAIL: 'Đơn chưa có email người nhận.',
                MAIL_FAILED: 'Chưa gửi được email PIN. Vui lòng kiểm tra cấu hình SMTP.',
            };
            throw new common_1.BadRequestException(reasons[delivery.reason] || 'Chưa thể gửi mã PIN.');
        }
        return {
            success: true,
            email: delivery.email,
            room_number: delivery.room_number,
            message: `Đã gửi mã PIN phòng ${delivery.room_number || ''} tới email ${delivery.email}.`,
        };
    }
};
exports.AdminLockPinService = AdminLockPinService;
exports.AdminLockPinService = AdminLockPinService = AdminLockPinService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeorm_1.DataSource,
        audit_log_service_1.AuditLogService,
        pin_delivery_service_1.PinDeliveryService])
], AdminLockPinService);
//# sourceMappingURL=admin-lock-pin.service.js.map