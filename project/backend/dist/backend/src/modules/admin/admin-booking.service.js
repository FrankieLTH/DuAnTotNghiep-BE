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
var AdminBookingService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminBookingService = void 0;
const booking_entity_1 = require("../../entities/booking.entity");
const customer_finance_1 = require("../customer/customer-finance");
const common_1 = require("@nestjs/common");
const typeorm_1 = require("typeorm");
const dayjs_1 = __importDefault(require("dayjs"));
const index_1 = require("../../../../shared/index");
const audit_log_service_1 = require("./audit-log.service");
const auto_room_assignment_service_1 = require("./auto-room-assignment.service");
const realtime_sync_service_1 = require("./realtime-sync.service");
const booking_state_machine_service_1 = require("./booking-state-machine.service");
const pin_delivery_service_1 = require("../locks/pin-delivery.service");
let AdminBookingService = AdminBookingService_1 = class AdminBookingService {
    constructor(dataSource, auditLogService, autoRoomAssignmentService, realtimeSyncService, stateMachineService, pinDelivery) {
        this.dataSource = dataSource;
        this.auditLogService = auditLogService;
        this.autoRoomAssignmentService = autoRoomAssignmentService;
        this.realtimeSyncService = realtimeSyncService;
        this.stateMachineService = stateMachineService;
        this.pinDelivery = pinDelivery;
        this.logger = new common_1.Logger(AdminBookingService_1.name);
        this.dateCountsCache = new Map();
    }
    checkPermission(staff, permission) {
        const permissions = index_1.ROLE_PERMISSIONS[staff.role] || [];
        if (!permissions.includes(permission)) {
            throw new common_1.ForbiddenException(`Tài khoản vai trò '${staff.role}' không có quyền thực hiện hành động này.`);
        }
    }
    enforceBranchAccess(staff, targetApartmentId) {
        if (staff.role === index_1.StaffRole.MANAGER) {
            if (!staff.apartment_id) {
                throw new common_1.ForbiddenException('Tài khoản Quản lý chưa được liên kết với chi nhánh nào.');
            }
            if (targetApartmentId && targetApartmentId !== staff.apartment_id) {
                throw new common_1.ForbiddenException('Bạn chỉ có quyền xem và thao tác dữ liệu thuộc chi nhánh được phân công.');
            }
            return staff.apartment_id;
        }
        return targetApartmentId || undefined;
    }
    async getBookings(filters, staff) {
        this.checkPermission(staff, index_1.Permission.VIEW_BOOKINGS);
        const scopedApartmentId = this.enforceBranchAccess(staff, filters.apartment_id);
        const page = Math.max(1, Number(filters.page || 1));
        const limit = Math.min(100, Math.max(1, Number(filters.limit || 15)));
        const offset = (page - 1) * limit;
        let whereClause = '1=1';
        const params = [];
        const tab = filters.tab || 'pending_payment';
        if (tab === 'pending_payment') {
            whereClause += ` AND b.booking_status = 'pending_payment'`;
        }
        else if (tab === 'confirmed') {
            if (filters.sub_status) {
                whereClause += ` AND b.booking_status = ?`;
                params.push(filters.sub_status);
            }
            else {
                whereClause += ` AND b.booking_status IN ('confirmed', 'checked_in', 'checked_out')`;
            }
        }
        else if (tab === 'expired') {
            whereClause += ` AND b.booking_status = 'expired'`;
        }
        else if (tab === 'cancelled') {
            whereClause += ` AND b.booking_status = 'cancelled'`;
        }
        if (scopedApartmentId) {
            whereClause += ` AND b.apartment_id = ?`;
            params.push(scopedApartmentId);
        }
        if (filters.booking_type) {
            whereClause += ` AND b.booking_type = ?`;
            params.push(filters.booking_type);
        }
        if (filters.check_in_from) {
            whereClause += ` AND b.booked_start_time >= ?`;
            params.push(filters.check_in_from);
        }
        if (filters.check_in_to) {
            whereClause += ` AND b.booked_start_time <= ?`;
            params.push(filters.check_in_to);
        }
        if (filters.room_type_id) {
            whereClause += ` AND EXISTS (SELECT 1 FROM Booking_rooms br WHERE br.bookings_id = b.id AND br.room_types_id = ?)`;
            params.push(filters.room_type_id);
        }
        if (filters.source) {
            whereClause += ` AND b.source = ?`;
            params.push(filters.source);
        }
        if (filters.is_waiting_info) {
            whereClause += ` AND (b.verification_status = 'pending' OR EXISTS (SELECT 1 FROM booking_guests bg WHERE bg.bookings_id = b.id AND bg.status IN ('empty', 'uploading', 'ocr_low_confidence')))`;
        }
        if (filters.search && filters.search.trim()) {
            const searchPattern = `%${filters.search.trim()}%`;
            whereClause += ` AND (b.booking_code LIKE ? OR c.full_name LIKE ? OR c.email LIKE ? OR c.phone LIKE ? OR b.lock_email LIKE ?)`;
            params.push(searchPattern, searchPattern, searchPattern, searchPattern, searchPattern);
        }
        if (filters.dateView === 'today') {
            const todayVN = (0, index_1.getVietnamDateString)();
            if (filters.dateSub === 'checkin') {
                whereClause += ` AND DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) = ?`;
                params.push(todayVN);
            }
            else if (filters.dateSub === 'checkout') {
                whereClause += ` AND DATE(CONVERT_TZ(b.booked_end_time, '+00:00', '+07:00')) = ?`;
                params.push(todayVN);
            }
            else if (filters.dateSub === 'staying') {
                whereClause += ` AND (b.booking_status = 'checked_in' OR (DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) <= ? AND DATE(CONVERT_TZ(b.booked_end_time, '+00:00', '+07:00')) >= ?))`;
                params.push(todayVN, todayVN);
            }
            else {
                whereClause += ` AND (DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) = ? OR DATE(CONVERT_TZ(b.booked_end_time, '+00:00', '+07:00')) = ? OR b.booking_status = 'checked_in' OR (DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) <= ? AND DATE(CONVERT_TZ(b.booked_end_time, '+00:00', '+07:00')) >= ?))`;
                params.push(todayVN, todayVN, todayVN, todayVN);
            }
        }
        else if (filters.dateView === 'upcoming') {
            const todayVN = (0, index_1.getVietnamDateString)();
            const tomorrowVN = (0, index_1.getVietnamDateString)(new Date(Date.now() + 86400000));
            if (filters.dateSub === 'tomorrow') {
                whereClause += ` AND DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) = ?`;
                params.push(tomorrowVN);
            }
            else if (filters.dateSub === '7days') {
                const in7DaysVN = (0, index_1.getVietnamDateString)(new Date(Date.now() + 7 * 86400000));
                whereClause += ` AND DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) >= ? AND DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) <= ?`;
                params.push(tomorrowVN, in7DaysVN);
            }
            else if (filters.dateSub === '30days') {
                const in30DaysVN = (0, index_1.getVietnamDateString)(new Date(Date.now() + 30 * 86400000));
                whereClause += ` AND DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) >= ? AND DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) <= ?`;
                params.push(tomorrowVN, in30DaysVN);
            }
            else if (filters.dateSub === 'custom') {
                if (filters.from) {
                    whereClause += ` AND DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) >= ?`;
                    params.push((0, index_1.getVietnamDateString)(filters.from));
                }
                if (filters.to) {
                    whereClause += ` AND DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) <= ?`;
                    params.push((0, index_1.getVietnamDateString)(filters.to));
                }
            }
            else {
                whereClause += ` AND DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) > ?`;
                params.push(todayVN);
            }
        }
        let sortBy = filters.sort_by === 'booked_start_time' ? 'b.booked_start_time' : 'b.created_at';
        let sortOrder = filters.sort_order === 'ASC' ? 'ASC' : 'DESC';
        if (filters.dateView && filters.dateView !== 'all' && !filters.sort_by) {
            sortBy = 'b.booked_start_time';
            sortOrder = 'ASC';
        }
        const countQuery = `
      SELECT COUNT(DISTINCT b.id) AS total
      FROM BOOKINGS b
      LEFT JOIN CUSTOMER c ON b.customer_id = c.customer_id
      WHERE ${whereClause}
    `;
        const countResult = await this.dataSource.query(countQuery, params);
        const total = Number(countResult[0]?.total || 0);
        const selectQuery = `
      SELECT 
        b.id,
        b.booking_code,
        b.apartment_id,
        apt.name AS apartment_name,
        b.customer_id,
        c.full_name AS customer_name,
        c.email AS customer_email,
        c.phone AS customer_phone,
        b.booking_type,
        b.booked_start_time,
        b.booked_end_time,
        b.check_in_actual,
        b.check_out_actual,
        b.booking_status,
        b.verification_status,
        b.source,
        b.adults,
        b.children,
        b.is_booked_for_other,
        b.lock_email,
        b.total_price,
        b.discount_amount,
        b.hold_expires_at,
        b.created_at
      FROM BOOKINGS b
      LEFT JOIN APARTMENT apt ON b.apartment_id = apt.id
      LEFT JOIN CUSTOMER c ON b.customer_id = c.customer_id
      WHERE ${whereClause}
      ORDER BY ${sortBy} ${sortOrder}
      LIMIT ? OFFSET ?
    `;
        const rawBookings = await this.dataSource.query(selectQuery, [...params, limit, offset]);
        const now = (0, dayjs_1.default)();
        for (const b of rawBookings) {
            if (b.hold_expires_at) {
                const remainingSeconds = Math.max(0, (0, dayjs_1.default)(b.hold_expires_at).diff(now, 'second'));
                b.hold_remaining_seconds = remainingSeconds;
                b.is_hold_expired = remainingSeconds === 0;
            }
            else {
                b.hold_remaining_seconds = null;
                b.is_hold_expired = false;
            }
            const rooms = await this.dataSource.query(`SELECT br.id, br.room_types_id, rt.name AS room_type_name, rt.base_price, br.unit_price, br.pricing_snapshot, br.room_id, r.room_number
         FROM Booking_rooms br
         LEFT JOIN room_types rt ON br.room_types_id = rt.id
         LEFT JOIN ROOMS r ON br.room_id = r.room_id
         WHERE br.bookings_id = ?`, [b.id]);
            b.booking_rooms = rooms.map((r) => ({
                ...r,
                room_display: r.room_number ? `Phòng ${r.room_number}` : 'Chưa gán',
            }));
            const guests = await this.dataSource.query(`SELECT id, guest_type, full_name, doc_type, doc_number, status, doc_deleted_at
         FROM booking_guests
         WHERE bookings_id = ?`, [b.id]);
            b.guests = guests.map((g) => ({
                ...g,
                doc_number_masked: (0, index_1.maskDocumentNumber)(g.doc_number),
            }));
            await this.savedPriceSummary(b);
        }
        return {
            tab,
            total,
            page,
            limit,
            total_pages: Math.ceil(total / limit),
            items: rawBookings,
        };
    }
    async getDateCounts(apartmentId) {
        const key = apartmentId ? String(apartmentId) : 'all';
        const now = Date.now();
        const cached = this.dateCountsCache.get(key);
        if (cached && cached.expiresAt > now) {
            return cached.counts;
        }
        const todayVN = (0, index_1.getVietnamDateString)();
        let aptFilter = '';
        const params = [];
        if (apartmentId && Number(apartmentId) > 0) {
            aptFilter = 'AND b.apartment_id = ?';
            params.push(Number(apartmentId));
        }
        const sql = `
      SELECT
        COUNT(DISTINCT CASE
          WHEN b.booking_status NOT IN ('cancelled', 'expired')
            AND (
              DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) = '${todayVN}'
              OR DATE(CONVERT_TZ(b.booked_end_time, '+00:00', '+07:00')) = '${todayVN}'
              OR b.booking_status = 'checked_in'
              OR (
                DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) <= '${todayVN}'
                AND DATE(CONVERT_TZ(b.booked_end_time, '+00:00', '+07:00')) >= '${todayVN}'
              )
            ) THEN b.id END) AS today_count,
        COUNT(DISTINCT CASE
          WHEN b.booking_status NOT IN ('cancelled', 'expired')
            AND DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) > '${todayVN}'
            THEN b.id END) AS upcoming_count
      FROM BOOKINGS b
      WHERE 1=1 ${aptFilter}
    `;
        const rows = await this.dataSource.query(sql, params);
        const counts = {
            today: Number(rows[0]?.today_count || 0),
            upcoming: Number(rows[0]?.upcoming_count || 0),
        };
        this.dateCountsCache.set(key, { counts, expiresAt: now + 20000 });
        return counts;
    }
    async getBookingDetail(bookingId, staff) {
        this.checkPermission(staff, index_1.Permission.VIEW_BOOKINGS);
        const [booking] = await this.dataSource.query(`SELECT 
        b.*,
        apt.name AS apartment_name,
        apt.address AS apartment_address,
        apt.hotline AS apartment_hotline,
        c.full_name AS customer_name,
        c.email AS customer_email,
        c.phone AS customer_phone,
        st_cr.full_name AS creator_name,
        st_rv.full_name AS reviewer_name,
        st_cn.full_name AS canceller_name
       FROM BOOKINGS b
       LEFT JOIN APARTMENT apt ON b.apartment_id = apt.id
       LEFT JOIN CUSTOMER c ON b.customer_id = c.customer_id
       LEFT JOIN STAFF st_cr ON b.created_by = st_cr.staff_id
       LEFT JOIN STAFF st_rv ON b.reviewed_by = st_rv.staff_id
       LEFT JOIN STAFF st_cn ON b.cancelled_by = st_cn.staff_id
       WHERE b.id = ?`, [bookingId]);
        if (!booking) {
            throw new common_1.NotFoundException(`Không tìm thấy đơn đặt phòng #${bookingId}`);
        }
        this.enforceBranchAccess(staff, booking.apartment_id);
        const rooms = await this.dataSource.query(`SELECT br.id, br.room_types_id, rt.name AS room_type_name, rt.base_price, br.unit_price, br.pricing_snapshot, br.room_id, r.room_number, r.status AS room_status
       FROM Booking_rooms br
       LEFT JOIN room_types rt ON br.room_types_id = rt.id
       LEFT JOIN ROOMS r ON br.room_id = r.room_id
       WHERE br.bookings_id = ?`, [bookingId]);
        booking.booking_rooms = rooms.map((r) => ({
            ...r,
            room_display: r.room_number ? `Phòng ${r.room_number}` : 'Chưa gán',
        }));
        const guests = await this.dataSource.query(`SELECT * FROM booking_guests WHERE bookings_id = ?`, [bookingId]);
        booking.guests = guests.map((g) => ({
            ...g,
            doc_number_masked: (0, index_1.maskDocumentNumber)(g.doc_number),
            doc_number: staff.role === index_1.StaffRole.ADMIN ? g.doc_number : (0, index_1.maskDocumentNumber)(g.doc_number),
        }));
        const lockPins = await this.dataSource.query(`SELECT lp.*, l.cloud_lock_id, l.lock_name
       FROM lock_pin lp
       LEFT JOIN locks l ON lp.lock_id = l.id
       WHERE lp.booking_id = ?`, [bookingId]);
        booking.lock_pin = lockPins[0] || null;
        booking.transactions = await this.dataSource.query(`SELECT tx.*, st.full_name AS creator_name
       FROM TRANSACTION tx
       LEFT JOIN STAFF st ON tx.created_by = st.staff_id
       WHERE tx.booking_id = ?
       ORDER BY tx.created_at DESC`, [bookingId]);
        booking.audit_history = await this.dataSource.query(`SELECT id, actor, action, old_value, new_value, created_at
       FROM Audit_logs
       WHERE entity_type = 'BOOKINGS' AND entity_id = ?
       ORDER BY created_at DESC`, [bookingId]);
        await this.savedPriceSummary(booking);
        return booking;
    }
    async getSignedDocumentUrl(bookingId, guestId, side, staff) {
        this.checkPermission(staff, index_1.Permission.VIEW_DOCUMENT_IMAGE);
        const [guest] = await this.dataSource.query(`SELECT bg.*, b.apartment_id 
       FROM booking_guests bg
       JOIN BOOKINGS b ON bg.bookings_id = b.id
       WHERE bg.id = ? AND bg.bookings_id = ?`, [guestId, bookingId]);
        if (!guest) {
            throw new common_1.NotFoundException(`Không tìm thấy thông tin người ở #${guestId} trong đơn #${bookingId}`);
        }
        if (guest.doc_deleted_at) {
            return {
                is_deleted: true,
                message: 'Ảnh đã xóa theo chính sách lưu trữ bảo vệ dữ liệu cá nhân',
                signed_url: null,
            };
        }
        const docPath = side === 'front' ? guest.doc_image_front : guest.doc_image_back;
        if (!docPath) {
            return {
                is_deleted: false,
                message: 'Người ở chưa tải lên mặt giấy tờ này',
                signed_url: null,
            };
        }
        const expiresAt = Date.now() + index_1.SIGNED_DOC_URL_TTL_SECONDS * 1000;
        const token = Buffer.from(JSON.stringify({ guestId, side, expiresAt })).toString('base64');
        const signedUrl = `/api/admin/bookings/${bookingId}/guests/${guestId}/doc-image?side=${side}&token=${token}`;
        await this.auditLogService.log({
            actor: staff.full_name,
            action: 'VIEW_DOCUMENT_IMAGE',
            entity_type: 'booking_guests',
            entity_id: guestId,
            old_value: null,
            new_value: {
                booking_id: bookingId,
                guest_name: guest.full_name,
                side,
                expires_in_seconds: index_1.SIGNED_DOC_URL_TTL_SECONDS,
            },
        });
        return {
            is_deleted: false,
            signed_url: signedUrl,
            expires_in_seconds: index_1.SIGNED_DOC_URL_TTL_SECONDS,
        };
    }
    async calculateQuote(dto) {
        const [roomType] = await this.dataSource.query(`SELECT * FROM room_types WHERE id = ? AND apartment_id = ?`, [dto.room_type_id, dto.apartment_id]);
        if (!roomType) {
            throw new common_1.NotFoundException('Không tìm thấy loại phòng tại chi nhánh này.');
        }
        const totalGuests = dto.adults + dto.children;
        if (totalGuests > roomType.max_occupancy) {
            throw new common_1.BadRequestException(`Số lượng khách (${totalGuests}) vượt quá sức chứa tối đa của loại phòng (${roomType.max_occupancy} khách).`);
        }
        const priceCalculation = (0, index_1.calculateBookingPrice)(Number(roomType.base_price), dto.check_in, dto.check_out, dto.booking_type || index_1.BookingType.OVERNIGHT);
        const availableRoomsCount = await this.countAvailableRooms(dto.room_type_id, dto.check_in, dto.check_out);
        return {
            room_type_id: roomType.id,
            room_type_name: roomType.name,
            base_price: Number(roomType.base_price),
            max_occupancy: roomType.max_occupancy,
            nights: priceCalculation.nights,
            raw_total: priceCalculation.rawTotal,
            final_total: priceCalculation.finalTotal,
            available_rooms: availableRoomsCount,
            has_available_room: availableRoomsCount > 0,
        };
    }
    async holdManualBooking(dto, staff) {
        this.checkPermission(staff, index_1.Permission.CREATE_MANUAL_BOOKING);
        this.enforceBranchAccess(staff, dto.apartment_id);
        const available = await this.countAvailableRooms(dto.room_type_id, dto.check_in, dto.check_out);
        if (available <= 0) {
            throw new common_1.ConflictException('Loại phòng này hiện không còn phòng trống trong khung giờ đã chọn.');
        }
        let [customer] = await this.dataSource.query(`SELECT id, email, full_name FROM CUSTOMER WHERE email = ?`, [dto.customer.email.toLowerCase().trim()]);
        if (!customer) {
            const custInsert = await this.dataSource.query(`INSERT INTO CUSTOMER (full_name, email, phone, created_at, updated_at) VALUES (?, ?, ?, NOW(), NOW())`, [dto.customer.full_name, dto.customer.email.toLowerCase().trim(), dto.customer.phone]);
            customer = { id: custInsert.insertId, email: dto.customer.email, full_name: dto.customer.full_name };
        }
        const [roomType] = await this.dataSource.query(`SELECT base_price FROM room_types WHERE id = ?`, [dto.room_type_id]);
        const price = (0, index_1.calculateBookingPrice)(Number(roomType.base_price), dto.check_in, dto.check_out, dto.booking_type);
        const bookingCode = `BK-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
        const holdExpiresAt = (0, dayjs_1.default)().add(index_1.HOLD_EXPIRATION_MINUTES, 'minute').toDate();
        const insertRes = await this.dataSource.query(`INSERT INTO BOOKINGS (
        booking_code, apartment_id, customer_id, adults, children,
        booking_type, booked_start_time, booked_end_time,
        booking_status, verification_status, source, created_by,
        total_price, discount_amount, hold_expires_at, stay_reason, note,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`, [
            bookingCode,
            dto.apartment_id,
            customer.id,
            dto.adults,
            dto.children,
            dto.booking_type,
            dto.check_in,
            dto.check_out,
            index_1.BookingStatus.PENDING_PAYMENT,
            index_1.VerificationStatus.PENDING,
            index_1.BookingSource.ADMIN,
            staff.id,
            price.finalTotal,
            0,
            holdExpiresAt,
            dto.stay_reason || 'Đặt phòng qua quầy',
            dto.note || null,
        ]);
        const bookingId = insertRes.insertId;
        await this.dataSource.query(`INSERT INTO Booking_rooms (bookings_id, room_types_id, room_id, created_at) VALUES (?, ?, NULL, NOW())`, [bookingId, dto.room_type_id]);
        const totalSlots = dto.adults + dto.children;
        for (let i = 0; i < totalSlots; i++) {
            const isPrimary = i === 0;
            await this.dataSource.query(`INSERT INTO booking_guests (
          bookings_id, guest_type, is_staying, full_name, status, created_at, updated_at
        ) VALUES (?, ?, 1, ?, 'empty', NOW(), NOW())`, [bookingId, isPrimary ? index_1.GuestType.PRIMARY : index_1.GuestType.ADDITIONAL, isPrimary ? customer.full_name : `Khách lưu trú ${i + 1}`]);
        }
        await this.auditLogService.log({
            actor: staff.full_name,
            action: 'CREATE_MANUAL_HOLD_BOOKING',
            entity_type: 'BOOKINGS',
            entity_id: bookingId,
            old_value: null,
            new_value: {
                booking_code: bookingCode,
                customer_id: customer.id,
                hold_expires_at: holdExpiresAt,
            },
        });
        this.realtimeSyncService.emitPostCommit(index_1.REALTIME_EVENTS.BOOKING_UPDATED, bookingId, {
            apartment_id: dto.apartment_id,
            customer_id: customer.id,
        });
        this.realtimeSyncService.emitPostCommit(index_1.REALTIME_EVENTS.AVAILABILITY_CHANGED, dto.apartment_id, {
            apartment_id: dto.apartment_id,
        });
        return {
            booking_id: bookingId,
            booking_code: bookingCode,
            hold_expires_at: holdExpiresAt,
            total_price: price.finalTotal,
        };
    }
    async recordCounterPayment(bookingId, dto, staff) {
        this.checkPermission(staff, index_1.Permission.RECORD_COUNTER_PAYMENT);
        const [booking] = await this.dataSource.query(`SELECT * FROM BOOKINGS WHERE id = ?`, [bookingId]);
        if (!booking)
            throw new common_1.NotFoundException(`Không tìm thấy đơn #${bookingId}`);
        this.enforceBranchAccess(staff, booking.apartment_id);
        if (booking.booking_status !== index_1.BookingStatus.PENDING_PAYMENT) {
            throw new common_1.ConflictException(`Chỉ có thể ghi nhận thanh toán cho đơn ở trạng thái 'pending_payment'.`);
        }
        await this.dataSource.query(`INSERT INTO TRANSACTION (booking_id, type, amount, payment_method, note, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, NOW())`, [bookingId, index_1.TransactionType.PAYMENT, dto.amount, dto.payment_method, dto.note || 'Thanh toán tại quầy', staff.id]);
        await this.autoRoomAssignmentService.assignRoomsOnPaymentSuccess(bookingId, staff.full_name);
        await this.dataSource.query(`UPDATE BOOKINGS SET hold_expires_at = NULL WHERE id = ?`, [bookingId]);
        this.realtimeSyncService.emitPostCommit(index_1.REALTIME_EVENTS.BOOKING_UPDATED, bookingId, {
            apartment_id: booking.apartment_id,
            customer_id: booking.customer_id,
        });
        return {
            success: true,
            booking_id: bookingId,
            status: index_1.BookingStatus.CONFIRMED,
            message: 'Ghi nhận thanh toán thành công và đã tự động gán phòng khả dụng.',
        };
    }
    async fillGuestInfo(bookingId, guestsData, staff) {
        this.checkPermission(staff, index_1.Permission.EDIT_BOOKING);
        const [booking] = await this.dataSource.query(`SELECT * FROM BOOKINGS WHERE id = ?`, [bookingId]);
        if (!booking)
            throw new common_1.NotFoundException(`Không tìm thấy đơn #${bookingId}`);
        this.enforceBranchAccess(staff, booking.apartment_id);
        const checkInDate = booking.booked_start_time;
        let allValid = true;
        for (const g of guestsData) {
            if (!g.full_name || !g.full_name.trim()) {
                throw new common_1.BadRequestException('Họ và tên người ở là bắt buộc.');
            }
            const isChild = g.date_of_birth ? (0, index_1.isChildUnder10)(g.date_of_birth, checkInDate) : false;
            if (!isChild && (!g.doc_number || !g.doc_number.trim())) {
                allValid = false;
            }
            const status = isChild
                ? index_1.GuestSlotStatus.MANUAL_CHILD
                : g.doc_number
                    ? index_1.GuestSlotStatus.CONFIRMED
                    : index_1.GuestSlotStatus.EMPTY;
            if (g.id) {
                await this.dataSource.query(`UPDATE booking_guests 
           SET full_name = ?, date_of_birth = ?, phone = ?, email = ?, doc_type = ?, doc_number = ?, status = ?, updated_at = NOW()
           WHERE id = ? AND bookings_id = ?`, [
                    g.full_name,
                    g.date_of_birth || null,
                    g.phone || null,
                    g.email || null,
                    g.doc_type || null,
                    g.doc_number || null,
                    status,
                    g.id,
                    bookingId,
                ]);
            }
        }
        if (allValid && booking.booking_status === index_1.BookingStatus.CONFIRMED) {
            await this.dataSource.query(`UPDATE BOOKINGS SET verification_status = 'passed', reviewed_by = ?, reviewed_at = NOW() WHERE id = ?`, [staff.id, bookingId]);
            const [existingPin] = await this.dataSource.query(`SELECT id FROM lock_pin WHERE booking_id = ?`, [bookingId]);
            if (!existingPin) {
                const [assignedRoom] = await this.dataSource.query(`SELECT room_id FROM Booking_rooms WHERE bookings_id = ? AND room_id IS NOT NULL LIMIT 1`, [bookingId]);
                if (assignedRoom) {
                    const [lock] = await this.dataSource.query(`SELECT id FROM locks WHERE room_id = ? AND deleted_at IS NULL LIMIT 1`, [assignedRoom.room_id]);
                    if (lock) {
                        const randomPin = Math.floor(100000 + Math.random() * 900000).toString();
                        await this.dataSource.query(`INSERT INTO lock_pin (booking_id, lock_id, pin, lock_pin_start_time, lock_pin_end_time, status, created_at)
               VALUES (?, ?, ?, ?, ?, 'active', NOW())`, [bookingId, lock.id, randomPin, booking.booked_start_time, booking.booked_end_time]);
                    }
                }
            }
        }
        await this.auditLogService.log({
            actor: staff.full_name,
            action: 'FILL_GUEST_INFO',
            entity_type: 'BOOKINGS',
            entity_id: bookingId,
            old_value: null,
            new_value: { guests_count: guestsData.length, all_valid: allValid },
        });
        if (allValid && booking.booking_status === index_1.BookingStatus.CONFIRMED) {
            try {
                await this.pinDelivery.ensureAndSend(bookingId, staff.full_name);
            }
            catch (error) {
                this.logger.warn(`PIN delivery after verification failed for booking ${bookingId}: ${error.message}`);
            }
        }
        return { success: true, all_valid: allValid, verification_status: allValid ? 'passed' : 'pending' };
    }
    async changeBookingRoom(bookingId, dto, staff) {
        this.checkPermission(staff, index_1.Permission.EDIT_BOOKING);
        const [booking] = await this.dataSource.query(`SELECT * FROM BOOKINGS WHERE id = ?`, [bookingId]);
        if (!booking)
            throw new common_1.NotFoundException(`Không tìm thấy đơn #${bookingId}`);
        this.enforceBranchAccess(staff, booking.apartment_id);
        if (!['pending_payment', 'confirmed', 'checked_in'].includes(booking.booking_status)) {
            throw new common_1.BadRequestException('Đơn không cho phép đổi phòng ở trạng thái này.');
        }
        const lineSql = dto.booking_room_id
            ? `SELECT * FROM Booking_rooms WHERE bookings_id = ? AND id = ? LIMIT 1`
            : `SELECT * FROM Booking_rooms WHERE bookings_id = ? ORDER BY id LIMIT 1`;
        const [line] = await this.dataSource.query(lineSql, dto.booking_room_id ? [bookingId, dto.booking_room_id] : [bookingId]);
        if (!line)
            throw new common_1.BadRequestException('Đơn chưa có phòng để đổi.');
        if (Number(line.room_id) === Number(dto.new_room_id))
            return { success: true, message: 'Phòng không thay đổi.' };
        await this.dataSource.transaction(async (manager) => {
            await manager.query(`SELECT id FROM BOOKINGS WHERE id = ? FOR UPDATE`, [bookingId]);
            const [room] = await manager.query(`SELECT r.* FROM rooms r WHERE r.id = ? FOR UPDATE`, [dto.new_room_id]);
            if (!room)
                throw new common_1.NotFoundException('Không tìm thấy phòng.');
            if (Number(room.apartment_id) !== Number(booking.apartment_id))
                throw new common_1.BadRequestException('Phòng không thuộc chi nhánh của đơn.');
            if (Number(room.room_type_id) !== Number(line.room_types_id))
                throw new common_1.BadRequestException('Phòng không đúng loại của đơn. Đổi loại phòng cần tạo yêu cầu đổi phòng để tính lại giá.');
            if (Number(room.is_hidden) !== 0 || room.deleted_at)
                throw new common_1.BadRequestException('Phòng đang bị ẩn hoặc đã xóa.');
            if (room.status !== 'available' || room.housekeeping !== 'clean')
                throw new common_1.ConflictException('Phòng không ở trạng thái sẵn sàng.');
            const blocks = await manager.query(`SELECT 1 FROM room_blocks WHERE room_id = ? AND from_at < ? AND (to_at IS NULL OR to_at > ?) LIMIT 1`, [dto.new_room_id, booking.booked_end_time, booking.booked_start_time]);
            if (blocks.length)
                throw new common_1.ConflictException('Phòng đang bị chặn bảo trì trong khoảng ngày này.');
            const conflicts = await manager.query(`SELECT 1 FROM Booking_rooms br JOIN BOOKINGS b ON b.id = br.bookings_id
         WHERE br.room_id = ? AND b.id <> ? AND b.booking_status NOT IN ('cancelled', 'expired', 'rejected')
           AND b.booked_start_time < ? AND b.booked_end_time > ? LIMIT 1`, [dto.new_room_id, bookingId, booking.booked_end_time, booking.booked_start_time]);
            if (conflicts.length)
                throw new common_1.ConflictException('Phòng đã có khách khác trong khoảng ngày của đơn.');
            await manager.query(`UPDATE Booking_rooms SET room_id = ? WHERE id = ?`, [dto.new_room_id, line.id]);
        });
        await this.auditLogService.log({
            actor: staff.full_name,
            action: 'CHANGE_BOOKING_ROOM',
            entity_type: 'BOOKINGS',
            entity_id: bookingId,
            old_value: { room_id: line.room_id },
            new_value: { room_id: dto.new_room_id, reason: dto.reason || null },
        });
        this.realtimeSyncService.emitPostCommit(index_1.REALTIME_EVENTS.BOOKING_UPDATED, bookingId, {
            apartment_id: booking.apartment_id,
            customer_id: booking.customer_id,
        });
        return { success: true, message: 'Đổi phòng thành công.' };
    }
    async editBookingDetails(bookingId, dto, staff) {
        if ((dto.added_services?.length || 0) > 0 || Number(dto.extra_room_amount || 0) > 0 || Number(dto.extra_services_amount || 0) > 0 || Number(dto.final_charged_amount || 0) > 0) {
            throw new common_1.BadRequestException('Biểu mẫu hiện chỉ hỗ trợ đổi phòng; chưa hỗ trợ thêm dịch vụ hoặc phụ thu.');
        }
        const [booking] = await this.dataSource.query(`SELECT * FROM BOOKINGS WHERE id = ?`, [bookingId]);
        if (!booking)
            throw new common_1.NotFoundException(`Không tìm thấy đơn #${bookingId}`);
        this.enforceBranchAccess(staff, booking.apartment_id);
        const [line] = await this.dataSource.query(`SELECT room_types_id FROM Booking_rooms WHERE bookings_id = ? ORDER BY id LIMIT 1`, [bookingId]);
        if (dto.new_room_type_id && Number(dto.new_room_type_id) !== Number(line?.room_types_id)) {
            throw new common_1.BadRequestException('Đổi loại phòng cần tạo yêu cầu đổi phòng để tính lại giá.');
        }
        const datesChanged = (dto.new_check_in && String(dto.new_check_in).slice(0, 10) !== String(booking.booked_start_time).slice(0, 10))
            || (dto.new_check_out && String(dto.new_check_out).slice(0, 10) !== String(booking.booked_end_time).slice(0, 10));
        if (dto.new_room_id)
            await this.changeBookingRoom(bookingId, { new_room_id: Number(dto.new_room_id), reason: dto.reason }, staff);
        if (datesChanged) {
            if (dto.new_room_id)
                throw new common_1.BadRequestException('Vui lòng đổi phòng và ngày ở thành hai bước riêng.');
            return this.editBooking(bookingId, { check_in: dto.new_check_in, check_out: dto.new_check_out, note: dto.reason }, staff);
        }
        return { success: true, message: 'Đã cập nhật đơn đặt phòng.' };
    }
    async editBooking(bookingId, dto, staff) {
        this.checkPermission(staff, index_1.Permission.EDIT_BOOKING);
        const [booking] = await this.dataSource.query(`SELECT * FROM BOOKINGS WHERE id = ?`, [bookingId]);
        if (!booking)
            throw new common_1.NotFoundException(`Không tìm thấy đơn #${bookingId}`);
        this.enforceBranchAccess(staff, booking.apartment_id);
        const [snapshotLine] = await this.dataSource.query('SELECT id FROM Booking_rooms WHERE bookings_id=? AND pricing_snapshot IS NOT NULL LIMIT 1', [bookingId]);
        if (snapshotLine) {
            if (dto.check_in || dto.check_out || dto.room_type_id || dto.adults !== undefined || dto.children !== undefined)
                throw new common_1.BadRequestException('Đơn đã chốt cấu hình phòng và phụ thu. Cần tạo yêu cầu đổi phòng/ngày ở để kiểm tra lại giá; không sửa trực tiếp bằng biểu mẫu cũ.');
            await this.dataSource.query('UPDATE BOOKINGS SET lock_email=COALESCE(?,lock_email),note=COALESCE(?,note),updated_at=NOW() WHERE id=?', [dto.lock_email ?? null, dto.note ?? null, bookingId]);
            await this.auditLogService.log({ actor: staff.full_name, action: 'EDIT_BOOKING_CONTACT', entity_type: 'BOOKINGS', entity_id: bookingId, new_value: dto });
            return { success: true, message: 'Đã cập nhật liên hệ/ghi chú; giữ nguyên giá đã chốt.' };
        }
        if (booking.booking_status === index_1.BookingStatus.PENDING_PAYMENT) {
            const newCheckIn = dto.check_in || booking.booked_start_time;
            const newCheckOut = dto.check_out || booking.booked_end_time;
            const newAdults = dto.adults ?? booking.adults;
            const newChildren = dto.children ?? booking.children;
            let roomTypeId = dto.room_type_id;
            if (!roomTypeId) {
                const [br] = await this.dataSource.query(`SELECT room_types_id FROM Booking_rooms WHERE bookings_id = ? LIMIT 1`, [bookingId]);
                roomTypeId = br?.room_types_id;
            }
            const [rt] = await this.dataSource.query(`SELECT * FROM room_types WHERE id = ?`, [roomTypeId]);
            if (newAdults + newChildren > rt.max_occupancy) {
                throw new common_1.BadRequestException(`Tổng số khách vượt quá sức chứa ${rt.max_occupancy} của loại phòng.`);
            }
            const avail = await this.countAvailableRooms(roomTypeId, newCheckIn, newCheckOut, bookingId);
            if (avail <= 0) {
                throw new common_1.ConflictException('Không còn phòng trống trong khung thời gian mới.');
            }
            const price = (0, index_1.calculateBookingPrice)(Number(rt.base_price), newCheckIn, newCheckOut, booking.booking_type);
            await this.dataSource.query(`UPDATE BOOKINGS 
         SET booked_start_time = ?, booked_end_time = ?, adults = ?, children = ?,
             total_price = ?, lock_email = COALESCE(?, lock_email), note = COALESCE(?, note), updated_at = NOW()
         WHERE id = ?`, [newCheckIn, newCheckOut, newAdults, newChildren, price.finalTotal, dto.lock_email, dto.note, bookingId]);
            if (dto.room_type_id) {
                await this.dataSource.query(`UPDATE Booking_rooms SET room_types_id = ? WHERE bookings_id = ?`, [dto.room_type_id, bookingId]);
            }
        }
        else if (booking.booking_status === index_1.BookingStatus.CONFIRMED || booking.booking_status === index_1.BookingStatus.CHECKED_IN) {
            if (dto.check_in || dto.check_out || dto.room_type_id) {
                throw new common_1.BadRequestException('Đơn đã xác nhận / đang ở KHÔNG được phép thay đổi ngày hoặc loại phòng.');
            }
            await this.dataSource.query(`UPDATE BOOKINGS SET lock_email = COALESCE(?, lock_email), note = COALESCE(?, note), updated_at = NOW() WHERE id = ?`, [dto.lock_email, dto.note, bookingId]);
        }
        else {
            throw new common_1.BadRequestException(`Không thể sửa đơn ở trạng thái '${booking.booking_status}'.`);
        }
        await this.auditLogService.log({
            actor: staff.full_name,
            action: 'EDIT_BOOKING',
            entity_type: 'BOOKINGS',
            entity_id: bookingId,
            old_value: { note: booking.note, lock_email: booking.lock_email },
            new_value: dto,
        });
        this.realtimeSyncService.emitPostCommit(index_1.REALTIME_EVENTS.BOOKING_UPDATED, bookingId, {
            apartment_id: booking.apartment_id,
            customer_id: booking.customer_id,
        });
        return { success: true, message: 'Cập nhật đơn thành công.' };
    }
    async cancelBooking(bookingId, cancelReason, staff) {
        const [booking] = await this.dataSource.query(`SELECT * FROM BOOKINGS WHERE id = ?`, [bookingId]);
        if (!booking)
            throw new common_1.NotFoundException(`Không tìm thấy đơn #${bookingId}`);
        this.enforceBranchAccess(staff, booking.apartment_id);
        if (booking.booking_status === index_1.BookingStatus.PENDING_PAYMENT) {
            this.checkPermission(staff, index_1.Permission.CANCEL_PENDING_BOOKING);
            await this.stateMachineService.transitionStatus(bookingId, index_1.BookingStatus.CANCELLED, staff.full_name, {
                actorId: staff.id,
                actionReason: cancelReason || 'Hủy đơn giữ chỗ chưa thanh toán',
            });
            await this.dataSource.query(`UPDATE BOOKINGS SET cancel_reason = ?, cancelled_at = NOW(), cancelled_by = ?, hold_expires_at = NULL WHERE id = ?`, [cancelReason || 'Lễ tân / Khách hủy đơn chưa thanh toán', staff.id, bookingId]);
        }
        else if (booking.booking_status === index_1.BookingStatus.CONFIRMED) {
            this.checkPermission(staff, index_1.Permission.CANCEL_CONFIRMED_BOOKING);
            if (!cancelReason || !cancelReason.trim()) {
                throw new common_1.BadRequestException('Bắt buộc phải nhập lý do hủy đơn đã xác nhận.');
            }
            await this.stateMachineService.transitionStatus(bookingId, index_1.BookingStatus.CANCELLED, staff.full_name, {
                actorId: staff.id,
                actionReason: cancelReason,
            });
            await this.dataSource.query(`UPDATE Booking_rooms SET room_id = NULL WHERE bookings_id = ?`, [bookingId]);
            await this.dataSource.query(`UPDATE lock_pin SET status = 'revoked' WHERE booking_id = ?`, [bookingId]);
            await this.dataSource.query(`UPDATE BOOKINGS SET cancel_reason = ?, cancelled_at = NOW(), cancelled_by = ? WHERE id = ?`, [cancelReason, staff.id, bookingId]);
        }
        else {
            throw new common_1.BadRequestException(`Không thể hủy đơn ở trạng thái '${booking.booking_status}'.`);
        }
        return { success: true, message: 'Hủy đơn đặt phòng thành công.' };
    }
    async extendHold(bookingId, staff) {
        this.checkPermission(staff, index_1.Permission.EXTEND_HOLD);
        const [booking] = await this.dataSource.query(`SELECT * FROM BOOKINGS WHERE id = ?`, [bookingId]);
        if (!booking)
            throw new common_1.NotFoundException(`Không tìm thấy đơn #${bookingId}`);
        this.enforceBranchAccess(staff, booking.apartment_id);
        if (booking.booking_status !== index_1.BookingStatus.PENDING_PAYMENT) {
            throw new common_1.ConflictException(`Chỉ có thể gia hạn cho đơn ở trạng thái 'pending_payment'.`);
        }
        const baseTime = booking.hold_expires_at && (0, dayjs_1.default)(booking.hold_expires_at).isAfter((0, dayjs_1.default)())
            ? (0, dayjs_1.default)(booking.hold_expires_at)
            : (0, dayjs_1.default)();
        const newHoldExpiresAt = baseTime.add(index_1.EXTENDED_HOLD_MINUTES, 'minute').toDate();
        await this.dataSource.query(`UPDATE BOOKINGS SET hold_expires_at = ?, updated_at = NOW() WHERE id = ?`, [newHoldExpiresAt, bookingId]);
        await this.auditLogService.log({
            actor: staff.full_name,
            action: 'EXTEND_HOLD',
            entity_type: 'BOOKINGS',
            entity_id: bookingId,
            old_value: { hold_expires_at: booking.hold_expires_at },
            new_value: { hold_expires_at: newHoldExpiresAt, extended_minutes: index_1.EXTENDED_HOLD_MINUTES },
        });
        this.realtimeSyncService.emitPostCommit(index_1.REALTIME_EVENTS.BOOKING_UPDATED, bookingId, {
            apartment_id: booking.apartment_id,
            customer_id: booking.customer_id,
        });
        return {
            success: true,
            booking_id: bookingId,
            hold_expires_at: newHoldExpiresAt,
            message: `Đã gia hạn giữ chỗ thêm ${index_1.EXTENDED_HOLD_MINUTES} phút.`,
        };
    }
    async checkIn(bookingId, staff) {
        this.checkPermission(staff, index_1.Permission.CHECKIN_CHECKOUT);
        const [booking] = await this.dataSource.query(`SELECT * FROM BOOKINGS WHERE id = ?`, [bookingId]);
        if (!booking)
            throw new common_1.NotFoundException(`Không tìm thấy đơn #${bookingId}`);
        this.enforceBranchAccess(staff, booking.apartment_id);
        await this.stateMachineService.transitionStatus(bookingId, index_1.BookingStatus.CHECKED_IN, staff.full_name, {
            actorId: staff.id,
            actionReason: 'Check-in tại quầy',
        });
        const checkInTime = new Date();
        await this.dataSource.query(`UPDATE BOOKINGS SET check_in_actual = ?, updated_at = NOW() WHERE id = ?`, [checkInTime, bookingId]);
        return { success: true, booking_id: bookingId, check_in_actual: checkInTime };
    }
    async checkOut(bookingId, staff) {
        this.checkPermission(staff, index_1.Permission.CHECKIN_CHECKOUT);
        const [booking] = await this.dataSource.query(`SELECT * FROM BOOKINGS WHERE id = ?`, [bookingId]);
        if (!booking)
            throw new common_1.NotFoundException(`Không tìm thấy đơn #${bookingId}`);
        this.enforceBranchAccess(staff, booking.apartment_id);
        await this.stateMachineService.transitionStatus(bookingId, index_1.BookingStatus.CHECKED_OUT, staff.full_name, {
            actorId: staff.id,
            actionReason: 'Check-out trả phòng',
        });
        const checkOutTime = new Date();
        await this.dataSource.query(`UPDATE BOOKINGS SET check_out_actual = ?, updated_at = NOW() WHERE id = ?`, [checkOutTime, bookingId]);
        await this.dataSource.query(`UPDATE lock_pin SET status = 'revoked' WHERE booking_id = ?`, [bookingId]);
        await this.dataSource.query(`UPDATE booking_guests SET doc_deleted_at = NOW() WHERE bookings_id = ?`, [bookingId]);
        return { success: true, booking_id: bookingId, check_out_actual: checkOutTime };
    }
    async expireOverdueHolds() {
        const overdueBookings = await this.dataSource.query(`SELECT id, apartment_id, customer_id FROM BOOKINGS
       WHERE booking_status IN ('draft', 'pending_payment')
         AND hold_expires_at IS NOT NULL
         AND hold_expires_at <= NOW()`);
        let expiredCount = 0;
        for (const b of overdueBookings) {
            try {
                await this.stateMachineService.transitionStatus(b.id, index_1.BookingStatus.EXPIRED, 'cron_job_auto_expire', {
                    actionReason: 'Hết hạn giữ chỗ 30 phút mà chưa thanh toán',
                });
                expiredCount++;
            }
            catch (err) {
                this.logger.error(`Lỗi khi expire đơn #${b.id}: ${err.message}`);
            }
        }
        if (expiredCount > 0) {
            this.logger.log(`Cron job quét hoàn tất: Đã chuyển ${expiredCount} đơn giữ chỗ quá hạn sang 'expired'.`);
        }
        return { expired_count: expiredCount };
    }
    async getRealtimeAlerts(staff) {
        const scopedApartmentId = this.enforceBranchAccess(staff);
        const aptFilter = scopedApartmentId ? `AND apartment_id = ${scopedApartmentId}` : '';
        const newPending = await this.dataSource.query(`SELECT id, booking_code, apartment_id, total_price, created_at
       FROM BOOKINGS
       WHERE booking_status = 'pending_payment'
         AND created_at >= DATE_SUB(NOW(), INTERVAL 10 MINUTE)
         ${aptFilter}
       ORDER BY created_at DESC LIMIT 5`);
        const nearExpiry = await this.dataSource.query(`SELECT id, booking_code, apartment_id, hold_expires_at,
              TIMESTAMPDIFF(SECOND, NOW(), hold_expires_at) AS remaining_seconds
       FROM BOOKINGS
       WHERE booking_status = 'pending_payment'
         AND hold_expires_at > NOW()
         AND hold_expires_at <= DATE_SUB(NOW(), INTERVAL -5 MINUTE)
         ${aptFilter}
       ORDER BY hold_expires_at ASC LIMIT 5`);
        return {
            new_pending_bookings: newPending,
            near_expiry_holds: nearExpiry,
            timestamp: new Date().toISOString(),
        };
    }
    async getVerificationQueue() {
        const guests = await this.dataSource.query(`SELECT bg.*, b.booking_code, b.apartment_id, apt.name AS apartment_name
       FROM booking_guests bg
       JOIN BOOKINGS b ON bg.bookings_id = b.id
       LEFT JOIN APARTMENT apt ON b.apartment_id = apt.id
       WHERE bg.status IN ('ocr_done', 'ocr_low_confidence', 'uploading')
          OR b.verification_status = 'manual_review'
       ORDER BY bg.created_at ASC`);
        return guests.map((g) => ({
            ...g,
            doc_number_masked: (0, index_1.maskDocumentNumber)(g.doc_number),
        }));
    }
    async reviewGuestDocument(bookingId, guestId, decision, reviewedBy, notes, correctedData) {
        const newStatus = decision === 'passed' ? index_1.GuestSlotStatus.CONFIRMED : index_1.GuestSlotStatus.EMPTY;
        await this.dataSource.query(`UPDATE booking_guests 
       SET status = ?, 
           full_name = COALESCE(?, full_name),
           date_of_birth = COALESCE(?, date_of_birth),
           doc_number = COALESCE(?, doc_number),
           updated_at = NOW()
       WHERE id = ? AND bookings_id = ?`, [
            newStatus,
            correctedData?.name || null,
            correctedData?.date_of_birth || null,
            correctedData?.doc_number || null,
            guestId,
            bookingId,
        ]);
        const verificationStatus = decision === 'passed' ? 'passed' : 'rejected';
        await this.dataSource.query(`UPDATE BOOKINGS SET verification_status = ?, reviewed_at = NOW() WHERE id = ?`, [verificationStatus, bookingId]);
        await this.auditLogService.log({
            actor: reviewedBy,
            action: `REVIEW_GUEST_DOC_${decision.toUpperCase()}`,
            entity_type: 'booking_guests',
            entity_id: guestId,
            old_value: null,
            new_value: { booking_id: bookingId, decision, notes, correctedData },
        });
        return { success: true, decision, guest_id: guestId, booking_id: bookingId };
    }
    async getUnmaskedGuestDoc(guestId, actor) {
        const [guest] = await this.dataSource.query(`SELECT bg.id, bg.bookings_id, bg.full_name, bg.doc_type, bg.doc_number, bg.status, b.apartment_id
       FROM booking_guests bg
       JOIN BOOKINGS b ON bg.bookings_id = b.id
       WHERE bg.id = ?`, [guestId]);
        if (!guest) {
            throw new common_1.NotFoundException(`Không tìm thấy hồ sơ người ở #${guestId}`);
        }
        await this.auditLogService.log({
            actor,
            action: 'VIEW_FULL_DOCUMENT_NUMBER',
            entity_type: 'booking_guests',
            entity_id: guestId,
            old_value: null,
            new_value: { booking_id: guest.bookings_id, guest_name: guest.full_name },
        });
        return {
            guest_id: guest.id,
            full_name: guest.full_name,
            doc_type: guest.doc_type,
            doc_number: guest.doc_number,
        };
    }
    async countAvailableRooms(roomTypeId, checkIn, checkOut, excludeBookingId) {
        const excludeFilter = excludeBookingId ? `AND b.id != ${excludeBookingId}` : '';
        const [totalRes] = await this.dataSource.query(`SELECT COUNT(DISTINCT r.room_id) AS total
       FROM ROOMS r
       JOIN locks l ON l.room_id = r.room_id
       WHERE r.room_type_id = ? AND r.status = 'available' AND r.is_hidden = 0 AND l.deleted_at IS NULL`, [roomTypeId]);
        const totalRooms = Number(totalRes?.total || 0);
        const [occupiedRes] = await this.dataSource.query(`SELECT COUNT(DISTINCT br.id) AS occupied
       FROM Booking_rooms br
       JOIN BOOKINGS b ON br.bookings_id = b.id
       WHERE br.room_types_id = ?
         AND (
           b.booking_status IN ('confirmed', 'checked_in')
           OR (b.booking_status = 'pending_payment' AND (b.hold_expires_at IS NULL OR b.hold_expires_at > NOW()))
         )
         AND (b.booked_start_time < ? AND b.booked_end_time > ?)
         ${excludeFilter}`, [roomTypeId, checkOut, checkIn]);
        const occupied = Number(occupiedRes?.occupied || 0);
        return Math.max(0, totalRooms - occupied);
    }
    async savedPriceSummary(booking) {
        const [payments, transactions, refunds] = await Promise.all([this.dataSource.getRepository(booking_entity_1.Payment).findBy({ booking_id: booking.id }), this.dataSource.getRepository(booking_entity_1.Transaction).findBy({ booking_id: booking.id }), this.dataSource.getRepository(booking_entity_1.Refund).findBy({ booking_id: booking.id })]);
        booking.total_amount = Number(booking.total_price || 0);
        booking.paid_amount = (0, customer_finance_1.customerNetPaid)(payments, transactions, refunds);
        booking.remaining_amount = Math.max(0, booking.total_amount - booking.paid_amount);
        booking.rooms = (booking.booking_rooms || []).map(r => { let snapshot = r.pricing_snapshot; if (typeof snapshot === 'string') {
            try {
                snapshot = JSON.parse(snapshot);
            }
            catch {
                snapshot = null;
            }
        } return { ...r, pricing_snapshot: snapshot }; });
    }
};
exports.AdminBookingService = AdminBookingService;
exports.AdminBookingService = AdminBookingService = AdminBookingService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeorm_1.DataSource,
        audit_log_service_1.AuditLogService,
        auto_room_assignment_service_1.AutoRoomAssignmentService,
        realtime_sync_service_1.RealtimeSyncService,
        booking_state_machine_service_1.BookingStateMachineService,
        pin_delivery_service_1.PinDeliveryService])
], AdminBookingService);
//# sourceMappingURL=admin-booking.service.js.map