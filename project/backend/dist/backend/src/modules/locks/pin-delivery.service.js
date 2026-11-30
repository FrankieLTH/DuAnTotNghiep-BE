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
var PinDeliveryService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.PinDeliveryService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("typeorm");
const customer_mail_service_1 = require("../customer/customer-mail.service");
let PinDeliveryService = PinDeliveryService_1 = class PinDeliveryService {
    constructor(db, mail) {
        this.db = db;
        this.mail = mail;
        this.logger = new common_1.Logger(PinDeliveryService_1.name);
    }
    formatBangkok(value) {
        const date = new Date(value);
        if (!Number.isFinite(date.getTime()))
            return '';
        const local = new Date(date.getTime() + 7 * 60 * 60 * 1000);
        return local.toISOString().slice(0, 16).replace('T', ' ');
    }
    bookerEmail(raw) {
        try {
            const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
            const email = data?.booker?.email;
            return typeof email === 'string' && email.includes('@') ? email : null;
        }
        catch {
            return null;
        }
    }
    async audit(actor, bookingId, action, value) {
        try {
            await this.db.query(`INSERT INTO audit_logs (actor, action, entity_type, entity_id, new_value) VALUES (?, ?, 'lock_pin', ?, ?)`, [actor, action, bookingId, JSON.stringify(value)]);
        }
        catch (error) {
            this.logger.warn(`Audit ${action} for booking ${bookingId} failed: ${error.message}`);
        }
    }
    async ensureAndSend(bookingId, actor = 'system', throwOnMailError = false) {
        const [booking] = await this.db.query(`SELECT b.id, b.booking_code, b.booking_status, b.verification_status,
              b.booked_start_time, b.booked_end_time, b.lock_email, b.customer_id, b.checkout_data,
              c.email AS customer_email, c.full_name AS customer_name
       FROM BOOKINGS b LEFT JOIN CUSTOMER c ON c.customer_id = b.customer_id
       WHERE b.id = ?`, [bookingId]);
        if (!booking)
            throw new common_1.NotFoundException(`Không tìm thấy đơn #${bookingId}`);
        if (!['confirmed', 'checked_in'].includes(booking.booking_status)) {
            return { sent: false, reason: 'NOT_CONFIRMED' };
        }
        if (booking.verification_status !== 'passed') {
            return { sent: false, reason: 'VERIFICATION_PENDING' };
        }
        const [room] = await this.db.query(`SELECT br.room_id, r.room_number
       FROM Booking_rooms br LEFT JOIN rooms r ON r.id = br.room_id
       WHERE br.bookings_id = ? AND br.room_id IS NOT NULL LIMIT 1`, [bookingId]);
        if (!room?.room_id)
            return { sent: false, reason: 'NO_ROOM' };
        const [lock] = await this.db.query(`SELECT id FROM locks WHERE room_id = ? AND deleted_at IS NULL LIMIT 1`, [room.room_id]);
        if (!lock)
            return { sent: false, reason: 'NO_LOCK' };
        let [pin] = await this.db.query(`SELECT id, pin, status FROM lock_pin
       WHERE booking_id = ? AND lock_id = ? AND status IN ('active', 'sent')
       ORDER BY id DESC LIMIT 1`, [bookingId, lock.id]);
        if (!pin) {
            const value = String(Math.floor(100000 + Math.random() * 900000));
            const result = await this.db.query(`INSERT INTO lock_pin
           (booking_id, lock_id, pin, lock_pin_start_time, lock_pin_end_time, status, created_at)
         VALUES (?, ?, ?, ?, ?, 'sent', NOW())`, [bookingId, lock.id, value, booking.booked_start_time, booking.booked_end_time]);
            pin = { id: result.insertId, pin: value, status: 'sent' };
        }
        else if (pin.status !== 'sent') {
            await this.db.query(`UPDATE lock_pin SET status = 'sent' WHERE id = ?`, [pin.id]);
        }
        const email = booking.lock_email || booking.customer_email || this.bookerEmail(booking.checkout_data);
        if (!email) {
            await this.audit(actor, bookingId, 'SEND_LOCK_PIN_SKIPPED', { reason: 'NO_EMAIL', pin_id: pin.id });
            return { sent: false, reason: 'NO_EMAIL', pin: pin.pin };
        }
        const roomNumber = room.room_number || `#${room.room_id}`;
        const start = this.formatBangkok(booking.booked_start_time);
        const end = this.formatBangkok(booking.booked_end_time);
        const name = booking.customer_name || 'Quý khách';
        const text = [
            `Xin chào ${name},`,
            `Đơn ${booking.booking_code} đã được xác nhận.`,
            `Phòng: ${roomNumber}`,
            `Mã PIN nhận phòng: ${pin.pin}`,
            `Hiệu lực: ${start} đến ${end}`,
            `Vui lòng nhập mã tại khóa cửa. Không chia sẻ mã này với người khác.`,
        ].join('\n');
        const html = `<div style="font-family:sans-serif;max-width:520px;margin:auto;padding:20px;border:1px solid #E8DFD1;border-radius:12px;background:#FAF8F5;">
      <h2 style="color:#C85A32;margin-top:0;">Đồi Bông Gòn</h2>
      <p>Xin chào <strong>${name}</strong>,</p>
      <p>Đơn <strong>${booking.booking_code}</strong> đã được xác nhận.</p>
      <p>Phòng: <strong>${roomNumber}</strong></p>
      <div style="text-align:center;margin:24px 0;">
        <span style="font-size:30px;font-weight:bold;letter-spacing:6px;color:#C85A32;background:#FFF;padding:12px 24px;border-radius:8px;border:1px dashed #C85A32;">${pin.pin}</span>
      </div>
      <p>Hiệu lực: ${start} đến ${end}</p>
      <p style="color:#8C7A70;font-size:12px;">Vui lòng nhập mã tại khóa cửa. Không chia sẻ mã này với người khác.</p>
    </div>`;
        try {
            await this.mail.send(email, `Mã PIN nhận phòng · ${booking.booking_code}`, text, html);
        }
        catch (error) {
            await this.audit(actor, bookingId, 'SEND_LOCK_PIN_FAILED', {
                email, room: roomNumber, error: error.message,
            });
            if (throwOnMailError)
                throw error;
            this.logger.warn(`PIN email failed for booking ${bookingId}: ${error.message}`);
            return { sent: false, reason: 'MAIL_FAILED', pin: pin.pin };
        }
        await this.audit(actor, bookingId, 'SEND_LOCK_PIN_EMAIL', {
            email, room: roomNumber, lock_id: lock.id, pin_id: pin.id,
        });
        return { sent: true, email, pin: pin.pin, room_number: roomNumber, lock_id: lock.id };
    }
};
exports.PinDeliveryService = PinDeliveryService;
exports.PinDeliveryService = PinDeliveryService = PinDeliveryService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeorm_1.DataSource, customer_mail_service_1.CustomerMailService])
], PinDeliveryService);
//# sourceMappingURL=pin-delivery.service.js.map