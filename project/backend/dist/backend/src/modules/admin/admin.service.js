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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const dayjs_1 = __importDefault(require("dayjs"));
const booking_entity_1 = require("../../entities/booking.entity");
const room_entity_1 = require("../../entities/room.entity");
const user_entity_1 = require("../../entities/user.entity");
function numberValue(value) {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
}
let AdminService = class AdminService {
    constructor(bookingRepository, paymentRepository, refundRepository, roomRepository, apartmentRepository, userRepository, lockRepository, lockPinRepository) {
        this.bookingRepository = bookingRepository;
        this.paymentRepository = paymentRepository;
        this.refundRepository = refundRepository;
        this.roomRepository = roomRepository;
        this.apartmentRepository = apartmentRepository;
        this.userRepository = userRepository;
        this.lockRepository = lockRepository;
        this.lockPinRepository = lockPinRepository;
    }
    getPeriodStart(period, now) {
        if (period === 'week') {
            return now.startOf('day').subtract(6, 'day');
        }
        if (period === 'month')
            return now.startOf('month');
        if (period === 'quarter') {
            return now.startOf('year').add(Math.floor(now.month() / 3) * 3, 'month');
        }
        if (period === 'year')
            return now.startOf('year');
        return null;
    }
    getBucketKey(value, period) {
        const date = (0, dayjs_1.default)(value);
        return period === 'week' || period === 'month'
            ? date.format('YYYY-MM-DD')
            : date.format('YYYY-MM');
    }
    getBucketLabel(value, period) {
        return period === 'week' || period === 'month'
            ? value.format('DD/MM')
            : value.format('MM/YYYY');
    }
    async getDashboardStats(period = 'week', apartmentId) {
        const manager = this.bookingRepository.manager;
        const now = (0, dayjs_1.default)();
        const endAt = now.endOf('day');
        const startAt = this.getPeriodStart(period, now);
        const branchFilter = apartmentId ? ' AND b.apartment_id = ?' : '';
        const bookingBranchFilter = apartmentId ? ' AND b.apartment_id = ?' : '';
        const txParams = [endAt.toDate()];
        if (startAt)
            txParams.push(startAt.toDate());
        if (apartmentId)
            txParams.push(apartmentId);
        const transactions = await manager.query(`SELECT t.amount, t.type, t.created_at, b.apartment_id
         FROM transaction t
         JOIN bookings b ON b.id = t.booking_id
        WHERE t.created_at <= ?${startAt ? ' AND t.created_at >= ?' : ''}${branchFilter}
        ORDER BY t.created_at ASC`, txParams);
        const bookingParams = [endAt.toDate()];
        if (startAt)
            bookingParams.push(startAt.toDate());
        if (apartmentId)
            bookingParams.push(apartmentId);
        const bookings = await manager.query(`SELECT b.id, b.apartment_id, b.booking_status, b.created_at
         FROM bookings b
        WHERE b.created_at <= ?${startAt ? ' AND b.created_at >= ?' : ''}${bookingBranchFilter}
        ORDER BY b.created_at ASC`, bookingParams);
        const todayStart = now.startOf('day').toDate();
        const todayEnd = now.endOf('day').toDate();
        const roomRows = await manager.query(`SELECT r.apartment_id,
              COUNT(*) AS total_rooms,
              SUM(CASE
                WHEN r.status = 'available'
                 AND r.housekeeping = 'clean'
                 AND NOT EXISTS (
                   SELECT 1
                     FROM booking_rooms br
                     JOIN bookings b ON b.id = br.bookings_id
                    WHERE br.room_id = r.id
                      AND b.booking_status IN ('confirmed', 'checked_in', 'pending_payment', 'draft')
                      AND b.booked_start_time < ?
                      AND b.booked_end_time > ?
                      AND (b.booking_status NOT IN ('pending_payment', 'draft') OR b.hold_expires_at > ? OR b.hold_expires_at IS NULL)
                 )
                 AND NOT EXISTS (
                   SELECT 1
                     FROM room_blocks rb
                    WHERE rb.room_id = r.id
                      AND rb.from_at < ?
                      AND (rb.to_at IS NULL OR rb.to_at > ?)
                 )
                THEN 1 ELSE 0 END) AS vacant_rooms
         FROM rooms r
        WHERE r.is_hidden = 0 AND r.deleted_at IS NULL
        GROUP BY r.apartment_id`, [todayEnd, todayStart, new Date(), todayEnd, todayStart]);
        const refundParams = [];
        const refundBranchFilter = apartmentId ? ' AND b.apartment_id = ?' : '';
        if (apartmentId)
            refundParams.push(apartmentId);
        const refundRows = await manager.query(`SELECT b.apartment_id, COUNT(*) AS pending_count
         FROM refunds r
         JOIN bookings b ON b.id = r.booking_id
        WHERE r.status IN ('requested', 'approved')${refundBranchFilter}
        GROUP BY b.apartment_id`, refundParams);
        const checkoutParams = [now.format('YYYY-MM-DD')];
        const checkoutBranchFilter = apartmentId ? ' AND b.apartment_id = ?' : '';
        if (apartmentId)
            checkoutParams.push(apartmentId);
        const checkoutRows = await manager.query(`SELECT b.id AS booking_id,
              b.booking_code,
              b.booked_end_time AS checkout_time,
              b.booking_status,
              b.apartment_id,
              a.name AS branch_name,
              COALESCE(
                c.full_name,
                JSON_UNQUOTE(JSON_EXTRACT(b.checkout_data, '$.booker.full_name')),
                'Khách lưu trú'
              ) AS guest_name,
              (
                SELECT GROUP_CONCAT(DISTINCT r.room_number ORDER BY r.room_number SEPARATOR ', ')
                  FROM booking_rooms br
                  JOIN rooms r ON r.id = br.room_id
                 WHERE br.bookings_id = b.id
              ) AS room_numbers
         FROM bookings b
         LEFT JOIN apartments a ON a.id = b.apartment_id
         LEFT JOIN customer c ON c.customer_id = b.customer_id
        WHERE DATE(b.booked_end_time) = ?
          AND b.booking_status IN ('confirmed', 'checked_in')${checkoutBranchFilter}
        ORDER BY b.booked_end_time ASC
        LIMIT 20`, checkoutParams);
        const apartments = await this.apartmentRepository.find({ order: { id: 'ASC' } });
        const branches = apartments.map((item) => ({ id: item.id, name: item.name }));
        const txRows = transactions || [];
        const bookingRows = bookings || [];
        const selectedTransactions = apartmentId
            ? txRows.filter((row) => Number(row.apartment_id) === Number(apartmentId))
            : txRows;
        const selectedBookings = apartmentId
            ? bookingRows.filter((row) => Number(row.apartment_id) === Number(apartmentId))
            : bookingRows;
        const revenue = selectedTransactions.reduce((sum, row) => {
            const amount = numberValue(row.amount);
            return sum + (String(row.type).toLowerCase() === 'refund' ? -amount : amount);
        }, 0);
        const roomByBranch = new Map();
        for (const row of roomRows || []) {
            roomByBranch.set(Number(row.apartment_id), {
                total: numberValue(row.total_rooms),
                vacant: numberValue(row.vacant_rooms),
            });
        }
        const selectedRoomStats = apartmentId
            ? roomByBranch.get(Number(apartmentId)) || { total: 0, vacant: 0 }
            : [...roomByBranch.values()].reduce((acc, item) => ({ total: acc.total + item.total, vacant: acc.vacant + item.vacant }), { total: 0, vacant: 0 });
        const refundByBranch = new Map();
        for (const row of refundRows || []) {
            refundByBranch.set(Number(row.apartment_id), numberValue(row.pending_count));
        }
        const pendingRefundCount = apartmentId
            ? refundByBranch.get(Number(apartmentId)) || 0
            : [...refundByBranch.values()].reduce((sum, value) => sum + value, 0);
        const occupancyRate = selectedRoomStats.total > 0
            ? Math.round(((selectedRoomStats.total - selectedRoomStats.vacant) / selectedRoomStats.total) * 100)
            : 0;
        const txBranchTotals = new Map();
        for (const row of txRows) {
            const branchId = Number(row.apartment_id);
            const amount = numberValue(row.amount);
            txBranchTotals.set(branchId, (txBranchTotals.get(branchId) || 0) + (String(row.type).toLowerCase() === 'refund' ? -amount : amount));
        }
        const bookingByBranch = new Map();
        for (const row of bookingRows) {
            const branchId = Number(row.apartment_id);
            bookingByBranch.set(branchId, (bookingByBranch.get(branchId) || 0) + 1);
        }
        const branchComparison = apartments.map((apartment) => {
            const branchRooms = roomByBranch.get(apartment.id) || { total: 0, vacant: 0 };
            return {
                apartment_id: apartment.id,
                name: apartment.name,
                revenue: txBranchTotals.get(apartment.id) || 0,
                booking_count: bookingByBranch.get(apartment.id) || 0,
                total_rooms: branchRooms.total,
                vacant_rooms: branchRooms.vacant,
                occupancy_rate: branchRooms.total > 0
                    ? Math.round(((branchRooms.total - branchRooms.vacant) / branchRooms.total) * 100)
                    : 0,
            };
        });
        const bucketSeed = txRows.length
            ? (0, dayjs_1.default)(txRows[0].created_at)
            : (startAt || now).startOf(period === 'week' || period === 'month' ? 'day' : 'month');
        let chartStart = period === 'week' || period === 'month'
            ? (startAt || bucketSeed.startOf('day'))
            : (startAt || bucketSeed.startOf('month'));
        if (period === 'all') {
            const earliestAllowed = now.subtract(11, 'month').startOf('month');
            if (chartStart.isBefore(earliestAllowed))
                chartStart = earliestAllowed;
        }
        const bucketTotals = new Map();
        for (const row of txRows) {
            const created = (0, dayjs_1.default)(row.created_at);
            if (created.isBefore(chartStart, period === 'week' || period === 'month' ? 'day' : 'month'))
                continue;
            const key = this.getBucketKey(created, period);
            const bucket = bucketTotals.get(key) || { total: 0, byBranch: new Map() };
            const amount = numberValue(row.amount) * (String(row.type).toLowerCase() === 'refund' ? -1 : 1);
            bucket.total += amount;
            const branchId = Number(row.apartment_id);
            bucket.byBranch.set(branchId, (bucket.byBranch.get(branchId) || 0) + amount);
            bucketTotals.set(key, bucket);
        }
        const series = [];
        const unit = period === 'week' || period === 'month' ? 'day' : 'month';
        for (let cursor = chartStart; !cursor.isAfter(now, unit); cursor = cursor.add(1, unit)) {
            const key = this.getBucketKey(cursor, period);
            const bucket = bucketTotals.get(key);
            const byBranch = {};
            for (const branch of branches) {
                byBranch[String(branch.id)] = bucket?.byBranch.get(branch.id) || 0;
            }
            series.push({
                key,
                label: this.getBucketLabel(cursor, period),
                total: bucket?.total || 0,
                by_branch: byBranch,
            });
        }
        return {
            period,
            apartment_id: apartmentId || null,
            revenue,
            booking_count: selectedBookings.length,
            vacant_rooms_count: selectedRoomStats.vacant,
            total_rooms_count: selectedRoomStats.total,
            occupancy_rate: occupancyRate,
            pending_refunds_count: pendingRefundCount,
            upcoming_checkouts_count: checkoutRows.length,
            revenue_series: series,
            branches,
            branch_comparison: branchComparison,
            checkouts_today: checkoutRows.map((row) => ({
                booking_id: Number(row.booking_id),
                bookingCode: row.booking_code,
                roomNumber: row.room_numbers || 'Chưa gán phòng',
                branchName: row.branch_name,
                guestName: row.guest_name,
                checkoutTime: (0, dayjs_1.default)(row.checkout_time).format('HH:mm'),
                bookingStatus: row.booking_status,
            })),
            generated_at: new Date().toISOString(),
        };
    }
    async getCustomers() {
        return this.userRepository.find({
            where: { role_id: 3 },
            order: { created_at: 'DESC' },
        });
    }
    async toggleCustomerStatus(id, status) {
        await this.userRepository.update(id, { status });
        return { message: `Đã đổi trạng thái tài khoản thành ${status}`, id, status };
    }
    async getAccessCodes() {
        const lockPins = await this.lockPinRepository.find({
            relations: ['booking', 'lock', 'booking.room', 'booking.room.apartment'],
            order: { created_at: 'DESC' },
        });
        return lockPins.map((lp) => ({
            id: lp.id,
            booking_code: lp.booking?.booking_code,
            apartment_name: lp.booking?.room?.apartment?.name,
            room_number: lp.booking?.room?.room_number,
            passcode: lp.pin,
            lock_status: lp.lock?.lock_status || 'online',
            valid_from: lp.lock_pin_start_time,
            valid_to: lp.lock_pin_end_time,
            status: lp.status,
        }));
    }
};
exports.AdminService = AdminService;
exports.AdminService = AdminService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(booking_entity_1.Booking)),
    __param(1, (0, typeorm_1.InjectRepository)(booking_entity_1.Payment)),
    __param(2, (0, typeorm_1.InjectRepository)(booking_entity_1.Refund)),
    __param(3, (0, typeorm_1.InjectRepository)(room_entity_1.Room)),
    __param(4, (0, typeorm_1.InjectRepository)(room_entity_1.Apartment)),
    __param(5, (0, typeorm_1.InjectRepository)(user_entity_1.User)),
    __param(6, (0, typeorm_1.InjectRepository)(booking_entity_1.Lock)),
    __param(7, (0, typeorm_1.InjectRepository)(booking_entity_1.LockPin)),
    __metadata("design:paramtypes", [typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository])
], AdminService);
//# sourceMappingURL=admin.service.js.map