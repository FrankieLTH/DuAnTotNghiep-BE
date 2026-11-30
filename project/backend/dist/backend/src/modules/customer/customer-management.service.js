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
exports.CustomerManagementService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("typeorm");
const booking_entity_1 = require("../../entities/booking.entity");
const customer_finance_1 = require("./customer-finance");
const user_entity_1 = require("../../entities/user.entity");
const room_entity_1 = require("../../entities/room.entity");
const enums_1 = require("../../../../shared/enums");
const bangkok_date_1 = require("../../common/utils/bangkok-date");
const customer_profile_service_1 = require("./customer-profile.service");
let CustomerManagementService = class CustomerManagementService {
    constructor(db) {
        this.db = db;
    }
    async updateProfile(customerId, data) {
        const patch = {
            full_name: data.full_name,
            phone: data.phone || null,
        };
        if (data.date_of_birth !== undefined) {
            const dateOfBirth = data.date_of_birth?.trim() || null;
            if (dateOfBirth) {
                if (!(0, bangkok_date_1.isBangkokDateOnly)(dateOfBirth))
                    throw new common_1.BadRequestException('Ngày sinh không hợp lệ.');
                if (dateOfBirth > (0, bangkok_date_1.bangkokDateString)(new Date()))
                    throw new common_1.BadRequestException('Ngày sinh không thể ở tương lai.');
            }
            patch.date_of_birth = dateOfBirth;
        }
        if (data.id_type !== undefined || data.id_number !== undefined) {
            const idType = data.id_type || null;
            const idNumber = data.id_number?.trim() || null;
            if (!!idType !== !!idNumber)
                throw new common_1.BadRequestException('Vui lòng nhập đủ loại và số giấy tờ, hoặc để trống cả hai.');
            if (idType === 'cccd' && idNumber && !/^(?:\d{9}|\d{12})$/.test(idNumber)) {
                throw new common_1.BadRequestException('Số CCCD phải gồm 9 hoặc 12 chữ số.');
            }
            if (idType === 'passport' && idNumber && !/^[A-Za-z0-9]{6,15}$/.test(idNumber)) {
                throw new common_1.BadRequestException('Số hộ chiếu phải gồm 6–15 chữ cái hoặc chữ số.');
            }
            patch.id_type = idType;
            patch.id_number = idNumber;
        }
        await this.db.getRepository(user_entity_1.Customer).update({ id: customerId, is_blocked: false, is_hidden: false }, patch);
        const customer = await this.db.getRepository(user_entity_1.Customer).findOneBy({ id: customerId, is_blocked: false, is_hidden: false });
        if (!customer)
            throw new common_1.NotFoundException('Không tìm thấy tài khoản.');
        return { customer: (0, customer_profile_service_1.toCustomerProfile)(customer) };
    }
    async ownedBooking(customerId, id) {
        const booking = await this.db.getRepository(booking_entity_1.Booking).findOne({
            where: { id, customer_id: customerId }, relations: ['booking_rooms', 'booking_rooms.room', 'room'],
        });
        if (!booking)
            throw new common_1.NotFoundException('Không tìm thấy booking.');
        return booking;
    }
    requestView(row, refunds) {
        const refund = refunds.find(r => r.id === row.refund_id);
        const status = refund ? ({ requested: row.status === 'reviewing' ? 'reviewing' : 'pending', approved: 'approved', rejected: 'rejected', processed: 'processed' })[refund.status] : row.status;
        return { ...row, status, ...(refund ? { refund_amount: Number(refund.refund_amount) } : {}) };
    }
    async refundRequest(manager, bookingId, reason) {
        const booking = await manager.getRepository(booking_entity_1.Booking).findOneBy({ id: bookingId });
        if (!booking)
            throw new common_1.NotFoundException('Không tìm thấy booking.');
        const percent = 50;
        const transactions = await manager.getRepository(booking_entity_1.Transaction).findBy({ booking_id: bookingId });
        const payments = await manager.getRepository(booking_entity_1.Payment).findBy({ booking_id: bookingId });
        const refunds = await manager.getRepository(booking_entity_1.Refund).findBy({ booking_id: bookingId });
        if (refunds.some(r => ['approved', 'processed'].includes(r.status)))
            throw new common_1.ConflictException('Đơn đã được hoàn tiền một lần.');
        const available = (0, customer_finance_1.customerNetPaid)(payments, transactions, refunds) - refunds.filter(r => ['requested'].includes(r.status)).reduce((n, r) => n + Number(r.refund_amount), 0);
        if (available <= 0)
            throw new common_1.BadRequestException('Không còn khoản thanh toán có thể yêu cầu hoàn.');
        const amount = Math.floor(available * 0.5);
        if (amount < 1)
            throw new common_1.BadRequestException('Số tiền hoàn phải từ 1 đồng.');
        const paidRows = payments.filter(p => p.payment_status === 'paid');
        const payment = paidRows.length === 1 && Number(paidRows[0].amount) >= amount ? paidRows[0] : null;
        return manager.getRepository(booking_entity_1.Refund).save({ booking_id: bookingId, payment_id: payment?.id || null, refund_amount: amount, refund_percentage: percent, reason, status: 'requested' });
    }
    async requests(customerId, bookingId) {
        const booking = await this.ownedBooking(customerId, bookingId);
        const refunds = await this.db.getRepository(booking_entity_1.Refund).findBy({ booking_id: bookingId });
        return (booking.checkout_data?.requests || []).map(row => this.requestView(row, refunds)).sort((a, b) => b.id - a.id);
    }
    async roomOptions(customerId, bookingId) {
        const booking = await this.ownedBooking(customerId, bookingId);
        return this.db.getRepository(room_entity_1.RoomType).find({
            where: { apartment_id: booking.apartment_id, is_active: true },
            select: ['id', 'name', 'max_occupancy', 'base_price'], order: { name: 'ASC' },
        });
    }
    async createRequest(customerId, bookingId, data) {
        return this.db.transaction(async (manager) => {
            const booking = await manager.getRepository(booking_entity_1.Booking).findOne({ where: { id: bookingId, customer_id: customerId }, lock: { mode: 'pessimistic_write' } });
            if (!booking)
                throw new common_1.NotFoundException('Không tìm thấy booking.');
            const active = ['draft', 'pending_payment', 'confirmed', 'checked_in'].includes(booking.booking_status);
            if (data.type !== 'refund' && (!active || booking.booked_end_time <= new Date())) {
                throw new common_1.BadRequestException('Booking không còn được gửi yêu cầu thay đổi.');
            }
            if (data.type === 'cancel' && (booking.booking_status === 'checked_in' || booking.booked_start_time <= new Date())) {
                throw new common_1.BadRequestException('Đã đến thời gian lưu trú. Vui lòng liên hệ lễ tân để xử lý.');
            }
            if (['extend', 'change_room'].includes(data.type) && !['confirmed', 'checked_in'].includes(booking.booking_status)) {
                throw new common_1.BadRequestException('Chỉ booking đã xác nhận hoặc đang lưu trú mới được yêu cầu đổi phòng/gia hạn.');
            }
            if (data.type === 'refund') {
                if (!['confirmed', 'cancelled'].includes(booking.booking_status) || booking.booked_start_time <= new Date())
                    throw new common_1.BadRequestException('Yêu cầu hoàn tiền chỉ áp dụng cho đơn đã thanh toán trước ngày nhận phòng.');
                const transactions = await manager.getRepository(booking_entity_1.Transaction).findBy({ booking_id: bookingId });
                const payments = await manager.getRepository(booking_entity_1.Payment).findBy({ booking_id: bookingId, payment_status: 'paid' });
                const refunds = await manager.getRepository(booking_entity_1.Refund).findBy({ booking_id: bookingId });
                const received = (0, customer_finance_1.customerNetPaid)(payments, transactions, refunds);
                if (received <= 0)
                    throw new common_1.BadRequestException('Booking chưa có khoản thanh toán có thể yêu cầu hoàn.');
            }
            if (data.type === 'extend') {
                const target = new Date(`${data.requested_end_date}T12:00:00+07:00`);
                const validDate = Number.isFinite(target.getTime()) && (0, bangkok_date_1.bangkokDateString)(target) === data.requested_end_date;
                if (!validDate || target <= booking.booked_end_time || target.getTime() - booking.booked_end_time.getTime() > 90 * 86400000) {
                    throw new common_1.BadRequestException('Ngày trả phòng mới phải sau ngày hiện tại của đơn và không quá 90 ngày gia hạn.');
                }
            }
            if (data.type === 'change_room') {
                const type = await manager.getRepository(room_entity_1.RoomType).findOneBy({ id: data.requested_room_type_id, apartment_id: booking.apartment_id, is_active: true });
                if (!type)
                    throw new common_1.BadRequestException('Loại phòng phải đang hoạt động và thuộc cùng chi nhánh.');
                const roomCount = Math.max(1, await manager.getRepository(booking_entity_1.BookingRoom).countBy({ bookings_id: bookingId }));
                if (type.max_occupancy * roomCount < booking.adults)
                    throw new common_1.BadRequestException('Loại phòng không đủ sức chứa cho đoàn.');
                const [availability] = await manager.query(`SELECT COUNT(DISTINCT r.id) AS available_count
           FROM rooms r
           WHERE r.room_type_id = ? AND r.apartment_id = ?
             AND r.is_hidden = 0 AND r.deleted_at IS NULL
             AND r.status = 'available' AND r.housekeeping = 'clean'
             AND r.id NOT IN (
               SELECT br.room_id FROM Booking_rooms br JOIN BOOKINGS b ON b.id = br.bookings_id
               WHERE br.room_id IS NOT NULL AND b.id <> ?
                 AND b.booking_status NOT IN ('cancelled', 'expired', 'rejected', 'checked_out')
                 AND b.booked_start_time < ? AND b.booked_end_time > ?
             )
             AND NOT EXISTS (
               SELECT 1 FROM room_blocks rb
               WHERE rb.room_id = r.id AND rb.from_at < ? AND (rb.to_at IS NULL OR rb.to_at > ?)
             )`, [type.id, booking.apartment_id, booking.id, booking.booked_end_time, booking.booked_start_time, booking.booked_end_time, booking.booked_start_time]);
                if (Number(availability?.available_count || 0) < roomCount)
                    throw new common_1.ConflictException('Loại phòng này không còn đủ phòng trống trong khoảng ngày của đơn.');
            }
            const rows = booking.checkout_data?.requests || [];
            if (rows.some(row => row.type === data.type && ['pending', 'reviewing'].includes(row.status))) {
                throw new common_1.ConflictException('Yêu cầu cùng loại đang được xử lý. Bạn có thể theo dõi phản hồi bên dưới.');
            }
            const refund = data.type === 'refund' ? await this.refundRequest(manager, bookingId, data.reason) : null;
            const log = await manager.getRepository(booking_entity_1.AuditLog).save({ actor: `customer:${customerId}`, action: 'CUSTOMER_BOOKING_REQUEST', entity_type: 'BOOKINGS', entity_id: bookingId, new_value: JSON.stringify({ type: data.type, reason: data.reason }) });
            const request = { id: log.id, booking_id: bookingId, customer_id: customerId, type: data.type, status: 'pending', reason: data.reason, created_at: new Date().toISOString(),
                requested_end_date: data.type === 'extend' ? data.requested_end_date : null,
                requested_room_type_id: data.type === 'change_room' ? data.requested_room_type_id : null,
                ...(refund ? { refund_id: refund.id } : {}) };
            booking.checkout_data = { ...booking.checkout_data, requests: [...rows, request] };
            await manager.getRepository(booking_entity_1.Booking).save(booking);
            return { id: request.id, status: request.status, message: 'Đã gửi yêu cầu. Admin sẽ duyệt hoặc từ chối và phản hồi tại đơn này.' };
        });
    }
    async pins(customerId, bookingId) {
        const booking = await this.ownedBooking(customerId, bookingId);
        const transactions = await this.db.getRepository(booking_entity_1.Transaction).findBy({ booking_id: bookingId });
        const payments = await this.db.getRepository(booking_entity_1.Payment).findBy({ booking_id: bookingId, payment_status: 'paid' });
        const refunds = await this.db.getRepository(booking_entity_1.Refund).findBy({ booking_id: bookingId });
        const paid = (0, customer_finance_1.customerNetPaid)(payments, transactions, refunds);
        const total = Number(booking.total_price);
        const isPaid = ['confirmed', 'checked_in', 'checked_out'].includes(booking.booking_status) || (total > 0 && paid >= total);
        if (!isPaid) {
            throw new common_1.ForbiddenException('Mã khóa phòng sẽ hiển thị sau khi đơn hàng được xác nhận thanh toán.');
        }
        const generateBookingPin = (seed) => {
            const str = String(seed);
            let hash = 0;
            for (let i = 0; i < str.length; i++) {
                hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
            }
            return String((hash % 900000) + 100000);
        };
        let pins = await this.db.getRepository(booking_entity_1.LockPin).find({
            where: { booking_id: bookingId },
            relations: ['lock', 'lock.room'],
        });
        pins = pins.filter(p => p.status !== 'revoked');
        if (!pins.length) {
            const assignedRooms = [
                ...booking.booking_rooms.map(br => br.room).filter(Boolean),
                booking.room,
            ].filter(Boolean);
            const uniqueRooms = Array.from(new Map(assignedRooms.map(r => [r.id, r])).values());
            for (const room of uniqueRooms) {
                const lock = await this.db.getRepository(booking_entity_1.Lock).findOne({ where: { room_id: room.id } });
                if (lock) {
                    const pin = generateBookingPin(`${booking.booking_code}_${room.id}`);
                    const newPin = this.db.getRepository(booking_entity_1.LockPin).create({
                        booking_id: booking.id,
                        lock_id: lock.id,
                        pin,
                        lock_pin_start_time: booking.booked_start_time,
                        lock_pin_end_time: booking.booked_end_time,
                        status: 'active',
                    });
                    await this.db.getRepository(booking_entity_1.LockPin).save(newPin);
                    newPin.lock = lock;
                    newPin.lock.room = room;
                    pins.push(newPin);
                }
            }
        }
        if (!pins.length) {
            const roomNumber = booking.booking_rooms?.[0]?.room?.room_number || booking.room?.room_number || 'Đang cập nhật';
            return [{
                    room_number: roomNumber,
                    pin: generateBookingPin(booking.booking_code),
                    valid_from: booking.booked_start_time,
                    valid_until: booking.booked_end_time,
                }];
        }
        await this.db.getRepository(booking_entity_1.AuditLog).save({ actor: `customer:${customerId}`, action: 'CUSTOMER_VIEW_PIN', entity_type: 'BOOKINGS', entity_id: bookingId });
        return pins.map(p => ({
            room_number: p.lock?.room?.room_number || 'Phòng',
            pin: p.pin,
            valid_from: p.lock_pin_start_time || booking.booked_start_time,
            valid_until: p.lock_pin_end_time || booking.booked_end_time,
        }));
    }
    async staffRequests(staff) {
        const query = this.db.getRepository(booking_entity_1.Booking).createQueryBuilder('b').innerJoinAndSelect('b.customer', 'customer')
            .where("JSON_LENGTH(b.checkout_data, '$.requests') > 0");
        if (staff.apartmentId)
            query.andWhere('b.apartment_id = :branch', { branch: staff.apartmentId });
        const bookings = await query.getMany();
        const refunds = bookings.length ? await this.db.getRepository(booking_entity_1.Refund).find({ where: bookings.map(b => ({ booking_id: b.id })) }) : [];
        return bookings.flatMap(b => (b.checkout_data.requests || []).map(row => ({ ...this.requestView(row, refunds), booking_code: b.booking_code, customer_name: b.customer.full_name })))
            .sort((a, b) => Number(!['pending', 'reviewing'].includes(a.status)) - Number(!['pending', 'reviewing'].includes(b.status)) || b.id - a.id).slice(0, 100);
    }
    async reviewRequest(staff, id, data) {
        if (staff.role !== 'admin')
            throw new common_1.ForbiddenException('Chỉ admin được duyệt hoặc từ chối yêu cầu hủy/hoàn.');
        return this.db.transaction(async (manager) => {
            const log = await manager.getRepository(booking_entity_1.AuditLog).findOneBy({ id, action: 'CUSTOMER_BOOKING_REQUEST', entity_type: 'BOOKINGS' });
            if (!log)
                throw new common_1.NotFoundException('Không tìm thấy yêu cầu.');
            const booking = await manager.getRepository(booking_entity_1.Booking).findOne({ where: { id: log.entity_id }, lock: { mode: 'pessimistic_write' } });
            if (!booking || (staff.apartmentId && booking.apartment_id !== staff.apartmentId))
                throw new common_1.NotFoundException('Không tìm thấy yêu cầu.');
            const rows = booking.checkout_data?.requests || [];
            const row = rows.find(r => r.id === id);
            if (!row)
                throw new common_1.NotFoundException('Không tìm thấy yêu cầu.');
            if (!['pending', 'reviewing'].includes(row.status))
                throw new common_1.ConflictException('Yêu cầu đã được kết thúc.');
            if (['cancel', 'refund'].includes(row.type) && data.status === 'resolved')
                throw new common_1.BadRequestException('Vui lòng chọn duyệt hoặc từ chối yêu cầu.');
            if (!['cancel', 'refund'].includes(row.type) && data.status === 'approved')
                throw new common_1.BadRequestException('Đổi phòng/gia hạn cần thực hiện nghiệp vụ riêng trước khi phản hồi.');
            if (row.type === 'refund') {
                let refund = row.refund_id ? await manager.getRepository(booking_entity_1.Refund).findOneBy({ id: row.refund_id, booking_id: booking.id }) : null;
                if (!refund && data.status !== 'rejected') {
                    refund = await this.refundRequest(manager, booking.id, row.reason);
                    row.refund_id = refund.id;
                }
                if (refund) {
                    if (refund.status !== 'requested')
                        throw new common_1.ConflictException('Yêu cầu hoàn tiền đã được xử lý.');
                    if (data.status === 'approved') {
                        const payments = await manager.getRepository(booking_entity_1.Payment).findBy({ booking_id: booking.id });
                        const transactions = await manager.getRepository(booking_entity_1.Transaction).findBy({ booking_id: booking.id });
                        const refunds = await manager.getRepository(booking_entity_1.Refund).findBy({ booking_id: booking.id });
                        const reserved = refunds.filter(r => r.id !== refund.id && ['requested', 'approved'].includes(r.status)).reduce((n, r) => n + Number(r.refund_amount), 0);
                        if (Number(refund.refund_amount) > (0, customer_finance_1.customerNetPaid)(payments, transactions, refunds) - reserved)
                            throw new common_1.ConflictException('Số tiền còn có thể hoàn đã thay đổi. Cần kiểm tra lại giao dịch.');
                        if (refunds.some(r => r.id !== refund.id && ['approved', 'processed'].includes(r.status)))
                            throw new common_1.ConflictException('Đơn đã được hoàn tiền.');
                        if (!['confirmed', 'cancelled'].includes(booking.booking_status) || booking.booked_start_time <= new Date())
                            throw new common_1.ConflictException('Đơn không còn đủ điều kiện hoàn tiền trước ngày nhận phòng.');
                        const customer = await manager.getRepository(user_entity_1.Customer).findOne({ where: { id: booking.customer_id }, lock: { mode: 'pessimistic_write' } });
                        if (!customer)
                            throw new common_1.NotFoundException('Không tìm thấy khách hàng để cộng số dư.');
                        const amount = Number(refund.refund_amount);
                        customer.wallet_balance = Number(customer.wallet_balance || 0) + amount;
                        await manager.getRepository(user_entity_1.Customer).save(customer);
                        await manager.getRepository(booking_entity_1.Transaction).save(manager.getRepository(booking_entity_1.Transaction).create({ booking_id: booking.id, type: enums_1.TransactionType.REFUND, amount, payment_method: 'customer_wallet', transaction_code: `WALLET_REFUND_${refund.id}`, note: `Hoàn ${refund.refund_percentage}% vào số dư khách hàng`, created_by: staff.staffId || null }));
                        refund.status = 'processed';
                        await manager.getRepository(booking_entity_1.Refund).save(refund);
                        if (booking.booking_status !== enums_1.BookingStatus.CANCELLED) {
                            booking.booking_status = enums_1.BookingStatus.CANCELLED;
                            booking.cancel_reason = row.reason;
                            booking.cancelled_at = new Date();
                            booking.cancelled_by = staff.staffId || null;
                            booking.hold_expires_at = null;
                            await manager.getRepository(booking_entity_1.BookingRoom).update({ bookings_id: booking.id }, { room_id: null });
                            await manager.getRepository(booking_entity_1.LockPin).update({ booking_id: booking.id }, { status: 'revoked' });
                        }
                    }
                    if (data.status === 'rejected') {
                        refund.status = 'rejected';
                        await manager.getRepository(booking_entity_1.Refund).save(refund);
                    }
                }
            }
            if (row.type === 'cancel' && data.status === 'approved') {
                if (!['draft', 'pending_payment', 'confirmed'].includes(booking.booking_status) || booking.booked_start_time <= new Date())
                    throw new common_1.ConflictException('Đơn không còn đủ điều kiện hủy trước giờ nhận phòng.');
                booking.booking_status = enums_1.BookingStatus.CANCELLED;
                booking.cancel_reason = row.reason;
                booking.cancelled_at = new Date();
                booking.cancelled_by = staff.staffId || null;
                booking.hold_expires_at = null;
                await manager.getRepository(booking_entity_1.BookingRoom).update({ bookings_id: booking.id }, { room_id: null });
                await manager.getRepository(booking_entity_1.LockPin).update({ booking_id: booking.id }, { status: 'revoked' });
            }
            const previous = { ...row };
            row.status = row.type === 'refund' && data.status === 'approved' ? 'processed' : data.status;
            row.staff_reply = data.staff_reply;
            row.handled_by = staff.actor;
            row.handled_at = new Date().toISOString();
            booking.checkout_data = { ...booking.checkout_data, requests: rows };
            await manager.getRepository(booking_entity_1.Booking).save(booking);
            await manager.getRepository(booking_entity_1.AuditLog).save({ actor: staff.actor, action: 'REVIEW_CUSTOMER_REQUEST', entity_type: 'BOOKINGS', entity_id: booking.id, old_value: JSON.stringify(previous), new_value: JSON.stringify(row) });
            return { message: data.status === 'approved' ? (row.type === 'cancel' ? 'Đã duyệt hủy đơn. Hoàn tiền (nếu có) được xử lý riêng.' : 'Đã cộng 50% tiền hoàn vào số dư khách hàng.') : 'Đã cập nhật phản hồi cho khách.' };
        });
    }
};
exports.CustomerManagementService = CustomerManagementService;
exports.CustomerManagementService = CustomerManagementService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeorm_1.DataSource])
], CustomerManagementService);
//# sourceMappingURL=customer-management.service.js.map