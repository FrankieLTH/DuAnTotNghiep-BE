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
exports.CustomerBookingsService = void 0;
const room_inventory_service_1 = require("../rooms/room-inventory.service");
const customer_stay_window_1 = require("./customer-stay-window");
const common_1 = require("@nestjs/common");
const typeorm_1 = require("typeorm");
const crypto_1 = require("crypto");
const user_entity_1 = require("../../entities/user.entity");
const room_entity_1 = require("../../entities/room.entity");
const booking_entity_1 = require("../../entities/booking.entity");
const enums_1 = require("../../../../shared/enums");
const recommendation_1 = require("../../../../shared/recommendation");
const customer_finance_1 = require("./customer-finance");
const constants_1 = require("../../../../shared/constants");
const bangkok_date_1 = require("../../common/utils/bangkok-date");
let CustomerBookingsService = class CustomerBookingsService {
    constructor(db, inventory) {
        this.db = db;
        this.inventory = inventory;
    }
    async list(customerId, query) {
        const page = query.page || 1;
        const [bookings, total] = await this.db.getRepository(booking_entity_1.Booking).findAndCount({
            where: { customer_id: customerId, ...(query.status ? { booking_status: query.status } : {}) },
            relations: ['apartment', 'room', 'room.room_type', 'booking_rooms', 'booking_rooms.room_type', 'booking_rooms.room'],
            order: { created_at: 'DESC', id: 'DESC' }, skip: (page - 1) * 10, take: 10,
        });
        const ids = bookings.map(b => b.id);
        const payments = ids.length ? await this.db.getRepository(booking_entity_1.Payment).find({ where: { booking_id: (0, typeorm_1.In)(ids) } }) : [];
        const transactions = ids.length ? await this.db.getRepository(booking_entity_1.Transaction).find({ where: { booking_id: (0, typeorm_1.In)(ids) } }) : [];
        const refunds = ids.length ? await this.db.getRepository(booking_entity_1.Refund).find({ where: { booking_id: (0, typeorm_1.In)(ids) } }) : [];
        return { items: bookings.map(b => this.serialize(b, payments.filter(p => p.booking_id === b.id), transactions.filter(t => t.booking_id === b.id), refunds.filter(r => r.booking_id === b.id))), total, page, page_size: 10 };
    }
    async detail(customerId, id) {
        const b = await this.db.getRepository(booking_entity_1.Booking).findOne({
            where: { id, customer_id: customerId },
            relations: ['apartment', 'room', 'room.room_type', 'booking_rooms', 'booking_rooms.room_type', 'booking_rooms.room'],
        });
        if (!b)
            throw new common_1.NotFoundException('Không tìm thấy booking.');
        const payments = await this.db.getRepository(booking_entity_1.Payment).find({ where: { booking_id: id }, order: { created_at: 'DESC' } });
        const transactions = await this.db.getRepository(booking_entity_1.Transaction).find({ where: { booking_id: id }, order: { created_at: 'DESC' } });
        const refunds = await this.db.getRepository(booking_entity_1.Refund).find({ where: { booking_id: id }, order: { created_at: 'DESC' } });
        return {
            ...this.serialize(b, payments, transactions, refunds),
            payments: payments.map(p => ({ id: p.id, amount: Number(p.amount), status: p.payment_status, paid_at: p.paid_at })),
            transactions: transactions.map(t => ({ id: t.id, type: t.type, amount: Number(t.amount), payment_method: t.payment_method, created_at: t.created_at })),
            refunds: refunds
                .map(r => ({ id: r.id, amount: Number(r.refund_amount), status: r.status, created_at: r.created_at })),
            verification_status: b.verification_status,
        };
    }
    serialize(b, payments, transactions, refunds = []) {
        const paid = (0, customer_finance_1.customerNetPaid)(payments, transactions, refunds);
        const total = Number(b.total_price);
        const payment_status = paid >= total && total > 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
        return {
            id: b.id, booking_code: b.booking_code, booking_status: b.booking_status,
            apartment_name: b.apartment?.name || b.room?.apartment?.name || null,
            address: b.apartment?.address || null, booked_start_time: b.booked_start_time, booked_end_time: b.booked_end_time,
            adults: b.adults, children: b.children, total_price: total, discount_amount: Number(b.discount_amount),
            paid_amount: paid, remaining_amount: Math.max(0, total - paid), payment_status,
            hold_expires_at: b.hold_expires_at, created_at: b.created_at,
            can_resume: (b.booking_status === 'expired' || (['draft', 'pending_payment'].includes(b.booking_status) && !!b.hold_expires_at && b.hold_expires_at <= new Date())) && (0, customer_stay_window_1.isStayBookableNow)(b.booked_start_time, b.booked_end_time) && !!b.checkout_data?.booker && paid === 0,
            can_continue: ['draft', 'pending_payment'].includes(b.booking_status) && !!b.hold_expires_at && b.hold_expires_at > new Date(),
            rooms: b.booking_rooms?.length ? b.booking_rooms.map(r => ({ room_type_name: r.room_type?.name, room_number: ['confirmed', 'checked_in', 'checked_out'].includes(b.booking_status) && paid >= total ? r.room?.room_number || null : null }))
                : b.room ? [{ room_type_name: b.room.room_type?.name, room_number: ['confirmed', 'checked_in', 'checked_out'].includes(b.booking_status) && paid >= total ? b.room.room_number : null }] : [],
        };
    }
    ensureCheckoutOpen(booking) {
        if (!['draft', 'pending_payment'].includes(booking.booking_status) || !booking.hold_expires_at || booking.hold_expires_at <= new Date()) {
            throw new common_1.ConflictException('Đơn đã hết thời gian giữ chỗ hoặc không còn được tiếp tục. Vui lòng chọn phòng lại.');
        }
    }
    async resume(customerId, id) {
        await this.db.transaction(async (manager) => {
            const original = await manager.getRepository(booking_entity_1.Booking).findOne({ where: { id, customer_id: customerId }, relations: ['booking_rooms'] });
            if (!original)
                throw new common_1.NotFoundException('Không tìm thấy booking.');
            const quantities = new Map();
            for (const row of original.booking_rooms)
                quantities.set(row.room_types_id, (quantities.get(row.room_types_id) || 0) + 1);
            if (!quantities.size || !original.checkout_data?.booker)
                throw new common_1.ConflictException('Đơn này cần lễ tân hỗ trợ để tiếp tục.');
            const types = [];
            for (const typeId of [...quantities.keys()].sort((a, b) => a - b)) {
                const type = await manager.getRepository(room_entity_1.RoomType).findOne({ where: { id: typeId, is_active: true }, lock: { mode: 'pessimistic_write' } });
                if (!type)
                    throw new common_1.ConflictException('Loại phòng này hiện không còn nhận đặt.');
                types.push(type);
            }
            const booking = await manager.getRepository(booking_entity_1.Booking).findOne({ where: { id, customer_id: customerId }, lock: { mode: 'pessimistic_write' } });
            if (!booking)
                throw new common_1.NotFoundException('Không tìm thấy booking.');
            const now = new Date();
            if (['draft', 'pending_payment'].includes(booking.booking_status) && booking.hold_expires_at > now)
                return;
            if (!['expired', 'draft', 'pending_payment'].includes(booking.booking_status))
                throw new common_1.ConflictException('Trạng thái đơn không cho phép tiếp tục đặt phòng.');
            if (!(0, customer_stay_window_1.isStayBookableNow)(booking.booked_start_time, booking.booked_end_time, now))
                throw new common_1.ConflictException('Ngày ở đã qua hoặc đã hết giờ trả phòng. Vui lòng chọn ngày ở mới.');
            if (await manager.getRepository(booking_entity_1.Payment).createQueryBuilder('p').where('p.booking_id = :id', { id }).andWhere("(p.payment_status != 'failed' OR p.provider_data IS NULL)").getCount() || await manager.getRepository(booking_entity_1.Transaction).countBy({ booking_id: id }) || await manager.getRepository(booking_entity_1.Refund).countBy({ booking_id: id }))
                throw new common_1.ConflictException('Đơn có giao dịch cần lễ tân kiểm tra trước khi tiếp tục.');
            const date = (d) => (0, bangkok_date_1.bangkokDateString)(d);
            const window = (0, recommendation_1.computeStayWindow)(date(booking.booked_start_time), date(booking.booked_end_time), booking.stay_type || 'fullday');
            const available = await this.inventory.available(types.map(t => t.id), booking.booked_start_time, booking.booked_end_time, manager, id);
            const used = new Set();
            const bedCounts = { ...(booking.checkout_data?.extras?.extra_beds_by_type || {}) };
            let total = 0, bedTotal = 0;
            for (const line of original.booking_rooms) {
                const unit = available.find(u => u.type.id === line.room_types_id && !used.has(u.room.id) && (!line.room_id || u.room.id === line.room_id));
                if (!unit)
                    throw new common_1.ConflictException('Phòng đã có khách khác giữ chỗ hoặc đang bảo trì. Vui lòng chọn phòng hoặc ngày ở khác.');
                used.add(unit.room.id);
                const extraBed = line.pricing_snapshot ? !!line.pricing_snapshot.extra_bed : Number(bedCounts[line.room_types_id] || 0) > 0;
                if (!line.pricing_snapshot && extraBed)
                    bedCounts[line.room_types_id]--;
                const snapshot = this.inventory.snapshot(unit, window.nightsOrDays, window.priceFactor, extraBed);
                await manager.getRepository(booking_entity_1.BookingRoom).update(line.id, { room_id: unit.room.id, unit_price: snapshot.room_total, pricing_snapshot: snapshot });
                total += snapshot.room_total + snapshot.extra_bed_total;
                bedTotal += snapshot.extra_bed_total;
            }
            if (booking.checkout_data?.extras)
                booking.checkout_data.extras.extra_bed_total = bedTotal;
            const storedDiscount = Math.max(0, Number(booking.discount_amount || 0));
            booking.total_price = Math.max(0, Math.round(total) - storedDiscount);
            booking.hold_expires_at = new Date(Math.floor((Date.now() + 15 * 60000) / 1000) * 1000);
            const guests = booking.checkout_data?.guests || [];
            const completedGuests = await manager.getRepository(booking_entity_1.BookingGuest).countBy({ bookings_id: id });
            booking.booking_status = completedGuests === booking.adults + booking.children && guests.length === completedGuests && guests.every(g => g.slot_status === 'confirmed') ? enums_1.BookingStatus.PENDING_PAYMENT : enums_1.BookingStatus.DRAFT;
            await manager.getRepository(booking_entity_1.Booking).save(booking);
        });
        return this.checkout(customerId, id);
    }
    async checkout(customerId, id) {
        const booking = await this.db.getRepository(booking_entity_1.Booking).findOne({ where: { id, customer_id: customerId }, relations: ['customer', 'apartment', 'booking_rooms', 'booking_rooms.room_type'] });
        if (!booking)
            throw new common_1.NotFoundException('Không tìm thấy booking.');
        this.ensureCheckoutOpen(booking);
        const date = (d) => (0, bangkok_date_1.bangkokDateString)(d);
        const stayNights = (0, recommendation_1.computeStayWindow)(date(booking.booked_start_time), date(booking.booked_end_time), booking.stay_type || 'fullday').nightsOrDays;
        const selections = new Map();
        for (const line of booking.booking_rooms) {
            const snapshot = line.pricing_snapshot;
            const key = snapshot ? `room:${line.room_id}` : `type:${line.room_types_id}`;
            const old = selections.get(key);
            if (old) {
                old.count++;
                continue;
            }
            selections.set(key, { room_type_id: line.room_types_id, room_ids: line.room_id ? [line.room_id] : undefined, room_type_name: line.room_type?.name || 'Loại phòng', room_number: null, room_type_image: '', count: 1, price: Number(line.unit_price) / stayNights, base_price_per_night: snapshot?.base_nightly_price ?? Number(line.unit_price) / stayNights, feature_price_per_night: snapshot?.feature_price_per_night || 0, features: snapshot?.features || [], max_occupancy: line.room_type?.max_occupancy || 1, has_extra_bed: snapshot ? !!snapshot.extra_bed : Number(booking.checkout_data?.extras?.extra_beds_by_type?.[line.room_types_id] || 0) > 0, extra_beds: snapshot ? (snapshot.extra_bed ? 1 : 0) : Number(booking.checkout_data?.extras?.extra_beds_by_type?.[line.room_types_id] || 0) });
        }
        const types = [...selections.values()];
        const saved = booking.checkout_data || {};
        const guests = saved.guests?.length ? saved.guests : Array.from({ length: booking.adults + booking.children }, (_, i) => ({ id: `slot-${i + 1}`, slot_index: i + 1, guest_type: i < booking.adults ? 'adult' : 'child', full_name: '', date_of_birth: '', is_booker: i === 0 && saved.booker?.is_staying !== false, is_foreigner: false, id_type: 'cccd', id_number: '', slot_status: 'empty', retry_count: 0 }));
        const payments = await this.db.getRepository(booking_entity_1.Payment).findBy({ booking_id: id });
        const transactions = await this.db.getRepository(booking_entity_1.Transaction).findBy({ booking_id: id });
        const refunds = await this.db.getRepository(booking_entity_1.Refund).findBy({ booking_id: id });
        const paid = (0, customer_finance_1.customerNetPaid)(payments, transactions, refunds);
        return {
            paid_amount: paid, remaining_amount: Math.max(0, Number(booking.total_price) - paid),
            id: String(id), server_booking_id: id, booking_code: booking.booking_code,
            apartment_id: booking.apartment_id, apartment_name: booking.apartment?.name || '', apartment_address: booking.apartment?.address || '',
            room_type_id: types[0]?.room_type_id, room_type_name: types[0]?.room_type_name || '', room_type_image: '', booking_rooms: types,
            num_rooms: booking.booking_rooms.length, check_in_date: date(booking.booked_start_time), check_out_date: date(booking.booked_end_time),
            stay_type: booking.stay_type || 'fullday', nights: stayNights,
            num_adults: booking.adults, num_children: booking.children, children_ages: [], price_breakdown: [],
            extra_bed_fee: Number(saved.extras?.extra_bed_total || 0), has_extra_bed: Number(saved.extras?.extra_bed_total || 0) > 0,
            room_subtotal: Number(booking.total_price) - Number(saved.extras?.extra_bed_total || 0), extra_fee_total: Number(saved.extras?.extra_bed_total || 0), service_total: 0, discount_amount: Number(booking.discount_amount), total_price: Number(booking.total_price),
            hold_expires_at: booking.hold_expires_at.getTime(), status: booking.booking_status === 'draft' ? 'pending_info' : 'pending_payment',
            resume_stage: booking.booking_status === 'draft' ? 'guests' : 'payment',
            booker: { ...saved.booker, full_name: saved.booker?.full_name || booking.customer.full_name, email: booking.customer.email, phone: saved.booker?.phone || booking.customer.phone || '', is_staying: saved.booker?.is_staying !== false, email_verified: true, consent_data_protection: true },
            guests,
        };
    }
    async updateBooker(customerId, id, data) {
        return this.db.transaction(async (manager) => {
            const booking = await manager.getRepository(booking_entity_1.Booking).findOne({ where: { id, customer_id: customerId }, lock: { mode: 'pessimistic_write' } });
            if (!booking)
                throw new common_1.NotFoundException('Không tìm thấy booking.');
            this.ensureCheckoutOpen(booking);
            const customer = await manager.getRepository(user_entity_1.Customer).findOneByOrFail({ id: customerId });
            booking.checkout_data = { ...booking.checkout_data, booker: { ...data, email: customer.email, consent_data_protection: true } };
            await manager.getRepository(booking_entity_1.Booking).save(booking);
            return { booking_id: id, booking_code: booking.booking_code, total_price: Number(booking.total_price), hold_expires_at: booking.hold_expires_at };
        });
    }
    async saveGuestDraft(customerId, id, data) {
        return this.db.transaction(async (manager) => {
            const booking = await manager.getRepository(booking_entity_1.Booking).findOne({ where: { id, customer_id: customerId }, lock: { mode: 'pessimistic_write' } });
            if (!booking)
                throw new common_1.NotFoundException('Không tìm thấy booking.');
            this.ensureCheckoutOpen(booking);
            if (booking.booking_status !== 'draft')
                throw new common_1.ConflictException('Đơn đã sang bước thanh toán.');
            if (data.guests.length !== booking.adults + booking.children)
                throw new common_1.BadRequestException('Số người ở không khớp với đơn.');
            booking.checkout_data = { ...booking.checkout_data, guests: data.guests.map((g, i) => ({ ...g, id: `slot-${i + 1}`, slot_index: i + 1, retry_count: 0 })) };
            await manager.getRepository(booking_entity_1.Booking).save(booking);
            return { saved: true };
        });
    }
    async completeCheckout(customerId, id, data) {
        return this.db.transaction(async (manager) => {
            const booking = await manager.getRepository(booking_entity_1.Booking).findOne({ where: { id, customer_id: customerId }, lock: { mode: 'pessimistic_write' } });
            if (!booking)
                throw new common_1.NotFoundException('Không tìm thấy booking.');
            this.ensureCheckoutOpen(booking);
            if (data.guests.length !== booking.adults + booking.children || data.guests.filter(g => g.guest_type === 'adult').length !== booking.adults)
                throw new common_1.BadRequestException('Danh sách người ở chưa khớp số khách đã đặt.');
            const documents = data.guests.map(g => g.id_number?.trim()).filter(Boolean);
            if (new Set(documents).size !== documents.length)
                throw new common_1.BadRequestException('Giấy tờ của các thành viên bị trùng.');
            for (const guest of data.guests) {
                const dob = (0, bangkok_date_1.parseBangkokDate)(guest.date_of_birth);
                if (!(0, bangkok_date_1.isBangkokDateOnly)(guest.date_of_birth) || dob >= booking.booked_start_time)
                    throw new common_1.BadRequestException('Ngày sinh của thành viên không hợp lệ.');
                const age = Math.floor((booking.booked_start_time.getTime() - dob.getTime()) / (365.25 * 86400000));
                if ((guest.guest_type === 'adult' || age >= 10) && !guest.id_number?.trim())
                    throw new common_1.BadRequestException('Thiếu số giấy tờ của người ở.');
            }
            await manager.getRepository(booking_entity_1.BookingGuest).delete({ bookings_id: id });
            await manager.getRepository(booking_entity_1.BookingGuest).save(data.guests.map(g => ({ bookings_id: id, full_name: g.full_name.trim(), date_of_birth: new Date(`${g.date_of_birth}T00:00:00+07:00`), guest_type: g.is_booker ? enums_1.GuestType.PRIMARY : enums_1.GuestType.ADDITIONAL, is_staying: true, doc_type: g.id_type, doc_number: g.id_number?.trim() || null, status: enums_1.GuestSlotStatus.EMPTY })));
            booking.checkout_data = { ...booking.checkout_data, guests: data.guests.map((g, i) => ({ ...g, id: `slot-${i + 1}`, slot_index: i + 1, slot_status: 'confirmed', retry_count: 0 })) };
            booking.booking_status = enums_1.BookingStatus.PENDING_PAYMENT;
            booking.verification_status = 'pending';
            await manager.getRepository(booking_entity_1.Booking).save(booking);
            return { booking_id: id, booking_code: booking.booking_code, booking_status: booking.booking_status, total_price: Number(booking.total_price), hold_expires_at: booking.hold_expires_at };
        });
    }
    async createGuestBooking(data, draft = false) {
        const selected = data.selected_rooms || (data.room_type_id ? [{ room_type_id: data.room_type_id, quantity: data.num_rooms || 1, extra_beds: 0, room_ids: undefined }] : []);
        const quantities = new Map();
        const extraBeds = new Map();
        for (const item of selected) {
            if ((item.extra_beds || 0) > item.quantity)
                throw new common_1.BadRequestException('Mỗi phòng chỉ được chọn tối đa một nệm phụ.');
            quantities.set(item.room_type_id, (quantities.get(item.room_type_id) || 0) + item.quantity);
            extraBeds.set(item.room_type_id, (extraBeds.get(item.room_type_id) || 0) + (item.extra_beds || 0));
        }
        const extraBedCount = [...extraBeds.values()].reduce((sum, count) => sum + count, 0);
        const roomCount = [...quantities.values()].reduce((a, b) => a + b, 0);
        if (!roomCount || roomCount > 10 || roomCount > data.adults)
            throw new common_1.BadRequestException('Chọn từ 1 đến 10 phòng, mỗi phòng có ít nhất một người lớn.');
        const stayType = data.stay_type || 'fullday';
        const todayBangkok = (0, bangkok_date_1.bangkokDateString)(new Date());
        const inDate = data.check_in_date;
        if (!inDate || inDate < todayBangkok)
            throw new common_1.BadRequestException('Ngày nhận phòng không được ở quá khứ. Vui lòng chọn lại ngày.');
        let outDate = data.check_out_date;
        if (!outDate || (stayType !== 'daytime' && outDate <= inDate)) {
            const nextD = new Date(new Date(inDate).getTime() + (stayType === 'daytime' ? 0 : 86400000));
            outDate = (0, bangkok_date_1.bangkokDateString)(nextD);
        }
        const window = (0, recommendation_1.computeStayWindow)(inDate, outDate, stayType);
        const start = new Date(`${window.startAt}+07:00`), end = new Date(`${window.endAt}+07:00`);
        if (window.nightsOrDays > 90)
            throw new common_1.BadRequestException('Số đêm lưu trú tối đa là 90 đêm.');
        return this.db.transaction(async (manager) => {
            const types = [];
            for (const id of [...quantities.keys()].sort((a, b) => a - b)) {
                const type = await manager.getRepository(room_entity_1.RoomType).findOne({ where: { id, is_active: true }, lock: { mode: 'pessimistic_write' } });
                if (!type)
                    throw new common_1.NotFoundException('Loại phòng không khả dụng.');
                types.push(type);
            }
            if (new Set(types.map(t => t.apartment_id)).size !== 1)
                throw new common_1.BadRequestException('Các phòng phải thuộc cùng một chi nhánh.');
            if (types.reduce((sum, t) => sum + t.max_occupancy * quantities.get(t.id), extraBedCount) < data.adults)
                throw new common_1.BadRequestException('Số khách vượt sức chứa phòng.');
            const available = await this.inventory.available(types.map(t => t.id), start, end, manager, 0, types[0].apartment_id);
            const used = new Set();
            const quoted = [];
            for (const selection of selected) {
                const requested = selection.room_ids;
                if (requested && (!Array.isArray(requested) || requested.length !== selection.quantity || new Set(requested).size !== requested.length))
                    throw new common_1.BadRequestException('Danh sách phòng cụ thể không khớp số lượng.');
                const candidates = available.filter(u => u.type.id === selection.room_type_id && !used.has(u.room.id) && (!requested || requested.includes(u.room.id)));
                if (candidates.length < selection.quantity)
                    throw new common_1.BadRequestException('Không còn đủ phòng cho thời gian đã chọn. Phòng có đặc điểm này có thể đã được giữ hoặc đang bảo trì.');
                for (const [index, unit] of candidates.slice(0, selection.quantity).entries()) {
                    used.add(unit.room.id);
                    quoted.push({ unit, snapshot: this.inventory.snapshot(unit, window.nightsOrDays, window.priceFactor, index < (selection.extra_beds || 0)) });
                }
            }
            let total = quoted.reduce((sum, q) => sum + q.snapshot.room_total, 0);
            const extraBedTotal = extraBedCount * constants_1.EXTRA_BED_PRICE_PER_NIGHT * window.nightsOrDays;
            total += extraBedTotal;
            const customer = await manager.getRepository(user_entity_1.Customer).findOneBy({ email: data.email.trim().toLowerCase(), is_blocked: false, is_hidden: false });
            if (!customer)
                throw new common_1.BadRequestException('Vui lòng xác thực email người đặt trước.');
            if (!customer.account_created_at)
                await manager.getRepository(user_entity_1.Customer).update(customer.id, { full_name: data.full_name, phone: data.phone || customer.phone });
            const booking = await manager.getRepository(booking_entity_1.Booking).save({
                booking_code: `BK-${(0, crypto_1.randomUUID)().slice(0, 8).toUpperCase()}`, customer_id: customer.id,
                apartment_id: types[0].apartment_id, booking_type: (stayType === 'daytime' ? 'daily' : stayType === 'fullday' ? 'extended' : 'overnight'),
                room_id: quoted[0]?.unit?.room?.id || null,
                room_type_id: types[0]?.id || null,
                stay_type: stayType, start_at: start, end_at: end, booked_start_time: start, booked_end_time: end,
                adults: data.adults, children: data.children, booking_status: draft ? enums_1.BookingStatus.DRAFT : enums_1.BookingStatus.PENDING_PAYMENT,
                checkout_data: { extras: { extra_beds_by_type: Object.fromEntries(extraBeds), extra_bed_nightly_rate: constants_1.EXTRA_BED_PRICE_PER_NIGHT, extra_bed_total: extraBedTotal }, booker: { full_name: data.full_name, email: data.email.trim().toLowerCase(), phone: data.phone || '', is_staying: data.is_staying !== false, consent_data_protection: true } },
                total_price: Math.round(total), hold_expires_at: new Date(Math.floor((Date.now() + 15 * 60000) / 1000) * 1000),
            });
            let adultsLeft = data.adults;
            for (const [index, q] of quoted.entries()) {
                const adults = Math.min(q.unit.type.max_occupancy + (q.snapshot.extra_bed ? 1 : 0), adultsLeft - (quoted.length - index - 1));
                adultsLeft -= adults;
                await manager.getRepository(booking_entity_1.BookingRoom).save({ bookings_id: booking.id, room_types_id: q.unit.type.id, room_id: q.unit.room.id, unit_price: q.snapshot.room_total, pricing_snapshot: q.snapshot, adults, children: index === 0 ? data.children : 0 });
            }
            return { booking_id: booking.id, booking_code: booking.booking_code, booking_status: booking.booking_status, total_price: Number(booking.total_price), hold_expires_at: booking.hold_expires_at };
        });
    }
};
exports.CustomerBookingsService = CustomerBookingsService;
exports.CustomerBookingsService = CustomerBookingsService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeorm_1.DataSource, room_inventory_service_1.RoomInventoryService])
], CustomerBookingsService);
//# sourceMappingURL=customer-bookings.service.js.map