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
exports.VoucherService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("typeorm");
let VoucherService = class VoucherService {
    constructor(db) {
        this.db = db;
    }
    vnd(value) {
        return Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    }
    normalize(code) {
        return String(code || '').trim().toUpperCase();
    }
    parseCheckout(raw) {
        if (!raw)
            return {};
        if (typeof raw === 'string') {
            try {
                return JSON.parse(raw) || {};
            }
            catch {
                return {};
            }
        }
        return { ...raw };
    }
    calculate(voucher, orderValue) {
        const order = Math.max(0, Math.round(Number(orderValue) || 0));
        const minOrder = Math.max(0, Number(voucher.min_order_value || 0));
        if (minOrder > 0 && order < minOrder) {
            throw new common_1.BadRequestException(`Đơn tối thiểu ${this.vnd(minOrder)}đ mới dùng được mã này.`);
        }
        let discount = 0;
        if (voucher.discount_type === 'percentage') {
            discount = Math.round((order * Number(voucher.discount_value || 0)) / 100);
            const maxDiscount = Number(voucher.max_discount_amount || 0);
            if (maxDiscount > 0)
                discount = Math.min(discount, maxDiscount);
        }
        else {
            discount = Math.round(Number(voucher.discount_value || 0));
        }
        discount = Math.max(0, Math.min(discount, order));
        return {
            discount_amount: discount,
            final_price: Math.max(0, order - discount),
            order_value: order,
        };
    }
    async validate(manager, code, orderValue, lock = false) {
        const normalized = this.normalize(code);
        if (!normalized)
            throw new common_1.BadRequestException('Vui lòng nhập mã giảm giá.');
        const [voucher] = await manager.query(`SELECT * FROM vouchers WHERE UPPER(code) = ? LIMIT 1${lock ? ' FOR UPDATE' : ''}`, [normalized]);
        if (!voucher)
            throw new common_1.NotFoundException('Mã giảm giá không tồn tại.');
        if (!Number(voucher.is_active))
            throw new common_1.BadRequestException('Mã giảm giá đã ngừng áp dụng.');
        const now = new Date();
        if (voucher.start_date && new Date(voucher.start_date) > now)
            throw new common_1.BadRequestException('Mã giảm giá chưa đến thời gian sử dụng.');
        if (voucher.end_date && new Date(voucher.end_date) < now)
            throw new common_1.BadRequestException('Mã giảm giá đã hết hạn.');
        const usageLimit = Number(voucher.usage_limit || 0);
        if (usageLimit > 0 && Number(voucher.used_count || 0) >= usageLimit)
            throw new common_1.BadRequestException('Mã giảm giá đã hết lượt sử dụng.');
        return { voucher, discount: this.calculate(voucher, orderValue) };
    }
    async listPublic() {
        const rows = await this.db.query(`SELECT * FROM vouchers
       WHERE is_active = 1
         AND (start_date IS NULL OR start_date <= NOW())
         AND (end_date IS NULL OR end_date >= NOW())
         AND (usage_limit IS NULL OR usage_limit = 0 OR used_count < usage_limit)
       ORDER BY discount_value DESC, id ASC
       LIMIT 50`);
        return rows.map((voucher) => ({
            id: voucher.id,
            code: voucher.code,
            title: voucher.title || voucher.code,
            discount_type: voucher.discount_type,
            discount_value: Number(voucher.discount_value),
            max_discount_amount: Number(voucher.max_discount_amount || 0),
            min_order_value: Number(voucher.min_order_value || 0),
            start_date: voucher.start_date,
            end_date: voucher.end_date,
        }));
    }
    async preview(code, orderValue) {
        const { voucher, discount } = await this.validate(this.db.manager, code, orderValue, false);
        return {
            voucher_id: voucher.id,
            code: voucher.code,
            title: voucher.title || voucher.code,
            discount_amount: discount.discount_amount,
            final_price: discount.final_price,
            order_value: discount.order_value,
        };
    }
    async applyToBooking(customerId, bookingId, code) {
        return this.db.transaction(async (manager) => {
            const [booking] = await manager.query(`SELECT id, customer_id, booking_status, total_price, discount_amount, voucher_id, checkout_data
         FROM BOOKINGS WHERE id = ? AND customer_id = ? FOR UPDATE`, [bookingId, customerId]);
            if (!booking)
                throw new common_1.NotFoundException('Không tìm thấy đơn đặt phòng.');
            if (!['draft', 'pending_payment'].includes(booking.booking_status)) {
                throw new common_1.ConflictException('Chỉ có thể áp dụng voucher trước khi thanh toán.');
            }
            const [payment] = await manager.query(`SELECT id FROM payments WHERE booking_id = ? AND payment_status IN ('pending', 'paid') LIMIT 1`, [bookingId]);
            if (payment)
                throw new common_1.ConflictException('Đơn đã có giao dịch thanh toán. Không thể đổi voucher.');
            const base = Math.max(0, Math.round(Number(booking.total_price || 0) + Number(booking.discount_amount || 0)));
            const { voucher, discount } = await this.validate(manager, code, base, true);
            const checkoutData = this.parseCheckout(booking.checkout_data);
            checkoutData.voucher = {
                voucher_id: voucher.id,
                code: voucher.code,
                title: voucher.title || voucher.code,
                discount_amount: discount.discount_amount,
                base_amount: base,
            };
            await manager.query(`UPDATE BOOKINGS SET voucher_id = ?, discount_amount = ?, total_price = ?, checkout_data = ?, updated_at = NOW() WHERE id = ?`, [voucher.id, discount.discount_amount, discount.final_price, JSON.stringify(checkoutData), bookingId]);
            return {
                success: true,
                voucher: checkoutData.voucher,
                total_price: discount.final_price,
                discount_amount: discount.discount_amount,
            };
        });
    }
    async removeFromBooking(customerId, bookingId) {
        return this.db.transaction(async (manager) => {
            const [booking] = await manager.query(`SELECT id, customer_id, booking_status, total_price, discount_amount, checkout_data
         FROM BOOKINGS WHERE id = ? AND customer_id = ? FOR UPDATE`, [bookingId, customerId]);
            if (!booking)
                throw new common_1.NotFoundException('Không tìm thấy đơn đặt phòng.');
            if (!['draft', 'pending_payment'].includes(booking.booking_status)) {
                throw new common_1.ConflictException('Chỉ có thể bỏ voucher trước khi thanh toán.');
            }
            const [payment] = await manager.query(`SELECT id FROM payments WHERE booking_id = ? AND payment_status IN ('pending', 'paid') LIMIT 1`, [bookingId]);
            if (payment)
                throw new common_1.ConflictException('Đơn đã có giao dịch thanh toán. Không thể bỏ voucher.');
            const base = Math.max(0, Math.round(Number(booking.total_price || 0) + Number(booking.discount_amount || 0)));
            const checkoutData = this.parseCheckout(booking.checkout_data);
            delete checkoutData.voucher;
            await manager.query(`UPDATE BOOKINGS SET voucher_id = NULL, discount_amount = 0, total_price = ?, checkout_data = ?, updated_at = NOW() WHERE id = ?`, [base, JSON.stringify(checkoutData), bookingId]);
            return { success: true, total_price: base, discount_amount: 0 };
        });
    }
};
exports.VoucherService = VoucherService;
exports.VoucherService = VoucherService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeorm_1.DataSource])
], VoucherService);
//# sourceMappingURL=voucher.service.js.map