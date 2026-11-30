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
var PaymentsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.PaymentsService = void 0;
const room_inventory_service_1 = require("../rooms/room-inventory.service");
const common_1 = require("@nestjs/common");
const schedule_1 = require("@nestjs/schedule");
const config_1 = require("@nestjs/config");
const typeorm_1 = require("typeorm");
const booking_entity_1 = require("../../entities/booking.entity");
const room_entity_1 = require("../../entities/room.entity");
const user_entity_1 = require("../../entities/user.entity");
const enums_1 = require("../../../../shared/enums");
const customer_finance_1 = require("../customer/customer-finance");
const customer_mail_service_1 = require("../customer/customer-mail.service");
const payos_gateway_1 = require("./payos.gateway");
const pin_delivery_service_1 = require("../locks/pin-delivery.service");
let PaymentsService = PaymentsService_1 = class PaymentsService {
    async syncPending() {
        if (this.syncing || !this.config.get('PAYOS_CLIENT_ID'))
            return;
        this.syncing = true;
        try {
            const rows = await this.db.getRepository(booking_entity_1.Payment).createQueryBuilder('p').where("p.payment_status = 'pending' AND p.provider_data IS NOT NULL").andWhere('p.created_at >= :since', { since: new Date(Date.now() - 7 * 86400000) }).orderBy('p.id', 'DESC').take(10).getMany();
            for (const row of rows) {
                try {
                    await this.reconcile(row);
                }
                catch {
                    this.log.warn(`Payment ${row.id}: waiting for provider reconciliation.`);
                }
            }
        }
        finally {
            this.syncing = false;
        }
    }
    constructor(db, gateway, config, mail, inventory, pinDelivery) {
        this.db = db;
        this.gateway = gateway;
        this.config = config;
        this.mail = mail;
        this.inventory = inventory;
        this.pinDelivery = pinDelivery;
        this.log = new common_1.Logger(PaymentsService_1.name);
        this.syncing = false;
    }
    demoCharge(amount) {
        const enabled = String(this.config.get('PAYOS_DEMO_MODE', 'false')).toLowerCase() === 'true';
        const demo = Math.round(Number(this.config.get('PAYOS_DEMO_AMOUNT', 0)));
        return enabled && Number.isSafeInteger(demo) && demo > 0 && demo < amount ? demo : null;
    }
    async owned(customerId, id) {
        const booking = await this.db.getRepository(booking_entity_1.Booking).findOneBy({ id, customer_id: customerId });
        if (!booking)
            throw new common_1.NotFoundException('Không tìm thấy đơn đặt phòng.');
        return booking;
    }
    view(payment) {
        return { payment_id: payment.id, booking_id: payment.booking_id, amount: Number(payment.amount), status: payment.payment_status,
            checkout_url: payment.provider_data?.checkout_url, order_code: payment.provider_data?.order_code, review_required: !!payment.provider_data?.review_required, wallet_used: Number(payment.provider_data?.wallet_reserved || 0) };
    }
    async wallet(customerId) {
        const customer = await this.db.getRepository(user_entity_1.Customer).findOneByOrFail({ id: customerId });
        return { balance: Number(customer.wallet_balance || 0), available: Math.max(0, Number(customer.wallet_balance || 0) - Number(customer.wallet_reserved || 0)) };
    }
    checkoutUrl(value) {
        try {
            const url = new URL(value);
            if (url.protocol === 'https:' && (url.hostname === 'pay.payos.vn' || url.hostname.endsWith('.payos.vn')))
                return url.href;
        }
        catch { }
        throw new common_1.BadRequestException('Đường dẫn thanh toán PayOS không hợp lệ.');
    }
    async createPayOSUrl(customerId, bookingId, useWallet = false, clientOrigin) {
        await this.owned(customerId, bookingId);
        const previous = await this.db.getRepository(booking_entity_1.Payment).findOne({ where: { booking_id: bookingId, payment_status: 'pending' }, order: { id: 'DESC' } });
        if (previous?.provider_data?.link_id)
            await this.reconcile(previous);
        const payment = await this.db.transaction(async (manager) => {
            const booking = await manager.getRepository(booking_entity_1.Booking).findOne({ where: { id: bookingId, customer_id: customerId }, lock: { mode: 'pessimistic_write' } });
            if (booking.booking_status !== enums_1.BookingStatus.PENDING_PAYMENT || !booking.hold_expires_at || booking.hold_expires_at <= new Date()) {
                throw new common_1.ConflictException('Đơn chưa đủ thông tin, đã hết giữ chỗ hoặc đã được xử lý. Vui lòng xem lại đơn.');
            }
            const payments = await manager.getRepository(booking_entity_1.Payment).findBy({ booking_id: bookingId });
            const transactions = await manager.getRepository(booking_entity_1.Transaction).findBy({ booking_id: bookingId });
            const refunds = await manager.getRepository(booking_entity_1.Refund).findBy({ booking_id: bookingId });
            const remaining = Math.round(Number(booking.total_price) - (0, customer_finance_1.customerNetPaid)(payments, transactions, refunds));
            if (!Number.isSafeInteger(remaining) || remaining < 1)
                throw new common_1.ConflictException('Đơn không còn số tiền cần thanh toán.');
            const pending = payments.find(p => p.payment_status === 'pending' && p.provider_data?.order_code);
            if (pending) {
                if (Number(pending.amount) + Number(pending.provider_data.wallet_reserved || 0) - Number(pending.provider_data.received_amount || 0) !== remaining || pending.provider_data.hold_until !== booking.hold_expires_at.toISOString())
                    throw new common_1.ConflictException('Đơn đã thay đổi. Vui lòng liên hệ homestay để kiểm tra giao dịch trước đó.');
                return pending;
            }
            const customer = await manager.getRepository(user_entity_1.Customer).findOne({ where: { id: customerId }, lock: { mode: 'pessimistic_write' } });
            const available = Math.max(0, Math.floor(Number(customer.wallet_balance || 0) - Number(customer.wallet_reserved || 0)));
            const walletAmount = useWallet ? Math.min(available, remaining) : 0;
            const amount = remaining - walletAmount;
            if (walletAmount > 0) {
                customer.wallet_reserved = Number(customer.wallet_reserved || 0) + walletAmount;
                await manager.getRepository(user_entity_1.Customer).save(customer);
            }
            if (amount === 0) {
                const rooms = await manager.getRepository(booking_entity_1.BookingRoom).findBy({ bookings_id: bookingId });
                const availableRooms = await this.inventory.available([...new Set(rooms.map(r => r.room_types_id))], booking.booked_start_time, booking.booked_end_time, manager, booking.id);
                if (!rooms.length || [...new Set(rooms.map(r => r.room_types_id))].some(typeId => availableRooms.filter(unit => unit.type.id === typeId).length < rooms.filter(line => line.room_types_id === typeId).length))
                    throw new common_1.ConflictException('Phòng không còn trống. Số dư chưa bị trừ.');
                if (!transactions.length) {
                    for (const old of payments.filter(p => p.payment_status === 'paid'))
                        await manager.getRepository(booking_entity_1.Transaction).save(manager.getRepository(booking_entity_1.Transaction).create({ booking_id: bookingId, type: enums_1.TransactionType.PAYMENT, amount: old.amount, payment_method: 'legacy_payment', transaction_code: `PAYMENT_${old.id}`, note: 'Đối soát khoản thu đã lưu' }));
                }
                customer.wallet_reserved = Number(customer.wallet_reserved) - walletAmount;
                customer.wallet_balance = Number(customer.wallet_balance) - walletAmount;
                await manager.getRepository(user_entity_1.Customer).save(customer);
                await manager.getRepository(booking_entity_1.Transaction).save(manager.getRepository(booking_entity_1.Transaction).create({ booking_id: bookingId, type: enums_1.TransactionType.PAYMENT, amount: walletAmount, payment_method: 'customer_wallet', transaction_code: `WALLET_PAYMENT_${bookingId}`, note: 'Thanh toán bằng số dư khách hàng' }));
                booking.booking_status = enums_1.BookingStatus.CONFIRMED;
                booking.hold_expires_at = null;
                await manager.getRepository(booking_entity_1.Booking).save(booking);
                if (booking.voucher_id)
                    await manager.query('UPDATE vouchers SET used_count = used_count + 1 WHERE id = ?', [booking.voucher_id]);
                await manager.getRepository(booking_entity_1.AuditLog).save(manager.getRepository(booking_entity_1.AuditLog).create({ actor: `customer:${customerId}`, action: 'WALLET_PAYMENT_CONFIRMED', entity_type: 'BOOKINGS', entity_id: bookingId, new_value: JSON.stringify({ amount: walletAmount }) }));
                return null;
            }
            const methods = manager.getRepository(booking_entity_1.PaymentMethod);
            let method = await methods.findOne({
                where: [
                    { provider_code: 'PAYOS', is_active: true },
                    { provider_code: 'payos', is_active: true },
                    { provider_code: 'vietqr', is_active: true },
                    { is_active: true }
                ]
            });
            if (!method) {
                method = await methods.save(methods.create({ method_name: 'Thanh toán PayOS VietQR', provider_code: 'PAYOS', is_active: true }));
            }
            const demoCharge = this.demoCharge(amount);
            let row = await manager.getRepository(booking_entity_1.Payment).save(manager.getRepository(booking_entity_1.Payment).create({ booking_id: bookingId, payment_method_id: method.id, amount, payment_status: 'pending' }));
            const orderCode = Date.now() * 1000 + (row.id % 1000);
            row.transaction_id = `PAYOS_${orderCode}`;
            row.provider_data = { order_code: orderCode, hold_until: booking.hold_expires_at.toISOString(), wallet_reserved: walletAmount, ...(demoCharge ? { demo_amount: demoCharge } : {}) };
            return manager.getRepository(booking_entity_1.Payment).save(row);
        });
        if (!payment) {
            try {
                await this.pinDelivery.ensureAndSend(bookingId, 'system');
            }
            catch (error) {
                this.log.warn(`PIN delivery after wallet payment failed for booking ${bookingId}: ${error.message}`);
            }
            return { booking_id: bookingId, amount: 0, status: 'paid', wallet_used: 0 };
        }
        const charge = Number(payment.provider_data?.demo_amount ?? payment.amount);
        const origin = clientOrigin || this.getFrontendOrigin();
        if (payment.provider_data.checkout_url && payment.provider_data.origin === origin)
            return this.view(payment);
        const path = `${origin}/tra-cuu/don/${bookingId}`;
        let link;
        try {
            link = await this.gateway.create({ orderCode: payment.provider_data.order_code, amount: charge, description: `DP ${bookingId}`, returnUrl: `${path}?payment_return=1`, cancelUrl: `${path}?payment_return=1&cancel=1`, expiredAt: Math.floor(new Date(payment.provider_data.hold_until).getTime() / 1000) });
        }
        catch (err) {
            let state;
            try {
                state = await this.gateway.get(payment.provider_data.order_code);
            }
            catch {
                throw err;
            }
            await this.applyState(payment.id, state);
            if (state.status === 'PAID')
                return this.view(await this.db.getRepository(booking_entity_1.Payment).findOneByOrFail({ id: payment.id }));
            if (!['PENDING', 'PROCESSING'].includes(state.status) || !/^[a-f0-9]{32}$/i.test(state.id))
                throw err;
            link = { orderCode: state.orderCode, amount: state.amount, currency: 'VND', paymentLinkId: state.id, checkoutUrl: `https://pay.payos.vn/web/${state.id}` };
        }
        if (Number(link.orderCode) !== payment.provider_data.order_code || Number(link.amount) !== charge || link.currency !== 'VND' || !link.paymentLinkId)
            throw new common_1.BadRequestException('Thông tin liên kết PayOS không khớp đơn.');
        const url = this.checkoutUrl(link.checkoutUrl);
        await this.db.transaction(async (manager) => {
            await manager.getRepository(booking_entity_1.Booking).findOne({ where: { id: bookingId }, lock: { mode: 'pessimistic_write' } });
            const row = await manager.getRepository(booking_entity_1.Payment).findOne({ where: { id: payment.id }, lock: { mode: 'pessimistic_write' } });
            row.provider_data = { ...row.provider_data, link_id: link.paymentLinkId, checkout_url: url, origin };
            await manager.getRepository(booking_entity_1.Payment).save(row);
        });
        return this.view(await this.db.getRepository(booking_entity_1.Payment).findOneByOrFail({ id: payment.id }));
    }
    async status(customerId, bookingId) {
        const booking = await this.owned(customerId, bookingId);
        const rows = await this.db.getRepository(booking_entity_1.Payment).find({ where: { booking_id: bookingId }, order: { id: 'DESC' } });
        for (const row of rows.filter(p => p.payment_status === 'pending' && p.provider_data?.order_code))
            await this.reconcile(row);
        const fresh = await this.db.getRepository(booking_entity_1.Payment).find({ where: { booking_id: bookingId }, order: { id: 'DESC' } });
        return { booking_id: booking.id, payments: fresh.filter(p => p.provider_data?.order_code).map(p => this.view(p)) };
    }
    async reconcile(payment) { await this.applyState(payment.id, await this.gateway.get(payment.provider_data.order_code)); }
    async handlePayOSWebhook(body) {
        const data = this.gateway.verify(body);
        if (!data || data.code !== '00' || data.currency !== 'VND')
            throw new common_1.BadRequestException('Thông báo PayOS chưa xác nhận giao dịch thành công.');
        const row = await this.db.getRepository(booking_entity_1.Payment).findOneBy({ transaction_id: `PAYOS_${data.orderCode}` });
        if (!row?.provider_data?.order_code)
            return { success: true, ignored: true };
        if (row.provider_data.link_id && row.provider_data.link_id !== data.paymentLinkId)
            throw new common_1.BadRequestException('Mã liên kết thanh toán không khớp.');
        await this.reconcile(row);
        return { success: true };
    }
    async applyState(paymentId, state) {
        const original = await this.db.getRepository(booking_entity_1.Payment).findOneByOrFail({ id: paymentId });
        const expectedAmount = Number(original.provider_data?.demo_amount ?? original.amount);
        if (Number(state.orderCode) !== original.provider_data?.order_code || Number(state.amount) !== expectedAmount || !state.id || (original.provider_data.link_id && state.id !== original.provider_data.link_id))
            throw new common_1.BadRequestException('Giao dịch PayOS không khớp với đơn đã lưu.');
        if (state.status === 'PAID' && (!Number.isFinite(Number(state.amountPaid)) || Number(state.amountPaid) < expectedAmount || Number(state.amountRemaining) !== 0))
            throw new common_1.BadRequestException('PayOS chưa xác nhận đủ tiền của đơn.');
        let receipt = null;
        let pinBookingId = null;
        await this.db.transaction(async (manager) => {
            const bookedRooms = await manager.getRepository(booking_entity_1.BookingRoom).findBy({ bookings_id: original.booking_id });
            for (const id of [...new Set(bookedRooms.map(r => r.room_types_id))].sort((a, b) => a - b))
                await manager.getRepository(room_entity_1.RoomType).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
            const booking = await manager.getRepository(booking_entity_1.Booking).findOne({ where: { id: original.booking_id }, relations: ['customer'], lock: { mode: 'pessimistic_write' } });
            const row = await manager.getRepository(booking_entity_1.Payment).findOne({ where: { id: paymentId }, lock: { mode: 'pessimistic_write' } });
            if (['paid', 'refunded', 'partially_refunded'].includes(row.payment_status))
                return;
            const received = Number(state.amountPaid);
            const captured = Number(row.provider_data.received_amount || 0);
            if (!Number.isSafeInteger(received) || received < 0)
                throw new common_1.BadRequestException('Số tiền PayOS không hợp lệ.');
            const delta = Math.max(0, received - captured);
            const ledger = await manager.getRepository(booking_entity_1.Transaction).findBy({ booking_id: booking.id });
            const demoAmount = Number(row.provider_data.demo_amount || 0);
            if (delta > 0) {
                if (!ledger.length) {
                    const legacy = await manager.getRepository(booking_entity_1.Payment).findBy({ booking_id: booking.id, payment_status: 'paid' });
                    for (const other of legacy.filter(p => p.id !== row.id))
                        await manager.getRepository(booking_entity_1.Transaction).save(manager.getRepository(booking_entity_1.Transaction).create({ booking_id: booking.id, type: enums_1.TransactionType.PAYMENT, amount: other.amount, payment_method: 'legacy_payment', transaction_code: `PAYMENT_${other.id}`, note: 'Đối soát khoản thu đã lưu' }));
                }
                const credited = Number(row.provider_data.demo_credited || 0);
                const ledgerAmount = demoAmount > 0 ? Math.max(0, Number(original.amount) - credited) : delta;
                if (demoAmount > 0)
                    row.provider_data.demo_credited = credited + ledgerAmount;
                await manager.getRepository(booking_entity_1.Transaction).save(manager.getRepository(booking_entity_1.Transaction).create({ booking_id: booking.id, type: enums_1.TransactionType.PAYMENT, amount: ledgerAmount, payment_method: demoAmount > 0 ? 'payos_demo' : 'payos', transaction_code: `${row.transaction_id}:${received}`, note: demoAmount > 0 ? `Thanh toán demo PayOS (ghi nhận ${ledgerAmount.toLocaleString('vi-VN')} đ giá trị thật)` : 'Khoản thu đã đối soát PayOS' }));
            }
            row.provider_data = { ...row.provider_data, received_amount: Math.max(captured, received), provider_status: state.status, link_id: state.id };
            if (state.status !== 'PAID') {
                if (['CANCELLED', 'EXPIRED'].includes(state.status)) {
                    row.payment_status = 'failed';
                    row.provider_data.review_required = received > 0;
                    const reserved = Number(row.provider_data.wallet_reserved || 0);
                    if (reserved > 0) {
                        const customer = await manager.getRepository(user_entity_1.Customer).findOne({ where: { id: booking.customer_id }, lock: { mode: 'pessimistic_write' } });
                        customer.wallet_reserved = Math.max(0, Number(customer.wallet_reserved) - reserved);
                        await manager.getRepository(user_entity_1.Customer).save(customer);
                        row.provider_data.wallet_reserved = 0;
                    }
                }
                await manager.getRepository(booking_entity_1.Payment).save(row);
                if (delta > 0)
                    await manager.getRepository(booking_entity_1.AuditLog).save(manager.getRepository(booking_entity_1.AuditLog).create({ actor: 'payos', action: 'PAYMENT_PARTIAL_RECEIPT', entity_type: 'BOOKINGS', entity_id: booking.id, new_value: JSON.stringify({ payment_id: row.id, received_amount: received, provider_status: state.status }) }));
                return;
            }
            const now = new Date();
            const walletAmount = Number(row.provider_data.wallet_reserved || 0);
            if (walletAmount > 0) {
                const customer = await manager.getRepository(user_entity_1.Customer).findOne({ where: { id: booking.customer_id }, lock: { mode: 'pessimistic_write' } });
                if (Number(customer.wallet_reserved) < walletAmount || Number(customer.wallet_balance) < walletAmount)
                    throw new common_1.ConflictException('Số dư đã giữ không còn khớp. Cần kiểm tra giao dịch.');
                customer.wallet_reserved = Number(customer.wallet_reserved) - walletAmount;
                customer.wallet_balance = Number(customer.wallet_balance) - walletAmount;
                await manager.getRepository(user_entity_1.Customer).save(customer);
                await manager.getRepository(booking_entity_1.Transaction).save(manager.getRepository(booking_entity_1.Transaction).create({ booking_id: booking.id, type: enums_1.TransactionType.PAYMENT, amount: walletAmount, payment_method: 'customer_wallet', transaction_code: `WALLET_PAYMENT_${booking.id}_${row.id}`, note: 'Thanh toán bằng số dư khách hàng' }));
            }
            const existingPayments = await manager.getRepository(booking_entity_1.Payment).findBy({ booking_id: booking.id });
            const existingLedger = await manager.getRepository(booking_entity_1.Transaction).findBy({ booking_id: booking.id });
            const existingRefunds = await manager.getRepository(booking_entity_1.Refund).findBy({ booking_id: booking.id });
            const sufficient = (0, customer_finance_1.customerNetPaid)(existingPayments, existingLedger, existingRefunds) >= Number(booking.total_price);
            const available = await this.inventory.available([...new Set(bookedRooms.map(r => r.room_types_id))], booking.booked_start_time, booking.booked_end_time, manager, booking.id);
            const requiredTypes = [...new Set(bookedRooms.map(r => r.room_types_id))];
            const roomStillAvailable = bookedRooms.every(line => !line.room_id || available.some(u => u.room.id === line.room_id)) && requiredTypes.every(type => available.filter(u => u.type.id === type).length >= bookedRooms.filter(line => line.room_types_id === type).length);
            const review = !roomStillAvailable || !sufficient || booking.booking_status !== enums_1.BookingStatus.PENDING_PAYMENT || !booking.hold_expires_at || booking.hold_expires_at <= now || row.provider_data.hold_until !== booking.hold_expires_at.toISOString();
            const oldStatus = booking.booking_status;
            row.payment_status = 'paid';
            row.paid_at = now;
            row.provider_data = { ...row.provider_data, link_id: state.id, provider_status: 'PAID', review_required: review, received_amount: Number(state.amountPaid) };
            await manager.getRepository(booking_entity_1.Payment).save(row);
            if (!review) {
                booking.booking_status = enums_1.BookingStatus.CONFIRMED;
                booking.hold_expires_at = null;
                await manager.getRepository(booking_entity_1.Booking).save(booking);
                if (booking.voucher_id)
                    await manager.query('UPDATE vouchers SET used_count = used_count + 1 WHERE id = ?', [booking.voucher_id]);
                if (booking.verification_status === 'passed')
                    pinBookingId = booking.id;
            }
            await manager.getRepository(booking_entity_1.AuditLog).save(manager.getRepository(booking_entity_1.AuditLog).create({ actor: 'payos', action: review ? 'PAYMENT_REVIEW_REQUIRED' : 'PAYMENT_CONFIRMED', entity_type: 'BOOKINGS', entity_id: booking.id, old_value: JSON.stringify({ booking_status: oldStatus }), new_value: JSON.stringify({ payment_id: row.id, amount: Number(row.amount), received_amount: Number(state.amountPaid), review_required: review, booking_status: booking.booking_status }) }));
            if (booking.customer?.email)
                receipt = { to: booking.customer.email, code: booking.booking_code, amount: demoAmount > 0 ? Number(original.amount) : Number(state.amountPaid), review };
        });
        if (pinBookingId) {
            try {
                await this.pinDelivery.ensureAndSend(pinBookingId, 'system');
            }
            catch (error) {
                this.log.warn(`PIN delivery after payment failed for booking ${pinBookingId}: ${error.message}`);
            }
        }
        if (receipt) {
            try {
                await this.mail.send(receipt.to, `Đã nhận thanh toán · ${receipt.code}`, `Đồi Bông Gòn đã nhận thanh toán ${receipt.amount.toLocaleString('vi-VN')} đ cho đơn ${receipt.code}. ${receipt.review ? 'Đơn cần homestay kiểm tra lại tình trạng giữ phòng. Vui lòng liên hệ hỗ trợ.' : 'Đơn đặt phòng đã được xác nhận.'} Tra cứu thông tin tại ${this.getFrontendOrigin()}/tra-cuu. Mã vào cửa chỉ hiển thị khi đủ điều kiện lưu trú.`);
            }
            catch {
                this.log.warn(`Payment ${paymentId}: receipt email was not delivered; payment remains recorded.`);
            }
        }
    }
    getFrontendOrigin() {
        const raw = this.config.get('FRONTEND_URL', 'http://localhost:5173');
        try {
            const formatted = raw.startsWith('http://') || raw.startsWith('https://') ? raw : `https://${raw}`;
            return new URL(formatted).origin;
        }
        catch {
            return 'http://localhost:5173';
        }
    }
};
exports.PaymentsService = PaymentsService;
__decorate([
    (0, schedule_1.Interval)(60000),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], PaymentsService.prototype, "syncPending", null);
exports.PaymentsService = PaymentsService = PaymentsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeorm_1.DataSource, payos_gateway_1.PayosGateway, config_1.ConfigService, customer_mail_service_1.CustomerMailService, room_inventory_service_1.RoomInventoryService, pin_delivery_service_1.PinDeliveryService])
], PaymentsService);
//# sourceMappingURL=payments.service.js.map