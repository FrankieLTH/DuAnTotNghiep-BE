import { counterCheckout } from '@shared/front-desk';
import {pendingCase,hasPendingCase} from './maintenance-cases';
import { markCheckoutRoomsDirty } from '../rooms/checkout-housekeeping';
import { Payment as PaymentEntity, Transaction as TransactionEntity, Refund as RefundEntity } from '../../entities/booking.entity';
import { customerNetPaid } from '../customer/customer-finance';
import { RoomInventoryService } from '../rooms/room-inventory.service';
import { branchOpenForStay } from '../rooms/branch-availability';
// ============================================================================
// ADMIN BOOKING SERVICE (Hoàn chỉnh chức năng Quản lý Booking)
// ============================================================================

import {
  Injectable,
  Logger,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import dayjs from 'dayjs';
import {
  BookingStatus,
  BookingType,
  VerificationStatus,
  BookingSource,
  GuestType,
  DocType,
  GuestSlotStatus,
  TransactionType,
  StaffRole,
  Permission,
  ROLE_PERMISSIONS,
  maskDocumentNumber,
  calculateBookingPrice,
  isChildUnder10,
  HOLD_EXPIRATION_MINUTES,
  EXTENDED_HOLD_MINUTES,
  SIGNED_DOC_URL_TTL_SECONDS,
  REALTIME_EVENTS,
  getVietnamDateString,
  calculateAgeAtCheckIn,
  validateChildrenPerAdult,
  validateGuestDocumentsUnique,
} from '@shared/index';
import { AuditLogService } from './audit-log.service';
import { AutoRoomAssignmentService } from './auto-room-assignment.service';
import { RealtimeSyncService } from './realtime-sync.service';
import { BookingStateMachineService } from './booking-state-machine.service';
import { PinDeliveryService } from '../locks/pin-delivery.service';
import { computeStayWindow, STAY_TYPE_FACTORS } from '@shared/stay-window';
import { isBangkokDateOnly } from '../../common/utils/bangkok-date';

export interface BookingFilterDto {
  tab?: 'maintenance_pending' | 'all' | 'pending_payment' | 'confirmed' | 'checked_in' | 'checked_out' | 'expired' | 'cancelled';
  sub_status?: BookingStatus;
  apartment_id?: number;
  booking_type?: BookingType;
  check_in_from?: string;
  check_in_to?: string;
  room_type_id?: number;
  source?: BookingSource;
  is_waiting_info?: boolean;
  search?: string;
  page?: number;
  limit?: number;
  sort_by?: string;
  sort_order?: 'ASC' | 'DESC';
  dateView?: 'all' | 'today' | 'checkin_today' | 'checkout_today' | 'upcoming';
  dateSub?: 'all' | 'checkin' | 'checkout' | 'staying' | 'tomorrow' | '7days' | '30days' | 'custom';
  from?: string;
  to?: string;
}

export interface CurrentStaff {
  id: number;
  role: StaffRole;
  apartment_id: number | null;
  full_name: string;
}

@Injectable()
export class AdminBookingService {
  private readonly logger = new Logger(AdminBookingService.name);
  private dateCountsCache = new Map<string, { counts: { today: number; checkin_today: number; checkout_today: number; upcoming: number }; expiresAt: number }>();

  constructor(
    private readonly dataSource: DataSource,
    private readonly auditLogService: AuditLogService,
    private readonly autoRoomAssignmentService: AutoRoomAssignmentService,
    private readonly realtimeSyncService: RealtimeSyncService,
    private readonly stateMachineService: BookingStateMachineService,
    private readonly pinDelivery: PinDeliveryService,
  ) {}

  /**
   * Kiểm tra quyền hạn theo permission
   */
  private checkPermission(staff: CurrentStaff, permission: Permission): void {
    const permissions = ROLE_PERMISSIONS[staff.role] || [];
    if (!permissions.includes(permission)) {
      throw new ForbiddenException(`Tài khoản vai trò '${staff.role}' không có quyền thực hiện hành động này.`);
    }
  }

  /**
   * Giới hạn chi nhánh: Manager chỉ được thao tác chi nhánh của mình
   */
  private enforceBranchAccess(staff: CurrentStaff, targetApartmentId?: number | null): number | undefined {
    if (staff.role !== StaffRole.ADMIN) {
      if (!staff.apartment_id) {
        throw new ForbiddenException('Tài khoản Quản lý chưa được liên kết với chi nhánh nào.');
      }
      if (targetApartmentId && targetApartmentId !== staff.apartment_id) {
        throw new ForbiddenException('Bạn chỉ có quyền xem và thao tác dữ liệu thuộc chi nhánh được phân công.');
      }
      return staff.apartment_id;
    }
    return targetApartmentId || undefined;
  }

  /**
   * 1. DANH SÁCH BOOKINGS KÈM 4 TABS, BỘ LỌC NÂNG CAO, PHÂN TRANG & SẮP XẾP
   */
  async getBookings(filters: BookingFilterDto, staff: CurrentStaff) {
    this.checkPermission(staff, Permission.VIEW_BOOKINGS);
    const scopedApartmentId = this.enforceBranchAccess(staff, filters.apartment_id);

    const page = Math.max(1, Number(filters.page || 1));
    const limit = Math.min(100, Math.max(1, Number(filters.limit || 15)));
    const offset = (page - 1) * limit;

    let whereClause = 'b.is_archived=0';
    const params: any[] = [];

    // Tab filter.
    // "Tất cả" chỉ gồm đơn thành công / đang lưu trú / hoàn tất.
    // Đơn hủy và đơn hết hạn chỉ hiển thị trong tab "Đã hủy".
    const tab = filters.tab || 'all';
    if(tab==='maintenance_pending') {
      whereClause += ` AND ${hasPendingCase}`;
    } else if (tab === 'all') {
      whereClause += ` AND b.booking_status IN ('confirmed', 'checked_in', 'checked_out')`;
    } else if (tab === 'pending_payment') {
      whereClause += ` AND b.booking_status = 'pending_payment'`;
    } else if (tab === 'confirmed') {
      if (filters.sub_status) {
        whereClause += ` AND b.booking_status = ?`;
        params.push(filters.sub_status);
      } else {
        whereClause += ` AND b.booking_status = 'confirmed'`;
      }
    } else if (tab === 'checked_in') {
      whereClause += ` AND b.booking_status = 'checked_in'`;
    } else if (tab === 'checked_out') {
      whereClause += ` AND b.booking_status = 'checked_out'`;
    } else if (tab === 'expired') {
      whereClause += ` AND b.booking_status = 'expired'`;
    } else if (tab === 'cancelled') {
      whereClause += ` AND b.booking_status IN ('cancelled', 'expired')`;
    }

    if(['confirmed','checked_in','pending_payment'].includes(tab)) whereClause+=` AND NOT ${hasPendingCase}`;

    // Branch filter
    if (scopedApartmentId) {
      whereClause += ` AND b.apartment_id = ?`;
      params.push(scopedApartmentId);
    }

    // Booking Type filter
    if (filters.booking_type) {
      whereClause += ` AND b.booking_type = ?`;
      params.push(filters.booking_type);
    }

    // Date range filter
    if (filters.check_in_from) {
      whereClause += ` AND b.booked_start_time >= ?`;
      params.push(filters.check_in_from);
    }
    if (filters.check_in_to) {
      whereClause += ` AND b.booked_start_time <= ?`;
      params.push(filters.check_in_to);
    }

    // Room type filter
    if (filters.room_type_id) {
      whereClause += ` AND EXISTS (SELECT 1 FROM Booking_rooms br WHERE br.bookings_id = b.id AND br.room_types_id = ?)`;
      params.push(filters.room_type_id);
    }

    // Source filter
    if (filters.source) {
      whereClause += ` AND b.source = ?`;
      params.push(filters.source);
    }

    // "Chờ điền thông tin"
    if (filters.is_waiting_info) {
      whereClause += ` AND (b.verification_status = 'pending' OR EXISTS (SELECT 1 FROM booking_guests bg WHERE bg.bookings_id = b.id AND bg.status IN ('empty', 'uploading', 'ocr_low_confidence')))`;
    }

    // Search query (Mã booking, tên khách, email, số điện thoại)
    if (filters.search && filters.search.trim()) {
      const searchPattern = `%${filters.search.trim()}%`;
      whereClause += ` AND (b.booking_code LIKE ? OR c.full_name LIKE ? OR c.email LIKE ? OR c.phone LIKE ? OR b.lock_email LIKE ?)`;
      params.push(searchPattern, searchPattern, searchPattern, searchPattern, searchPattern);
    }

    // B3: Date View & Sub Filter ("Sắp check-in hôm nay / Sắp check-out hôm nay / Sắp tới")
    if (filters.dateView === 'checkin_today') {
      const todayVN = getVietnamDateString();
      whereClause += ` AND b.booking_status = 'confirmed' AND DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) = ?`;
      params.push(todayVN);
    } else if (filters.dateView === 'checkout_today') {
      const todayVN = getVietnamDateString();
      whereClause += ` AND b.booking_status = 'checked_in' AND DATE(CONVERT_TZ(b.booked_end_time, '+00:00', '+07:00')) = ?`;
      params.push(todayVN);
    } else if (filters.dateView === 'today') {
      const todayVN = getVietnamDateString();
      if (filters.dateSub === 'checkin') {
        whereClause += ` AND b.booking_status = 'confirmed' AND DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) = ?`;
        params.push(todayVN);
      } else if (filters.dateSub === 'checkout') {
        whereClause += ` AND b.booking_status = 'checked_in' AND DATE(CONVERT_TZ(b.booked_end_time, '+00:00', '+07:00')) = ?`;
        params.push(todayVN);
      } else if (filters.dateSub === 'staying') {
        whereClause += ` AND (b.booking_status = 'checked_in' OR (DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) <= ? AND DATE(CONVERT_TZ(b.booked_end_time, '+00:00', '+07:00')) >= ?))`;
        params.push(todayVN, todayVN);
      } else {
        whereClause += ` AND (DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) = ? OR DATE(CONVERT_TZ(b.booked_end_time, '+00:00', '+07:00')) = ? OR b.booking_status = 'checked_in' OR (DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) <= ? AND DATE(CONVERT_TZ(b.booked_end_time, '+00:00', '+07:00')) >= ?))`;
        params.push(todayVN, todayVN, todayVN, todayVN);
      }
    } else if (filters.dateView === 'upcoming') {
      const todayVN = getVietnamDateString();
      const tomorrowVN = getVietnamDateString(new Date(Date.now() + 86400000));
      whereClause += ` AND b.booking_status = 'confirmed'`;
      if (filters.dateSub === 'tomorrow') {
        whereClause += ` AND DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) = ?`;
        params.push(tomorrowVN);
      } else if (filters.dateSub === '7days') {
        const in7DaysVN = getVietnamDateString(new Date(Date.now() + 7 * 86400000));
        whereClause += ` AND DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) >= ? AND DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) <= ?`;
        params.push(tomorrowVN, in7DaysVN);
      } else if (filters.dateSub === '30days') {
        const in30DaysVN = getVietnamDateString(new Date(Date.now() + 30 * 86400000));
        whereClause += ` AND DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) >= ? AND DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) <= ?`;
        params.push(tomorrowVN, in30DaysVN);
      } else if (filters.dateSub === 'custom') {
        if (filters.from) {
          whereClause += ` AND DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) >= ?`;
          params.push(getVietnamDateString(filters.from));
        }
        if (filters.to) {
          whereClause += ` AND DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) <= ?`;
          params.push(getVietnamDateString(filters.to));
        }
      } else {
        whereClause += ` AND DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) > ?`;
        params.push(todayVN);
      }
    }

    // Sắp xếp
    let sortBy = filters.sort_by === 'booked_start_time' ? 'b.booked_start_time' : 'b.created_at';
    let sortOrder = filters.sort_order === 'ASC' ? 'ASC' : 'DESC';

    // B2: Sắp xếp mặc định khi chọn filter ngày: theo booked_start_time tăng dần (sắp tới gần nhất xếp trên)
    if (filters.dateView && filters.dateView !== 'all' && !filters.sort_by) {
      sortBy = 'b.booked_start_time';
      sortOrder = 'ASC';
    }

    // Đếm tổng số bản ghi
    const countQuery = `
      SELECT COUNT(DISTINCT b.id) AS total
      FROM BOOKINGS b
      LEFT JOIN CUSTOMER c ON b.customer_id = c.customer_id
      WHERE ${whereClause}
    `;
    const countResult = await this.dataSource.query(countQuery, params);
    const total = Number(countResult[0]?.total || 0);

    // Lấy danh sách phân trang
    const selectQuery = `
      SELECT 
        b.id,
        b.booking_code,
        b.apartment_id,
        apt.name AS apartment_name,
        b.customer_id,
        c.full_name AS customer_name,
        c.email AS customer_email,
        COALESCE(NULLIF(TRIM(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(b.checkout_data, '$.booker.phone')), 'null')), ''),
          (SELECT NULLIF(TRIM(bg.phone),'') FROM booking_guests bg
           WHERE bg.bookings_id=b.id AND bg.guest_type='primary' ORDER BY bg.id LIMIT 1),
          c.phone) AS customer_phone,
        COALESCE(c.wallet_balance, 0) AS customer_wallet_balance,
        b.booking_type,
        b.booked_start_time,
        b.booked_end_time,
        b.check_in_actual,
        b.check_out_actual,
        b.booking_status,
        ${hasPendingCase} AS maintenance_pending,
        b.verification_status,
        b.source,
        b.adults,
        b.children,
        b.is_booked_for_other,
        b.lock_email,
        b.total_price,
        b.discount_amount,
        b.hold_expires_at,
        b.checkout_data,
        b.created_at
      FROM BOOKINGS b
      LEFT JOIN APARTMENT apt ON b.apartment_id = apt.id
      LEFT JOIN CUSTOMER c ON b.customer_id = c.customer_id
      WHERE ${whereClause}
      ORDER BY ${sortBy} ${sortOrder}
      LIMIT ? OFFSET ?
    `;

    const rawBookings = await this.dataSource.query(selectQuery, [...params, limit, offset]);

    // Bổ sung thông tin phòng và khách cho từng booking trong trang
    const now = dayjs();
    for (const b of rawBookings) {
      // Đếm ngược hold_expires_at
      if (b.hold_expires_at) {
        const remainingSeconds = Math.max(0, dayjs(b.hold_expires_at).diff(now, 'second'));
        b.hold_remaining_seconds = remainingSeconds;
        b.is_hold_expired = remainingSeconds === 0;
      } else {
        b.hold_remaining_seconds = null;
        b.is_hold_expired = false;
      }

      if(Number(b.maintenance_pending)) {
        b.maintenance_cases=await this.dataSource.query(`SELECT mc.room_id,r.room_number,mc.reason,
          DATE_FORMAT(mc.starts_on,'%d/%m/%Y') start_date,DATE_FORMAT(mc.ends_on,'%d/%m/%Y') end_date
          FROM maintenance_cases mc JOIN bookings b ON mc.booking_id=b.id JOIN rooms r ON mc.room_id=r.room_id
          WHERE b.id=? AND ${pendingCase}`,[b.id]);
      }
      // Lấy Booking_rooms kèm số phòng hoặc "chưa gán"
      const rooms = await this.dataSource.query(
        `SELECT br.id, br.room_types_id,
                CASE WHEN rt.name = 'Tiêu chuẩn' AND rtp.name IS NOT NULL THEN rtp.name ELSE rt.name END AS room_type_name,
                rt.base_price, rt.max_occupancy, br.unit_price, br.pricing_snapshot, br.room_id, r.room_number
         FROM Booking_rooms br
         LEFT JOIN room_types rt ON br.room_types_id = rt.id
         LEFT JOIN room_types rtp ON rt.parent_id = rtp.id
         LEFT JOIN ROOMS r ON br.room_id = r.room_id
         WHERE br.bookings_id = ?
         ORDER BY br.id ASC`,
        [b.id]
      );

      b.booking_rooms = rooms.map((r: any) => ({
        ...r,
        room_display: r.room_number ? `Phòng ${r.room_number}` : 'Chưa gán',
      }));

      // Lấy tóm tắt khách và che số giấy tờ tùy thân
      const guests = await this.dataSource.query(
        `SELECT id, guest_type, full_name, doc_type, doc_number, status, doc_deleted_at
         FROM booking_guests
         WHERE bookings_id = ?`,
        [b.id]
      );

      b.guests = guests.map((g: any) => ({
        ...g,
        doc_number_masked: maskDocumentNumber(g.doc_number),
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

  /**
   * Đếm số đơn cho badge "Sắp check-in hôm nay", "Sắp check-out hôm nay" và "Sắp tới" (timezone Asia/Ho_Chi_Minh)
   */
  async getDateCounts(apartmentId?: number): Promise<{ today: number; checkin_today: number; checkout_today: number; upcoming: number }> {
    const key = apartmentId ? String(apartmentId) : 'all';
    const now = Date.now();
    const cached = this.dateCountsCache.get(key);
    if (cached && cached.expiresAt > now) {
      return cached.counts;
    }

    const todayVN = getVietnamDateString();
    let aptFilter = '';
    const params: any[] = [];
    if (apartmentId && Number(apartmentId) > 0) {
      aptFilter = 'AND b.apartment_id = ?';
      params.push(Number(apartmentId));
    }

    const sql = `
      SELECT
        COUNT(DISTINCT CASE
          WHEN b.booking_status = 'confirmed'
            AND DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) = '${todayVN}'
            THEN b.id END) AS checkin_today_count,
        COUNT(DISTINCT CASE
          WHEN b.booking_status = 'checked_in'
            AND DATE(CONVERT_TZ(b.booked_end_time, '+00:00', '+07:00')) = '${todayVN}'
            THEN b.id END) AS checkout_today_count,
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
          WHEN b.booking_status = 'confirmed'
            AND DATE(CONVERT_TZ(b.booked_start_time, '+00:00', '+07:00')) > '${todayVN}'
            THEN b.id END) AS upcoming_count
      FROM BOOKINGS b
      WHERE 1=1 ${aptFilter}
    `;

    const rows = await this.dataSource.query(sql, params);
    const counts = {
      today: Number(rows[0]?.today_count || 0),
      checkin_today: Number(rows[0]?.checkin_today_count || 0),
      checkout_today: Number(rows[0]?.checkout_today_count || 0),
      upcoming: Number(rows[0]?.upcoming_count || 0),
    };

    this.dateCountsCache.set(key, { counts, expiresAt: now + 15000 }); // cache 15s
    return counts;
  }

  /**
   * 2. CHI TIẾT ĐƠN BOOKING
   */
  async getBookingDetail(bookingId: number, staff: CurrentStaff) {
    this.checkPermission(staff, Permission.VIEW_BOOKINGS);

    const [booking] = await this.dataSource.query(
      `SELECT 
        b.*,
        apt.name AS apartment_name,
        apt.address AS apartment_address,
        apt.hotline AS apartment_hotline,
        c.full_name AS customer_name,
        c.email AS customer_email,
        COALESCE(NULLIF(TRIM(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(b.checkout_data, '$.booker.phone')), 'null')), ''),
          (SELECT NULLIF(TRIM(bg.phone),'') FROM booking_guests bg
           WHERE bg.bookings_id=b.id AND bg.guest_type='primary' ORDER BY bg.id LIMIT 1),
          c.phone) AS customer_phone,
        COALESCE(c.wallet_balance, 0) AS customer_wallet_balance,
        st_cr.full_name AS creator_name,
        st_rv.full_name AS reviewer_name,
        st_cn.full_name AS canceller_name
       FROM BOOKINGS b
       LEFT JOIN APARTMENT apt ON b.apartment_id = apt.id
       LEFT JOIN CUSTOMER c ON b.customer_id = c.customer_id
       LEFT JOIN STAFF st_cr ON b.created_by = st_cr.staff_id
       LEFT JOIN STAFF st_rv ON b.reviewed_by = st_rv.staff_id
       LEFT JOIN STAFF st_cn ON b.cancelled_by = st_cn.staff_id
       WHERE b.id = ?`,
      [bookingId]
    );

    if (!booking) {
      throw new NotFoundException(`Không tìm thấy đơn đặt phòng #${bookingId}`);
    }

    this.enforceBranchAccess(staff, booking.apartment_id);

    // Danh sách phòng
    const rooms = await this.dataSource.query(
      `SELECT br.id, br.room_types_id,
              CASE WHEN rt.name = 'Tiêu chuẩn' AND rtp.name IS NOT NULL THEN rtp.name ELSE rt.name END AS room_type_name,
              rt.base_price, rt.max_occupancy, br.adults, br.children,
              COALESCE(br.extra_beds, 0) AS extra_beds,
              COALESCE(br.extra_bed_total, 0) AS extra_bed_total,
              COALESCE(br.child_surcharge_total, 0) AS child_surcharge_total,
              br.unit_price, br.pricing_snapshot, br.room_id, r.room_number, r.status AS room_status
       FROM Booking_rooms br
       LEFT JOIN room_types rt ON br.room_types_id = rt.id
       LEFT JOIN room_types rtp ON rt.parent_id = rtp.id
       LEFT JOIN ROOMS r ON br.room_id = r.room_id
       WHERE br.bookings_id = ?
       ORDER BY br.id ASC`,
      [bookingId]
    );

    booking.booking_rooms = rooms.map((r: any) => ({
      ...r,
      extra_beds: Number(r.extra_beds || 0),
      extra_bed_total: Number(r.extra_bed_total || 0),
      child_surcharge_total: Number(r.child_surcharge_total || 0),
      room_display: r.room_number ? `Phòng ${r.room_number}` : 'Chưa gán',
    }));
    booking.room_assignments = await this.dataSource.query(
      `SELECT a.id,a.started_at,a.ended_at,a.reason,r.room_number,s.full_name AS staff_name
       FROM booking_room_assignments a JOIN booking_rooms d ON d.id=a.booking_room_id
       JOIN rooms r ON r.room_id=a.room_id LEFT JOIN staff s ON s.staff_id=a.staff_id
       WHERE d.bookings_id=? ORDER BY a.started_at,a.id`,[bookingId],
    );
    booking.extra_beds_total = booking.booking_rooms.reduce((s: number, r: any) => s + Number(r.extra_beds || 0), 0);
    booking.extra_bed_total = booking.booking_rooms.reduce((s: number, r: any) => s + Number(r.extra_bed_total || 0), 0);
    booking.child_surcharge_total = booking.booking_rooms.reduce((s: number, r: any) => s + Number(r.child_surcharge_total || 0), 0);

    // Danh sách khách lưu trú (đảm bảo sinh đủ số lượng slot theo adults + children nếu còn thiếu)
    let guests = await this.dataSource.query(
      `SELECT * FROM booking_guests WHERE bookings_id = ? ORDER BY id ASC`,
      [bookingId]
    );

    const expectedTotalGuests = Math.max(1, Number(booking.adults || 1) + Number(booking.children || 0));
    if (staff.role !== StaffRole.ADMIN && guests.length < expectedTotalGuests && !['cancelled', 'expired', 'checked_out'].includes(String(booking.booking_status))) {
      for (let i = guests.length; i < expectedTotalGuests; i++) {
        await this.dataSource.query(
          `INSERT INTO booking_guests (bookings_id, guest_type, is_staying, full_name, status, created_at)
           VALUES (?, ?, 1, '', 'empty', NOW())`,
          [bookingId, i === 0 ? GuestType.PRIMARY : GuestType.ADDITIONAL]
        );
      }
      guests = await this.dataSource.query(
        `SELECT * FROM booking_guests WHERE bookings_id = ? ORDER BY id ASC`,
        [bookingId]
      );
    }

    const docCheckList = guests.map((g: any, idx: number) => {
      const age = g.age_at_checkin ?? calculateAgeAtCheckIn(g.date_of_birth, booking.booked_start_time);
      const isChildVerified = age !== null && age < 15 && Number(g.birth_cert_verified) === 1;
      return {
        index: idx,
        name: g.full_name || `Khách #${idx + 1}`,
        docNumber: isChildVerified && !String(g.doc_number || '').trim() ? '000000000000' : g.doc_number,
        age,
      };
    });
    const docErrors = validateGuestDocumentsUnique(docCheckList, true, booking.source === BookingSource.ADMIN);
    const errByIdx = new Map<number, string>();
    for (const de of docErrors) errByIdx.set(de.index, de.message);

    booking.guests = guests.map((g: any, idx: number) => {
      const age = g.age_at_checkin ?? calculateAgeAtCheckIn(g.date_of_birth, booking.booked_start_time);
      const isChildVerified = age !== null && age < 15 && Number(g.birth_cert_verified) === 1;
      const docErr = errByIdx.get(idx) || null;
      const computedIdStatus = g.id_status || (isChildVerified ? 'birth_cert_verified' : (docErr ? (g.doc_number ? 'invalid' : 'missing') : 'valid'));
      return {
        ...g,
        date_of_birth: g.date_of_birth ? dayjs(g.date_of_birth).format('YYYY-MM-DD') : '',
        age_at_checkin: age,
        birth_cert_verified: Boolean(g.birth_cert_verified),
        id_status: computedIdStatus,
        doc_error: docErr,
        doc_number_masked: maskDocumentNumber(g.doc_number),
        doc_number: g.doc_number || '',
      };
    });

    // Mã PIN
    const lockPins = await this.dataSource.query(
      `SELECT lp.*, l.cloud_lock_id, l.lock_name
       FROM lock_pin lp
       LEFT JOIN locks l ON lp.lock_id = l.id
       WHERE lp.booking_id = ?`,
      [bookingId]
    );
    booking.lock_pin = lockPins[0] || null;

    // Giao dịch thanh toán / hoàn tiền
    booking.transactions = await this.dataSource.query(
      `SELECT tx.*, st.full_name AS creator_name
       FROM TRANSACTION tx
       LEFT JOIN STAFF st ON tx.created_by = st.staff_id
       WHERE tx.booking_id = ?
       ORDER BY tx.created_at DESC`,
      [bookingId]
    );

    // Lịch sử trạng thái từ Audit_logs
    booking.audit_history = await this.dataSource.query(
      `SELECT id, actor, action, old_value, new_value, created_at
       FROM Audit_logs
       WHERE entity_type = 'BOOKINGS' AND entity_id = ?
       ORDER BY created_at DESC`,
      [bookingId]
    );

    await this.savedPriceSummary(booking);
    return booking;
  }

  /**
   * 3. XEM ẢNH GIẤY TỜ TÙY THÂN (Admin only, Signed URL 2 phút, Audit_logs)
   */
  async getSignedDocumentUrl(
    bookingId: number,
    guestId: number,
    side: 'front' | 'back',
    staff: CurrentStaff
  ) {
    this.checkPermission(staff, Permission.VIEW_DOCUMENT_IMAGE);

    const [guest] = await this.dataSource.query(
      `SELECT bg.*, b.apartment_id 
       FROM booking_guests bg
       JOIN BOOKINGS b ON bg.bookings_id = b.id
       WHERE bg.id = ? AND bg.bookings_id = ?`,
      [guestId, bookingId]
    );

    if (!guest) {
      throw new NotFoundException(`Không tìm thấy thông tin người ở #${guestId} trong đơn #${bookingId}`);
    }

    // Nếu ảnh đã bị xóa sau check-out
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

    // Sinh token signed URL hết hạn sau 120 giây (2 phút)
    const expiresAt = Date.now() + SIGNED_DOC_URL_TTL_SECONDS * 1000;
    const token = Buffer.from(JSON.stringify({ guestId, side, expiresAt })).toString('base64');
    const signedUrl = `/api/admin/bookings/${bookingId}/guests/${guestId}/doc-image?side=${side}&token=${token}`;

    // Ghi Audit_logs mỗi lần bấm xem ảnh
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
        expires_in_seconds: SIGNED_DOC_URL_TTL_SECONDS,
      },
    });

    return {
      is_deleted: false,
      signed_url: signedUrl,
      expires_in_seconds: SIGNED_DOC_URL_TTL_SECONDS,
    };
  }

  /**
   * 4. TẠO BOOKING THỦ CÔNG (MODAL 4 BƯỚC)
   */
  // Bước 1: Báo giá
  async calculateQuote(dto: {
    apartment_id: number;
    room_type_id: number;
    check_in: string;
    check_out: string;
    adults: number;
    children: number;
    booking_type?: BookingType;
  }) {
    const [roomType] = await this.dataSource.query(
      `SELECT * FROM room_types WHERE id = ? AND apartment_id = ? AND is_active=1`,
      [dto.room_type_id, dto.apartment_id]
    );

    if (!roomType) {
      throw new NotFoundException('Không tìm thấy loại phòng tại chi nhánh này.');
    }

    const totalGuests = dto.adults + dto.children;
    if (totalGuests > roomType.max_occupancy) {
      throw new BadRequestException(
        `Số lượng khách (${totalGuests}) vượt quá sức chứa tối đa của loại phòng (${roomType.max_occupancy} khách).`
      );
    }

    const bookingType = dto.booking_type || BookingType.OVERNIGHT;
    const stay = this.counterStayWindow(dto.check_in, dto.check_out, bookingType);
    const priceCalculation = calculateBookingPrice(
      Number(roomType.base_price) * stay.priceFactor,
      stay.startAt,
      stay.endAt,
      bookingType,
    );

    // Kiểm tra số phòng trống khả dụng
    const availableRoomsCount = await this.countAvailableRooms(
      dto.room_type_id,
      stay.startAt,
      stay.endAt,
    );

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

  private async validateAndCalculateVoucher(code: string, orderValue: number) {
    const normalized = String(code || '').trim().toUpperCase();
    if (!normalized) {
      throw new BadRequestException('Vui lòng nhập mã giảm giá.');
    }
    const [voucher] = await this.dataSource.query(
      `SELECT * FROM vouchers WHERE UPPER(code) = ? LIMIT 1`,
      [normalized]
    );
    if (!voucher) {
      throw new NotFoundException('Mã giảm giá không tồn tại.');
    }
    if (!Number(voucher.is_active)) {
      throw new BadRequestException('Mã giảm giá đã ngừng áp dụng.');
    }
    const now = new Date();
    if (voucher.start_date && new Date(voucher.start_date) > now) {
      throw new BadRequestException('Mã giảm giá chưa đến thời gian sử dụng.');
    }
    if (voucher.end_date && new Date(voucher.end_date) < now) {
      throw new BadRequestException('Mã giảm giá đã hết hạn.');
    }
    const usageLimit = Number(voucher.usage_limit || 0);
    if (usageLimit > 0 && Number(voucher.used_count || 0) >= usageLimit) {
      throw new BadRequestException('Mã giảm giá đã hết lượt sử dụng.');
    }
    const order = Math.max(0, Math.round(Number(orderValue) || 0));
    const minOrder = Math.max(0, Number(voucher.min_order_value || 0));
    if (minOrder > 0 && order < minOrder) {
      throw new BadRequestException(`Đơn tối thiểu ${minOrder.toLocaleString('vi-VN')}đ mới dùng được mã này.`);
    }
    let discount = 0;
    if (voucher.discount_type === 'percentage') {
      discount = Math.round((order * Number(voucher.discount_value || 0)) / 100);
      const maxDiscount = Number(voucher.max_discount_amount || 0);
      if (maxDiscount > 0) discount = Math.min(discount, maxDiscount);
    } else {
      discount = Math.round(Number(voucher.discount_value || 0));
    }
    discount = Math.max(0, Math.min(discount, order));
    return {
      voucher_id: Number(voucher.id),
      code: voucher.code,
      title: voucher.title || voucher.code,
      discount_amount: discount,
      final_price: Math.max(0, order - discount),
      order_value: order,
    };
  }

  async previewWalkInVoucher(code: string, orderValue: number) {
    return this.validateAndCalculateVoucher(code, orderValue);
  }

  private counterStayWindow(checkIn: string, checkOut: string, bookingType: BookingType) {
    const inDay = typeof checkIn === 'string' ? checkIn.slice(0, 10) : '';
    const outDay = typeof checkOut === 'string' ? checkOut.slice(0, 10) : '';
    if (!inDay || !outDay || !isBangkokDateOnly(inDay) || !isBangkokDateOnly(outDay) ||
        !Object.values(BookingType).includes(bookingType)) {
      throw new BadRequestException('Ngày nhận/trả phòng hoặc loại lưu trú không hợp lệ.');
    }
    if (bookingType === BookingType.HOURLY) throw new BadRequestException('Dùng luồng nhận phòng theo giờ tại quầy.');
    const sameDay = inDay === outDay;
    if (bookingType === BookingType.DAILY ? !sameDay : outDay <= inDay) {
      throw new BadRequestException(bookingType === BookingType.DAILY
        ? 'Đơn trong ngày phải trả phòng cùng ngày nhận.'
        : 'Ngày trả phòng phải sau ngày nhận phòng.');
    }

    const window = computeStayWindow(inDay, outDay, bookingType);
    const start = dayjs(checkIn === inDay ? window.startAt : checkIn);
    const departure = counterCheckout(checkOut);
    if (!departure) throw new BadRequestException('Vui lòng nhập đủ ngày và giờ trả phòng hợp lệ.');
    if (+departure <= Date.now()) throw new BadRequestException('Giờ trả phòng phải sau thời điểm hiện tại.');
    const end = dayjs(checkOut);
    if (!start.isValid() || !end.isValid() || !end.isAfter(start)) {
      throw new BadRequestException('Giờ trả phòng phải sau giờ nhận phòng.');
    }
    return { startAt: start.format('YYYY-MM-DD HH:mm:ss'), endAt: end.format('YYYY-MM-DD HH:mm:ss'), priceFactor: window.priceFactor };
  }

  // Bước 2: Giữ chỗ (pessimistic lock, source 'admin', hold 30m, room_id NULL)
  async holdManualBooking(
    dto: {
      apartment_id: number;
      room_type_id?: number;
      room_selections?: Array<{ room_type_id: number; num_rooms: number }>;
      check_in: string;
      check_out: string;
      adults: number;
      children: number;
      num_rooms?: number;
      booking_type: BookingType;
      customer?: { full_name: string; email: string; phone: string; cccd?: string; date_of_birth?: string };
      // Form tại quầy gửi phẳng các trường khách; giữ tương thích cả hai dạng.
      guest_name?: string;
      guest_phone?: string;
      guest_email?: string;
      guest_cccd?: string;
      guest_dob?: string;
      companions?: Array<{ name?: string; type?: string; cccd?: string; date_of_birth?: string }>;
      room_ids?: number[];
      voucher_code?: string;
      stay_reason?: string;
      note?: string;
    },
    staff: CurrentStaff
  ) {
    this.checkPermission(staff, Permission.CREATE_MANUAL_BOOKING);
    this.enforceBranchAccess(staff, dto.apartment_id);

    // Chuẩn hóa thông tin khách từ payload phẳng của form quầy.
    const customerInput = dto.customer || {
      full_name: dto.guest_name || '',
      email: dto.guest_email || '',
      phone: dto.guest_phone || '',
    };
    const providedEmail = String(customerInput.email || '').toLowerCase().trim();
    if (providedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(providedEmail)) {
      throw new BadRequestException('Email khách hàng không hợp lệ.');
    }
    // Khách vãng lai tại quầy có thể không có email: tạo email nội bộ duy nhất
    // để vẫn lưu được hồ sơ CUSTOMER mà không chặn thao tác tạo đơn.
    const customerEmail = providedEmail
      || `walkin-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}@no-email.local`;
    const customerName = String(customerInput.full_name || '').trim() || customerEmail.split('@')[0];

    const stay = this.counterStayWindow(dto.check_in, dto.check_out, dto.booking_type);
    if (stay.startAt.slice(0, 10) < getVietnamDateString()) throw new BadRequestException('Ngày check-in không được ở quá khứ.');

    const ratioCheck = validateChildrenPerAdult(dto.adults, dto.children);
    if (!ratioCheck.valid) {
      throw new BadRequestException(ratioCheck.error);
    }

    const docCheckList = [
      {
        index: 0,
        name: customerName,
        docNumber: String(dto.guest_cccd || dto.customer?.cccd || '').trim() || null,
        age: dto.guest_dob ? calculateAgeAtCheckIn(dto.guest_dob, dto.check_in) : 25,
      },
      ...(Array.isArray(dto.companions) ? dto.companions : []).map((comp, idx) => ({
        index: idx + 1,
        name: String(comp.name || '').trim() || `Khách #${idx + 2}`,
        docNumber: String(comp.cccd || '').trim() || null,
        age: comp.date_of_birth
          ? calculateAgeAtCheckIn(comp.date_of_birth, dto.check_in)
          : (comp.type === 'child' ? 8 : 25),
      })),
    ];
    const docErrors = validateGuestDocumentsUnique(docCheckList, false, true);
    if (docErrors.length > 0) {
      throw new BadRequestException(docErrors.map((e) => e.message).join(' | '));
    }

    const fallbackNumRooms = Math.max(1, Math.min(10, Number(dto.num_rooms || 1)));
    const rawSelections = Array.isArray(dto.room_selections) && dto.room_selections.length > 0
      ? dto.room_selections.map((s) => ({
          room_type_id: Number(s.room_type_id),
          num_rooms: Math.max(1, Number(s.num_rooms || 1)),
        }))
      : [{ room_type_id: Number(dto.room_type_id), num_rooms: fallbackNumRooms }];

    if (rawSelections.some((s) => !s.room_type_id || s.room_type_id <= 0)) {
      throw new BadRequestException('Vui lòng chọn loại phòng hợp lệ.');
    }
    const totalRequestedRooms = rawSelections.reduce((sum, s) => sum + s.num_rooms, 0);
    if (totalRequestedRooms < 1 || totalRequestedRooms > 10) {
      throw new BadRequestException('Tổng số phòng đặt tại quầy phải từ 1 đến 10 phòng.');
    }

    // Kiểm tra phòng trống theo từng loại phòng (cộng dồn nếu chọn cùng loại)
    const countByType = new Map<number, number>();
    for (const s of rawSelections) {
      countByType.set(s.room_type_id, (countByType.get(s.room_type_id) || 0) + s.num_rooms);
    }
    const { bookingId, bookingCode, holdExpiresAt, totalPrice, customerId } = await this.dataSource.transaction('READ COMMITTED',async manager => {
      for (const typeId of [...countByType.keys()].sort((a,b)=>a-b)) {
        const [link] = await manager.query('SELECT id FROM room_type_links WHERE id=? AND apartment_id=? FOR UPDATE',[typeId,dto.apartment_id]);
        if (!link) throw new BadRequestException('Hạng phòng không thuộc chi nhánh.');
      }
      const units = await new RoomInventoryService(this.dataSource)
        .available([...countByType.keys()],dayjs(stay.startAt).toDate(),dayjs(stay.endAt).toDate(),manager,0,dto.apartment_id);
      for (const [typeId,needed] of countByType) {
        if (units.filter(u=>u.type.id===typeId).length<needed) throw new ConflictException('Không đủ phòng trong khung giờ đã chọn.');
      }
      const [branch] = await manager.query(`SELECT a.id FROM apartments a WHERE a.id = ?
        AND ${branchOpenForStay('a', '?', '?')} FOR SHARE`, [dto.apartment_id, stay.endAt, stay.startAt]);
      if (!branch) throw new ConflictException('Chi nhánh ngừng nhận đặt phòng trong kỳ lưu trú này.');
      // Tìm hoặc tạo CUSTOMER (không lưu password)
      const primaryCccd = String(dto.guest_cccd || dto.customer?.cccd || '').trim() || null;
      const rawDob = String(dto.guest_dob || dto.customer?.date_of_birth || '').trim();
      const primaryDob = rawDob ? rawDob.slice(0, 10) : null;
      let [customer] = await manager.query(
        `SELECT customer_id AS id, email, full_name, id_number, date_of_birth FROM CUSTOMER WHERE email = ?`,
        [customerEmail]
      );

      if (!customer) {
        const custInsert = await manager.query(
          `INSERT INTO CUSTOMER (full_name, email, phone, date_of_birth, id_type, id_number, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`,
          [customerName, customerEmail, customerInput.phone || null, primaryDob, primaryCccd ? 'cccd' : null, primaryCccd]
        );
        customer = { id: custInsert.insertId, email: customerEmail, full_name: customerName, id_number: primaryCccd, date_of_birth: primaryDob };
      } else if ((primaryCccd && !customer.id_number) || (primaryDob && !customer.date_of_birth)) {
        await manager.query(
          `UPDATE CUSTOMER
           SET id_type = COALESCE(id_type, ?),
               id_number = COALESCE(id_number, ?),
               date_of_birth = COALESCE(date_of_birth, ?),
               updated_at = NOW()
           WHERE customer_id = ?`,
          [primaryCccd ? 'cccd' : null, primaryCccd, primaryDob, customer.id]
        );
      }

      // Tính giá & áp dụng mã giảm giá (nếu có)
      let rawTotalPrice = 0;
      for (const sel of rawSelections) {
        const [roomType] = await manager.query(`SELECT base_price FROM room_types WHERE id = ? AND apartment_id = ? AND is_active=1`, [sel.room_type_id, dto.apartment_id]);
        if (!roomType) {
          throw new BadRequestException(`Không tìm thấy loại phòng #${sel.room_type_id}.`);
        }
        const price = calculateBookingPrice(Number(roomType.base_price) * stay.priceFactor, stay.startAt, stay.endAt, dto.booking_type);
        rawTotalPrice += Math.round(price.finalTotal * sel.num_rooms);
      }

      let voucherId: number | null = null;
      let discountAmount = 0;
      const rawVoucherCode = String(dto.voucher_code || '').trim().toUpperCase();
      if (rawVoucherCode) {
        const checked = await this.validateAndCalculateVoucher(rawVoucherCode, rawTotalPrice);
        voucherId = checked.voucher_id;
        discountAmount = checked.discount_amount;
      }
      const totalPrice = Math.max(0, rawTotalPrice - discountAmount);

      const bookingCode = `BK-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
      const holdExpiresAt = dayjs().add(HOLD_EXPIRATION_MINUTES, 'minute').toDate();

      const insertRes = await manager.query(
        `INSERT INTO BOOKINGS (
          booking_code, apartment_id, customer_id, adults, children,
          booking_type, booked_start_time, booked_end_time,
          booking_status, verification_status, source, created_by,
          total_price, discount_amount, voucher_id, hold_expires_at, stay_reason, note,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        [
          bookingCode,
          dto.apartment_id,
          customer.id,
          dto.adults,
          dto.children,
          dto.booking_type,
          stay.startAt,
          stay.endAt,
          BookingStatus.PENDING_PAYMENT,
          VerificationStatus.PENDING,
          BookingSource.ADMIN,
          staff.id,
          totalPrice,
          discountAmount,
          voucherId,
          holdExpiresAt,
          dto.stay_reason || 'Đặt phòng qua quầy',
          dto.note || null,
        ]
      );

      if (voucherId) {
        await manager.query(
          `UPDATE vouchers SET used_count = COALESCE(used_count, 0) + 1 WHERE id = ?`,
          [voucherId]
        );
      }

      const bookingId = insertRes.insertId;

      // Tạo các slot Booking_rooms theo đúng thứ tự roomSelections (gán room_id sau khi thu tiền).
      for (const sel of rawSelections) {
        for (let i = 0; i < sel.num_rooms; i++) {
          await manager.query(
            `INSERT INTO Booking_rooms (bookings_id, room_types_id, room_id, created_at) VALUES (?, ?, NULL, NOW())`,
            [bookingId, sel.room_type_id]
          );
        }
      }

      // Tạo các slot booking_guests và giữ nguyên CCCD / ngày sinh / thông tin đã nhập tại quầy
      const totalSlots = Math.max(1, dto.adults + dto.children);
      const companions: Array<{ name?: string; type?: string; cccd?: string; date_of_birth?: string }> =
        Array.isArray(dto.companions) ? dto.companions : [];

      for (let i = 0; i < totalSlots; i++) {
        const isPrimary = i === 0;
        if (isPrimary) {
          const primaryStatus = primaryCccd ? GuestSlotStatus.CONFIRMED : GuestSlotStatus.EMPTY;
          await manager.query(
            `INSERT INTO booking_guests (
              bookings_id, guest_type, is_staying, full_name, phone, email, date_of_birth, doc_type, doc_number, status, created_at, updated_at
            ) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
            [
              bookingId,
              GuestType.PRIMARY,
              customer.full_name,
              customerInput.phone || null,
              providedEmail || null,
              primaryDob,
              primaryCccd ? DocType.CCCD : null,
              primaryCccd,
              primaryStatus,
            ]
          );
        } else {
          const comp = companions[i - 1] || {};
          const compName = String(comp.name || '').trim() || `Khách lưu trú ${i + 1}`;
          const compDob = comp.date_of_birth ? String(comp.date_of_birth).slice(0, 10) : null;
          const compDoc = String(comp.cccd || '').trim() || null;
          const isChild = comp.type === 'child';
          const compDocType = compDoc ? (isChild ? DocType.BIRTH_CERT : DocType.CCCD) : null;
          const compStatus = compName && compDob && compDoc
            ? (isChild ? GuestSlotStatus.MANUAL_CHILD : GuestSlotStatus.CONFIRMED)
            : GuestSlotStatus.EMPTY;
          await manager.query(
            `INSERT INTO booking_guests (
              bookings_id, guest_type, is_staying, full_name, date_of_birth, doc_type, doc_number, status, created_at, updated_at
            ) VALUES (?, ?, 1, ?, ?, ?, ?, ?, NOW(), NOW())`,
            [bookingId, GuestType.ADDITIONAL, compName, compDob, compDocType, compDoc, compStatus]
          );
        }
      }
      return { bookingId, bookingCode, holdExpiresAt, totalPrice, customerId: customer.id };
    });

    await this.auditLogService.log({
      actor: staff.full_name,
      action: 'CREATE_MANUAL_HOLD_BOOKING',
      entity_type: 'BOOKINGS',
      entity_id: bookingId,
      old_value: null,
      new_value: {
        booking_code: bookingCode,
        customer_id: customerId,
        hold_expires_at: holdExpiresAt,
      },
    });

    // Thông báo realtime
    this.realtimeSyncService.emitPostCommit(REALTIME_EVENTS.BOOKING_UPDATED, bookingId, {
      apartment_id: dto.apartment_id,
      customer_id: customerId,
    });
    this.realtimeSyncService.emitPostCommit(REALTIME_EVENTS.AVAILABILITY_CHANGED, dto.apartment_id, {
      apartment_id: dto.apartment_id,
    });

    return {
      booking_id: bookingId,
      id: bookingId,
      booking_code: bookingCode,
      hold_expires_at: holdExpiresAt,
      total_price: totalPrice,
      num_rooms: totalRequestedRooms,
    };
  }

  // Ghi khoản thu, gán phòng và xác nhận đơn trong cùng một transaction.
  async recordCounterPayment(
    bookingId: number,
    dto: { amount: number; payment_method: 'counter_cash' | 'counter_bank_transfer'; note?: string; room_ids?: number[] },
    staff: CurrentStaff,
  ) {
    this.checkPermission(staff, Permission.RECORD_COUNTER_PAYMENT);
    const { amount, payment_method: method } = dto;
    if (!Number.isFinite(amount) || amount < 0 || amount > 9_999_999_999.99 || Number(amount.toFixed(2)) !== amount) {
      throw new BadRequestException('Số tiền thu tại quầy không hợp lệ.');
    }
    if (method !== 'counter_cash' && method !== 'counter_bank_transfer') {
      throw new BadRequestException('Phương thức thu tại quầy không hợp lệ.');
    }

    const transactionCode = `COUNTER_INITIAL:${bookingId}`;
    const result = await this.dataSource.transaction('READ COMMITTED', async manager => {
      const [booking] = await manager.query('SELECT * FROM bookings WHERE id = ? FOR UPDATE', [bookingId]);
      if (!booking) throw new NotFoundException(`Không tìm thấy đơn #${bookingId}`);
      this.enforceBranchAccess(staff, booking.apartment_id);

      const payments: Array<{ id: number; amount: string; payment_method: string; transaction_code: string | null }> =
        await manager.query(
          `SELECT id, amount, payment_method, transaction_code FROM \`transaction\`
           WHERE booking_id = ? AND type = 'payment' AND payment_method IN ('counter_cash', 'counter_bank_transfer')`,
          [bookingId],
        );
      const initialPayment = payments.find(payment => payment.transaction_code === transactionCode);
      // Before counter payments were atomic, one payment could remain on a pending booking.
      const legacyPayment = payments.length === 1 && payments[0].transaction_code === null ? payments[0] : undefined;
      const saved = initialPayment ?? legacyPayment;
      const matches = saved && Number(saved.amount) === amount && saved.payment_method === method;

      if (booking.booking_status !== BookingStatus.PENDING_PAYMENT) {
        if (matches && [BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN, BookingStatus.CHECKED_OUT].includes(booking.booking_status)) {
          return { booking, status: booking.booking_status, transactionId: saved.id, replayed: true };
        }
        throw new ConflictException('Đơn không còn ở trạng thái chờ thanh toán hoặc thông tin khoản thu đã thay đổi.');
      }

      if (payments.length && (!matches || payments.length > 1)) {
        throw new ConflictException('Đơn đã có khoản thu khác hoặc nhiều khoản thu. Cần đối chiếu giao dịch trước khi tiếp tục.');
      }

      let transactionId: number;
      if (saved) {
        transactionId = saved.id;
        if (!initialPayment) {
          await manager.query('UPDATE `transaction` SET transaction_code = ? WHERE id = ?', [transactionCode, saved.id]);
        }
      } else {
        const inserted = await manager.query(
          `INSERT INTO \`transaction\` (booking_id, type, amount, payment_method, transaction_code, note, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [bookingId, TransactionType.PAYMENT, amount, method, transactionCode, dto.note || 'Thanh toán tại quầy', staff.id],
        );
        transactionId = inserted.insertId;
      }

      const assignedRooms = await this.autoRoomAssignmentService.assignRoomsWithinTransaction(manager, booking, dto.room_ids ?? []);
      return { booking, status: BookingStatus.CONFIRMED, transactionId, replayed: false, assignedRooms };
    });

    if (!result.replayed) {
      this.dateCountsCache.clear();
      await this.auditLogService.log({
        actor: staff.full_name,
        action: 'RECORD_COUNTER_PAYMENT',
        entity_type: 'BOOKINGS',
        entity_id: bookingId,
        new_value: { transaction_id: result.transactionId, status: result.status, assigned_rooms: result.assignedRooms },
      });
      this.realtimeSyncService.emitPostCommit(REALTIME_EVENTS.BOOKING_UPDATED, bookingId, {
        apartment_id: result.booking.apartment_id,
        customer_id: result.booking.customer_id,
      });
    }

    return {
      success: true,
      booking_id: bookingId,
      transaction_id: result.transactionId,
      status: result.status,
      replayed: result.replayed,
      message: result.replayed ? 'Khoản thu đã được ghi nhận.' : 'Ghi nhận thanh toán và gán phòng thành công.',
    };
  }

  // Bước 4: Điền thông tin người ở
  async fillGuestInfo(
    bookingId: number,
    guestsData: Array<{
      id?: number;
      full_name: string;
      date_of_birth?: string;
      phone?: string;
      email?: string;
      doc_type?: DocType;
      doc_number?: string;
    }>,
    staff: CurrentStaff
  ) {
    this.checkPermission(staff, Permission.EDIT_STAY_GUESTS);
    const [booking] = await this.dataSource.query(`SELECT * FROM BOOKINGS WHERE id = ?`, [bookingId]);
    if (!booking) throw new NotFoundException(`Không tìm thấy đơn #${bookingId}`);
    this.enforceBranchAccess(staff, booking.apartment_id);

    const checkInDate = booking.booked_start_time;
    let allValid = true;

    for (const g of guestsData) {
      if (!g.full_name || !g.full_name.trim()) {
        throw new BadRequestException('Họ và tên người ở là bắt buộc.');
      }

      const isChild = g.date_of_birth ? isChildUnder10(g.date_of_birth, checkInDate) : false;

      if (!isChild && (!g.doc_number || !g.doc_number.trim())) {
        allValid = false;
      }

      const status = isChild
        ? GuestSlotStatus.MANUAL_CHILD
        : g.doc_number
        ? GuestSlotStatus.CONFIRMED
        : GuestSlotStatus.EMPTY;

      if (g.id) {
        await this.dataSource.query(
          `UPDATE booking_guests 
           SET full_name = ?, date_of_birth = ?, phone = ?, email = ?, doc_type = ?, doc_number = ?, status = ?, updated_at = NOW()
           WHERE id = ? AND bookings_id = ?`,
          [
            g.full_name,
            g.date_of_birth || null,
            g.phone || null,
            g.email || null,
            g.doc_type || null,
            g.doc_number || null,
            status,
            g.id,
            bookingId,
          ]
        );
      }
    }

    // Nếu đủ thông tin và đã confirmed -> phát lock_pin
    if (allValid && booking.booking_status === BookingStatus.CONFIRMED) {
      await this.dataSource.query(
        `UPDATE BOOKINGS SET verification_status = 'passed', reviewed_by = ?, reviewed_at = NOW() WHERE id = ?`,
        [staff.id, bookingId]
      );

      // Cấp lock_pin nếu chưa có
      const [existingPin] = await this.dataSource.query(`SELECT id FROM lock_pin WHERE booking_id = ?`, [bookingId]);
      if (!existingPin) {
        const [assignedRoom] = await this.dataSource.query(
          `SELECT room_id FROM Booking_rooms WHERE bookings_id = ? AND room_id IS NOT NULL LIMIT 1`,
          [bookingId]
        );
        if (assignedRoom) {
          const [lock] = await this.dataSource.query(`SELECT id FROM locks WHERE room_id = ? AND deleted_at IS NULL LIMIT 1`, [assignedRoom.room_id]);
          if (lock) {
            const randomPin = Math.floor(100000 + Math.random() * 900000).toString();
            await this.dataSource.query(
              `INSERT INTO lock_pin (booking_id, lock_id, pin, lock_pin_start_time, lock_pin_end_time, status, created_at)
               VALUES (?, ?, ?, ?, ?, 'active', NOW())`,
              [bookingId, lock.id, randomPin, booking.booked_start_time, booking.booked_end_time]
            );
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

    if (allValid && booking.booking_status === BookingStatus.CONFIRMED) {
      try { await this.pinDelivery.ensureAndSend(bookingId, staff.full_name); }
      catch (error) { this.logger.warn(`PIN delivery after verification failed for booking ${bookingId}: ${(error as Error).message}`); }
    }

    return { success: true, all_valid: allValid, verification_status: allValid ? 'passed' : 'pending' };
  }

  /**
   * Cập nhật toàn bộ danh sách người ở từ Drawer Chi tiết đơn (cho phép thêm/sửa/xóa khách trong sức chứa phòng)
   */
  async updateBookingGuests(
    bookingId: number,
    guestsData: Array<{
      id?: number;
      full_name?: string;
      date_of_birth?: string;
      doc_type?: string;
      doc_number?: string;
      guest_type?: string;
    }>,
    staff: CurrentStaff
  ) {
    this.checkPermission(staff, Permission.EDIT_STAY_GUESTS);
    const [booking] = await this.dataSource.query(`SELECT * FROM BOOKINGS WHERE id = ?`, [bookingId]);
    if (!booking) throw new NotFoundException(`Không tìm thấy đơn #${bookingId}`);
    this.enforceBranchAccess(staff, booking.apartment_id);

    if (['cancelled', 'expired', 'checked_out'].includes(String(booking.booking_status))) {
      throw new BadRequestException(`Không thể chỉnh sửa khách cho đơn ở trạng thái '${booking.booking_status}'.`);
    }

    if (!Array.isArray(guestsData) || guestsData.length === 0) {
      throw new BadRequestException('Đơn đặt phòng phải có ít nhất 1 người ở.');
    }

    // Kiểm tra tổng sức chứa của các phòng trong đơn
    const [capRow] = await this.dataSource.query(
      `SELECT COALESCE(SUM(COALESCE(rt.max_occupancy, 2)), 2) AS total_capacity
       FROM Booking_rooms br
       LEFT JOIN room_types rt ON br.room_types_id = rt.id
       WHERE br.bookings_id = ?`,
      [bookingId]
    );
    const totalCapacity = Math.max(2, Number(capRow?.total_capacity || 2));

    const checkInRef = dayjs(booking.booked_start_time);
    let adultsCount = 0;
    let childrenCount = 0;
    let countableGuests = 0;

    const normalizedGuests = guestsData.map((g, idx) => {
      const fullName = String(g.full_name || '').trim();
      const dobStr = g.date_of_birth ? String(g.date_of_birth).slice(0, 10) : '';
      const docNumber = String(g.doc_number || '').trim();

      let age: number | null = null;
      if (dobStr && dayjs(dobStr).isValid()) {
        age = checkInRef.diff(dayjs(dobStr), 'year');
      }

      const isChildUnder14 = age !== null && age < 14;
      const isChild15OrUnder = age !== null && age <= 15;
      if (isChild15OrUnder) {
        childrenCount++;
      } else {
        adultsCount++;
        countableGuests++;
      }

      const docType = isChildUnder14
        ? DocType.BIRTH_CERT
        : (g.doc_type === 'passport' ? DocType.PASSPORT : DocType.CCCD);

      const isComplete = Boolean(fullName && dobStr && docNumber);
      const status = isComplete
        ? (isChildUnder14 ? GuestSlotStatus.MANUAL_CHILD : GuestSlotStatus.CONFIRMED)
        : GuestSlotStatus.EMPTY;

      return {
        id: g.id && Number(g.id) > 0 ? Number(g.id) : null,
        guest_type: idx === 0 ? GuestType.PRIMARY : GuestType.ADDITIONAL,
        full_name: fullName,
        date_of_birth: dobStr || null,
        doc_type: docType,
        doc_number: docNumber || null,
        status,
        isComplete,
      };
    });

    if (adultsCount < 1 && normalizedGuests.some(g => g.date_of_birth)) {
      throw new BadRequestException('Đơn đặt phòng phải có ít nhất 1 người lớn (> 15 tuổi).');
    }
    if (countableGuests > totalCapacity) {
      throw new BadRequestException(`Số khách tính sức chứa (${countableGuests} người lớn/trẻ >15t) vượt quá sức chứa phòng (${totalCapacity} chỗ). Vui lòng thêm hoặc đổi phòng trước.`);
    }

    const allValid = normalizedGuests.every(g => g.isComplete);

    await this.dataSource.transaction(async manager => {
      const existingRows = await manager.query(
        `SELECT id FROM booking_guests WHERE bookings_id = ?`,
        [bookingId]
      );
      const existingIds = new Set<number>(existingRows.map((r: any) => Number(r.id)));
      const keptIds = new Set<number>();

      for (const g of normalizedGuests) {
        if (g.id && existingIds.has(g.id)) {
          keptIds.add(g.id);
          await manager.query(
            `UPDATE booking_guests
             SET guest_type = ?, full_name = ?, date_of_birth = ?, doc_type = ?, doc_number = ?, status = ?, updated_at = NOW()
             WHERE id = ? AND bookings_id = ?`,
            [g.guest_type, g.full_name, g.date_of_birth, g.doc_type, g.doc_number, g.status, g.id, bookingId]
          );
        } else {
          const res: any = await manager.query(
            `INSERT INTO booking_guests (bookings_id, guest_type, is_staying, full_name, date_of_birth, doc_type, doc_number, status, created_at)
             VALUES (?, ?, 1, ?, ?, ?, ?, ?, NOW())`,
            [bookingId, g.guest_type, g.full_name, g.date_of_birth, g.doc_type, g.doc_number, g.status]
          );
          if (res?.insertId) keptIds.add(Number(res.insertId));
        }
      }

      for (const oldId of existingIds) {
        if (!keptIds.has(oldId)) {
          await manager.query(`DELETE FROM booking_guests WHERE id = ? AND bookings_id = ?`, [oldId, bookingId]);
        }
      }

      await manager.query(
        `UPDATE BOOKINGS
         SET adults = ?, children = ?, verification_status = ?, reviewed_by = ?, reviewed_at = NOW(), updated_at = NOW()
         WHERE id = ?`,
        [Math.max(1, adultsCount), childrenCount, allValid ? 'passed' : 'pending', staff.id, bookingId]
      );
    });

    await this.auditLogService.log({
      actor: staff.full_name,
      action: 'UPDATE_BOOKING_GUESTS',
      entity_type: 'BOOKINGS',
      entity_id: bookingId,
      old_value: null,
      new_value: { guests_count: normalizedGuests.length, adults: adultsCount, children: childrenCount, all_valid: allValid },
    });

    const updatedGuests = await this.dataSource.query(
      `SELECT * FROM booking_guests WHERE bookings_id = ? ORDER BY id ASC`,
      [bookingId]
    );

    return {
      success: true,
      all_valid: allValid,
      adults: Math.max(1, adultsCount),
      children: childrenCount,
      guests: updatedGuests.map((g: any) => ({
        ...g,
        date_of_birth: g.date_of_birth ? dayjs(g.date_of_birth).format('YYYY-MM-DD') : '',
        doc_number_masked: maskDocumentNumber(g.doc_number),
        doc_number: g.doc_number || '',
      })),
    };
  }

  /**
   * 5. SỬA BOOKING
   * - pending_payment: cho sửa loại phòng, ngày, số khách (tính lại tiền, check lại phòng trống)
   * - confirmed / checked_in: chỉ sửa thông tin người ở, lock_email, ghi chú; CHẶN sửa ngày/loại phòng!
   */
  private async verifyArrivalRoom(m: EntityManager, room: any, booking: any, start: Date, end: Date, immediate: boolean) {
    if (!room || room.apartment_id !== booking.apartment_id || room.is_hidden || room.deleted_at ||
      ['maintenance','inactive'].includes(room.status) || (immediate && (room.status !== 'available' || room.housekeeping !== 'clean'))) {
      throw new ConflictException('Phòng không sẵn sàng để sử dụng.');
    }
    const [block] = await m.query(
      'SELECT id FROM room_blocks WHERE room_id=? AND from_at<? AND (to_at IS NULL OR to_at>?) LIMIT 1',
      [room.room_id,end,start],
    );
    const [other] = await m.query(
      `SELECT b.id FROM bookings b LEFT JOIN booking_rooms d ON d.bookings_id=b.id
       WHERE b.id<>? AND IF(d.id IS NULL,b.room_id,d.room_id)=?
       AND (b.booking_status IN ('confirmed','checked_in') OR
         (b.booking_status IN ('draft','pending_payment') AND b.hold_expires_at>NOW()))
       AND ((b.booked_start_time<? AND b.booked_end_time>?) OR (?=1 AND b.booking_status='checked_in')) LIMIT 1`,
      [booking.id,room.room_id,end,start,Number(immediate)],
    );
    if (block || other) throw new ConflictException('Phòng có khách, có lịch đặt hoặc đang bị chặn bảo trì.');
  }

  async changeBookingRoom(
    bookingId: number,
    dto: { booking_room_id?: number; new_room_id: number; reason?: string },
    staff: CurrentStaff,
  ) {
    this.checkPermission(staff, Permission.MOVE_ROOM);
    const reason = typeof dto.reason==='string' ? dto.reason.trim() : '';
    if (!reason || reason.length>400 || !Number.isSafeInteger(dto.new_room_id) || dto.new_room_id<1) {
      throw new BadRequestException('Chọn phòng và nhập lý do chuyển phòng.');
    }
    const result = await this.dataSource.transaction('READ COMMITTED',async m => {
      const [booking] = await m.query('SELECT * FROM bookings WHERE id=? FOR UPDATE',[bookingId]);
      if (!booking) throw new NotFoundException();
      this.enforceBranchAccess(staff,booking.apartment_id);
      if (!['confirmed','checked_in'].includes(booking.booking_status)) throw new ConflictException('Đơn chưa xác nhận hoặc đã kết thúc.');
      const lines = await m.query('SELECT * FROM booking_rooms WHERE bookings_id=? ORDER BY id FOR UPDATE',[bookingId]);
      const line = dto.booking_room_id ? lines.find(l => l.id===dto.booking_room_id) : lines.length===1 ? lines[0] : undefined;
      if (!line) throw new BadRequestException('Chọn dòng phòng cần chuyển.');
      const pending=await m.query(`SELECT mc.* FROM maintenance_cases mc JOIN bookings b ON b.id=mc.booking_id
        WHERE b.id=? AND ${pendingCase} FOR UPDATE`,[bookingId]);
      if(pending.some(c=>c.excluded_rooms.includes(dto.new_room_id))) throw new ConflictException('Phòng đích nằm trong danh sách dự kiến bảo trì.');
      if(pending.some(c=>c.room_id===line.room_id) && line.room_id===dto.new_room_id) throw new ConflictException('Cần chọn phòng khác.');
      if (line.room_id===dto.new_room_id) return {booking,changed:false};
      if (lines.some(l => l.room_id===dto.new_room_id)) throw new ConflictException('Phòng đã được gán cho một dòng khác trong đơn.');
      const typeIds = await m.query('SELECT id FROM room_type_links WHERE id=? FOR UPDATE',[line.room_types_id]);
      if (!typeIds.length) throw new ConflictException('Hạng phòng không còn khả dụng.');
      const rooms = await m.query('SELECT * FROM rooms WHERE room_id IN (?) ORDER BY room_id FOR UPDATE',
        [[dto.new_room_id,...(line.room_id ? [line.room_id] : [])]]);
      const room = rooms.find(r => r.room_id===dto.new_room_id);
      if (!room || room.room_type_id!==line.room_types_id) throw new BadRequestException('Chọn phòng cùng hạng đã bán.');
      const inHouse = booking.booking_status==='checked_in';
      const now = new Date();
      const start = inHouse ? now : new Date(booking.booked_start_time);
      const end = new Date(booking.booked_end_time);
      // For an hourly stay beyond its forecast, a replacement must give a new safe window.
      const effectiveEnd = inHouse && end<=now && booking.booking_type==='hourly'
        ? new Date(+now + 6*3600000) : end;
      if (effectiveEnd<=start) throw new ConflictException('Khung lưu trú đã kết thúc. Kiểm tra giờ trả trước khi đổi phòng.');
      await this.verifyArrivalRoom(m,room,booking,start,effectiveEnd,inHouse || start<=now);
      if (inHouse) {
        const leg = await m.query('UPDATE booking_room_assignments SET ended_at=? WHERE open_booking_room_id=?',[now,line.id]);
        if (!leg.affectedRows && line.room_id) {
          await m.query('INSERT INTO booking_room_assignments(booking_room_id,room_id,started_at,ended_at,reason) VALUES(?,?,?,?,?)',
            [line.id,line.room_id,booking.check_in_actual || now,now,'Bổ sung chặng lưu trú trước lúc chuyển']);
        }
        await m.query('INSERT INTO booking_room_assignments(booking_room_id,room_id,started_at,staff_id,reason) VALUES(?,?,?,?,?)',
          [line.id,room.room_id,now,staff.id,reason]);
        if (line.room_id) await m.query("UPDATE rooms SET housekeeping='dirty',status=IF(status='occupied','available',status) WHERE room_id=?",[line.room_id]);
      }
      await m.query('UPDATE booking_rooms SET room_id=? WHERE id=?',[room.room_id,line.id]);
      if(line.room_id) await m.query('DELETE FROM maintenance_cases WHERE booking_id=? AND room_id=?',[bookingId,line.room_id]);
      if (booking.room_id===line.room_id && lines[0].id===line.id) {
        await m.query('UPDATE bookings SET room_id=? WHERE id=?',[room.room_id,bookingId]);
      }
      if (effectiveEnd>end) await m.query('UPDATE bookings SET booked_end_time=?,end_at=? WHERE id=?',[effectiveEnd,effectiveEnd,bookingId]);
      if (line.room_id) await m.query(
        "UPDATE lock_pin p JOIN locks l ON l.id=p.lock_id SET p.status='revoked' WHERE p.booking_id=? AND l.room_id=?",
        [bookingId,line.room_id],
      );
      await m.query('INSERT INTO audit_logs(actor,action,entity_type,entity_id,old_value,new_value) VALUES(?,?,?,?,?,?)',
        [staff.full_name,'CHANGE_BOOKING_ROOM','BOOKINGS',bookingId,JSON.stringify({room_id:line.room_id}),JSON.stringify({room_id:room.room_id,reason})]);
      return {booking,changed:true};
    });
    if (result.changed) {
      this.realtimeSyncService.emitPostCommit(REALTIME_EVENTS.BOOKING_UPDATED,bookingId,
        {apartment_id:result.booking.apartment_id,customer_id:result.booking.customer_id});
      this.realtimeSyncService.emitPostCommit(REALTIME_EVENTS.AVAILABILITY_CHANGED,result.booking.apartment_id,{apartment_id:result.booking.apartment_id});
      try {
        await this.pinDelivery.ensureAndSend(bookingId,staff.full_name,false,dto.new_room_id);
      } catch {
        return {success:true,message:'Đã đổi phòng. Cần kiểm tra hoặc cấp lại mã khóa của phòng mới.'};
      }
    }
    return {success:true,message:result.changed ? 'Đổi phòng thành công. Kiểm tra quyền mở khóa phòng mới.' : 'Phòng không thay đổi.'};
  }

  /**
   * Sửa toàn bộ thông tin đơn tại một chỗ: chi nhánh, loại phòng, phòng cụ thể,
   * ngày check-in/check-out và lý do. Không cho chọn ngày quá khứ, không cho
   * giảm số đêm so với đơn gốc.
   */
  async editBookingDetails(bookingId: number, dto: any, staff: CurrentStaff) {
    this.checkPermission(staff, Permission.EDIT_BOOKING);
    const reason = String(dto?.reason || '').trim();
    if (!reason) throw new BadRequestException('Vui lòng nhập lý do chỉnh sửa đơn.');

    const [booking] = await this.dataSource.query(`SELECT * FROM BOOKINGS WHERE id = ?`, [bookingId]);
    if (!booking) throw new NotFoundException(`Không tìm thấy đơn #${bookingId}`);
    this.enforceBranchAccess(staff, booking.apartment_id);

    if (booking.booking_type==='hourly') throw new BadRequestException('Dùng Đổi phòng cùng hạng cho đơn theo giờ.');
    const status = String(booking.booking_status);
    if (!['pending_payment', 'confirmed', 'checked_in'].includes(status)) {
      throw new BadRequestException(`Đơn ở trạng thái '${status}' không thể chỉnh sửa.`);
    }
    const rawAddedServices: Array<{ service_id?: number | string; service_name?: string; price?: number; quantity?: number; note?: string }> =
      Array.isArray(dto.added_services) ? dto.added_services.filter((s: any) => Number(s?.quantity || 0) > 0) : [];

    const existingLines = await this.dataSource.query(
      `SELECT id, room_types_id, room_id, unit_price FROM Booking_rooms WHERE bookings_id = ? ORDER BY id ASC`,
      [bookingId],
    );
    if (!existingLines.length) throw new BadRequestException('Đơn chưa có phòng để chỉnh sửa.');

    const newBranchId = Number(dto.new_branch_id ?? booking.apartment_id);
    if (!Number.isInteger(newBranchId) || newBranchId <= 0) throw new BadRequestException('Chi nhánh không hợp lệ.');
    this.enforceBranchAccess(staff, newBranchId);

    // Chuẩn hóa danh sách phòng: hỗ trợ cả mảng `rooms` nhiều phòng/loại phòng và legacy 1 phòng
    const requestedRooms: Array<{ booking_room_id?: number; room_type_id: number; room_id: number | null }> =
      Array.isArray(dto.rooms) && dto.rooms.length > 0
        ? dto.rooms.map((r: any) => ({
            booking_room_id: r.booking_room_id ? Number(r.booking_room_id) : undefined,
            room_type_id: Number(r.room_type_id),
            room_id: r.room_id === null || r.room_id === undefined || r.room_id === '' ? null : Number(r.room_id),
          }))
        : [
            {
              booking_room_id: existingLines[0].id,
              room_type_id: Number(dto.new_room_type_id ?? existingLines[0].room_types_id),
              room_id:
                dto.new_room_id === null || dto.new_room_id === undefined || dto.new_room_id === ''
                  ? null
                  : Number(dto.new_room_id),
            },
            ...existingLines.slice(1).map((l: any) => ({
              booking_room_id: Number(l.id),
              room_type_id: Number(l.room_types_id),
              room_id: l.room_id ? Number(l.room_id) : null,
            })),
          ];

    // Chỉ cho phép giữ/đổi hoặc thêm phòng, KHÔNG cho giảm/xóa phòng hiện có
    if (requestedRooms.length < existingLines.length) {
      throw new BadRequestException('Không được giảm số lượng phòng đã đặt. Bạn chỉ có thể đổi phòng hoặc thêm phòng mới.');
    }
    const existingLineIds = new Set(existingLines.map((l: any) => Number(l.id)));
    const incomingExistingIds = new Set(
      requestedRooms.map(r => r.booking_room_id).filter((id): id is number => Boolean(id)),
    );
    for (const reqId of incomingExistingIds) {
      if (!existingLineIds.has(reqId)) {
        throw new BadRequestException(`Dòng phòng #${reqId} không thuộc đơn này.`);
      }
    }
    if (incomingExistingIds.size < existingLineIds.size) {
      throw new BadRequestException('Không được xóa phòng hiện có của đơn.');
    }

    const stayHours = STAY_TYPE_FACTORS[booking.booking_type] || STAY_TYPE_FACTORS.extended;
    const parseDate = (value: any, fallback: string, time: string) => {
      if (!value) return dayjs(fallback);
      const raw = String(value);
      return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? dayjs(`${raw} ${time}`) : dayjs(raw);
    };
    const newCheckIn = parseDate(dto.new_check_in, booking.booked_start_time, `${stayHours.checkIn}:00`);
    // A date-only edit must preserve the departure time agreed at the counter.
    const departureTime = booking.source === 'admin'
      ? dayjs(booking.booked_end_time).format('HH:mm:ss')
      : `${stayHours.checkOut}:00`;
    const newCheckOut = parseDate(dto.new_check_out, booking.booked_end_time, departureTime);
    if (!newCheckIn.isValid() || !newCheckOut.isValid()) throw new BadRequestException('Ngày nhận/trả phòng không hợp lệ.');
    if (!newCheckOut.isAfter(newCheckIn)) throw new BadRequestException('Ngày check-out phải sau ngày check-in ít nhất 1 đêm.');

    const nightsOf = (start: string, end: string) => Math.max(1, Math.ceil(dayjs(end).diff(dayjs(start), 'hour') / 24));
    const oldNights = nightsOf(booking.booked_start_time, booking.booked_end_time);
    const newNights = nightsOf(newCheckIn.format('YYYY-MM-DD HH:mm:ss'), newCheckOut.format('YYYY-MM-DD HH:mm:ss'));
    if (newNights < oldNights) throw new BadRequestException('Không được giảm số đêm so với đơn gốc.');

    const checkInDay = newCheckIn.format('YYYY-MM-DD');
    const oldCheckInDay = dayjs(booking.booked_start_time).format('YYYY-MM-DD');
    const checkInChanged = checkInDay !== oldCheckInDay;
    if (status === 'checked_in' && checkInChanged) {
      throw new BadRequestException('Khách đã nhận phòng, không thể đổi ngày check-in.');
    }
    if (checkInChanged && checkInDay < getVietnamDateString()) {
      throw new BadRequestException('Ngày check-in không được ở quá khứ.');
    }

    const seenRoomIds = new Set<number>();
    const validatedRooms: Array<{
      booking_room_id?: number;
      room_type_id: number;
      room_id: number | null;
      base_price: number;
      room_number: string | null;
    }> = [];

    for (const item of requestedRooms) {
      if (!Number.isInteger(item.room_type_id) || item.room_type_id <= 0) {
        throw new BadRequestException('Loại phòng không hợp lệ.');
      }
      if (item.room_id !== null && (!Number.isInteger(item.room_id) || item.room_id <= 0)) {
        throw new BadRequestException('Phòng cụ thể không hợp lệ.');
      }
      if (item.room_id !== null) {
        if (seenRoomIds.has(item.room_id)) {
          throw new BadRequestException('Không thể gán trùng một phòng vật lý cho nhiều dòng trong cùng đơn.');
        }
        seenRoomIds.add(item.room_id);
      }

      const [roomType] = await this.dataSource.query(
        `SELECT id, apartment_id, base_price FROM room_types WHERE id = ?`,
        [item.room_type_id],
      );
      if (!roomType) throw new BadRequestException(`Loại phòng #${item.room_type_id} không tồn tại.`);
      if (Number(roomType.apartment_id) !== newBranchId) {
        throw new BadRequestException('Loại phòng không thuộc chi nhánh đã chọn.');
      }

      let roomNumber: string | null = null;
      if (item.room_id !== null) {
        const [room] = await this.dataSource.query(
          `SELECT r.room_id, r.apartment_id, r.room_type_id, rt.parent_id AS rt_parent_id, r.room_number, r.status, r.is_hidden, r.deleted_at
           FROM rooms r
           LEFT JOIN room_types rt ON r.room_type_id = rt.id
           WHERE r.room_id = ?`,
          [item.room_id],
        );
        if (!room) throw new NotFoundException(`Không tìm thấy phòng #${item.room_id}.`);
        if (Number(room.apartment_id) !== newBranchId) throw new BadRequestException(`Phòng ${room.room_number} không thuộc chi nhánh đã chọn.`);
        if (Number(room.room_type_id) !== item.room_type_id && Number(room.rt_parent_id) !== item.room_type_id) {
          throw new BadRequestException(`Phòng ${room.room_number} không đúng loại phòng đã chọn.`);
        }
        if (Number(room.is_hidden) !== 0 || room.deleted_at) throw new BadRequestException(`Phòng ${room.room_number} đang bị ẩn hoặc đã xóa.`);
        if (['maintenance', 'inactive'].includes(String(room.status))) {
          throw new ConflictException(`Phòng ${room.room_number} đang bảo trì hoặc ngừng sử dụng.`);
        }
        const conflicts = await this.dataSource.query(
          `SELECT 1 FROM Booking_rooms br JOIN BOOKINGS b ON b.id = br.bookings_id
           WHERE br.room_id = ? AND b.id <> ?
             AND b.booking_status NOT IN ('cancelled', 'expired', 'rejected')
             AND b.booked_start_time < ? AND b.booked_end_time > ? LIMIT 1`,
          [item.room_id, bookingId, newCheckOut.format('YYYY-MM-DD HH:mm:ss'), newCheckIn.format('YYYY-MM-DD HH:mm:ss')],
        );
        if (conflicts.length) throw new ConflictException(`Phòng ${room.room_number} đã có khách khác trong khoảng ngày của đơn.`);
        const blocks = await this.dataSource.query(
          `SELECT 1 FROM room_blocks WHERE room_id = ? AND from_at < ? AND (to_at IS NULL OR to_at > ?) LIMIT 1`,
          [item.room_id, newCheckOut.format('YYYY-MM-DD HH:mm:ss'), newCheckIn.format('YYYY-MM-DD HH:mm:ss')],
        );
        if (blocks.length) throw new ConflictException(`Phòng ${room.room_number} đang bị chặn bảo trì trong khoảng ngày này.`);
        roomNumber = room.room_number;
      }

      validatedRooms.push({
        booking_room_id: item.booking_room_id,
        room_type_id: item.room_type_id,
        room_id: item.room_id,
        base_price: Number(roomType.base_price),
        room_number: roomNumber,
      });
    }

    let oldRoomTotal = 0;
    for (const oldLine of existingLines) {
      const [oldRt] = await this.dataSource.query(`SELECT base_price FROM room_types WHERE id = ?`, [oldLine.room_types_id]);
      const oldBase = Number(oldRt?.base_price ?? oldLine.unit_price ?? 0);
      oldRoomTotal += oldNights * oldBase;
    }
    const newRoomTotal = validatedRooms.reduce((sum, r) => sum + newNights * r.base_price, 0);
    const roomDelta = newRoomTotal - oldRoomTotal;

    // Chuẩn hóa dịch vụ thêm
    const resolvedServices: Array<{ service_id: number; service_name: string; quantity: number; unit_price: number; total_price: number; note: string | null }> = [];
    for (const svc of rawAddedServices) {
      const qty = Math.max(1, Math.floor(Number(svc.quantity || 1)));
      const svcName = String(svc.service_name || '').trim();
      let svcId = Number(svc.service_id);
      let unitPrice = Math.max(0, Number(svc.price || 0));

      if (Number.isInteger(svcId) && svcId > 0) {
        const [dbSvc] = await this.dataSource.query(`SELECT id, name, price FROM services WHERE id = ? LIMIT 1`, [svcId]);
        if (dbSvc) {
          unitPrice = Number(dbSvc.price);
        } else {
          svcId = 0;
        }
      } else {
        svcId = 0;
      }

      if (!svcId) {
        if (!svcName) throw new BadRequestException('Tên dịch vụ thêm không hợp lệ.');
        const [byName] = await this.dataSource.query(`SELECT id, price FROM services WHERE LOWER(name) = LOWER(?) LIMIT 1`, [svcName]);
        if (byName) {
          svcId = Number(byName.id);
          unitPrice = Number(byName.price);
        } else {
          const ins: any = await this.dataSource.query(
            `INSERT INTO services (name, description, price, is_compensation, is_active) VALUES (?, ?, ?, 0, 1)`,
            [svcName, 'Dịch vụ bổ sung tại quầy', unitPrice],
          );
          svcId = Number(ins.insertId);
        }
      }

      resolvedServices.push({
        service_id: svcId,
        service_name: svcName || `Dịch vụ #${svcId}`,
        quantity: qty,
        unit_price: unitPrice,
        total_price: qty * unitPrice,
        note: svc.note ? String(svc.note).trim() : null,
      });
    }
    const extraServicesTotal = resolvedServices.reduce((sum, s) => sum + s.total_price, 0);

    const oldTotalPrice = Number(booking.total_price || 0);
    const totalDelta = roomDelta + extraServicesTotal;
    const newTotalPrice = Math.max(0, oldTotalPrice + totalDelta);

    const [payments, transactions, refunds] = await Promise.all([
      this.dataSource.getRepository(PaymentEntity).findBy({ booking_id: bookingId }),
      this.dataSource.getRepository(TransactionEntity).findBy({ booking_id: bookingId }),
      this.dataSource.getRepository(RefundEntity).findBy({ booking_id: bookingId }),
    ]);
    const currentPaid = customerNetPaid(payments, transactions, refunds);
    const chargeNow = !dto.is_free && String(dto.fee_option || '') === 'pay_now' && totalDelta > 0;
    const paidAfter = currentPaid + (chargeNow ? totalDelta : 0);
    const remainingToCollect = Math.max(0, newTotalPrice - paidAfter);
    const refundToWallet = Math.max(0, paidAfter - newTotalPrice);

    let existingCheckoutData: any = {};
    if (booking.checkout_data) {
      try {
        existingCheckoutData = typeof booking.checkout_data === 'string' ? JSON.parse(booking.checkout_data) : booking.checkout_data;
      } catch {
        existingCheckoutData = {};
      }
    }
    const nextCheckoutData = {
      ...existingCheckoutData,
      edit_adjustment: {
        previous_total: oldTotalPrice,
        new_total: newTotalPrice,
        delta: totalDelta,
        room_delta: roomDelta,
        services_added_total: extraServicesTotal,
        paid_amount: paidAfter,
        remaining_to_collect: remainingToCollect,
        refund_to_wallet: refundToWallet,
        reason,
        updated_at: new Date().toISOString(),
      },
    };

    await this.dataSource.transaction(async manager => {
      const [current] = await manager.query('SELECT booking_status FROM bookings WHERE id=? FOR UPDATE',[bookingId]);
      if (!current || current.booking_status !== status) throw new ConflictException('Trạng thái đơn đã thay đổi.');
      if (status==='checked_in') {
        const liveLines = await manager.query('SELECT id,room_id,room_types_id FROM booking_rooms WHERE bookings_id=? FOR UPDATE',[bookingId]);
        if (newBranchId!==Number(booking.apartment_id) || validatedRooms.length!==liveLines.length ||
          validatedRooms.some(r=>!liveLines.some(l=>l.id===r.booking_room_id && l.room_id===r.room_id && l.room_types_id===r.room_type_id))) {
          throw new ConflictException('Dùng thao tác Đổi phòng cùng hạng khi khách đang lưu trú.');
        }
      }

      await manager.query(
        `UPDATE BOOKINGS
         SET apartment_id = ?, booked_start_time = ?, booked_end_time = ?, total_price = ?, checkout_data = ?, updated_at = NOW()
         WHERE id = ?`,
        [
          newBranchId,
          newCheckIn.format('YYYY-MM-DD HH:mm:ss'),
          newCheckOut.format('YYYY-MM-DD HH:mm:ss'),
          newTotalPrice,
          JSON.stringify(nextCheckoutData),
          bookingId,
        ],
      );

      for (const r of validatedRooms) {
        if (r.booking_room_id) {
          await manager.query(
            `UPDATE Booking_rooms
             SET room_types_id = ?, room_id = ?, unit_price = ?, pricing_snapshot = NULL
             WHERE id = ? AND bookings_id = ?`,
            [r.room_type_id, r.room_id, r.base_price, r.booking_room_id, bookingId],
          );
        } else {
          await manager.query(
            `INSERT INTO Booking_rooms (bookings_id, room_types_id, room_id, unit_price, pricing_snapshot)
             VALUES (?, ?, ?, ?, NULL)`,
            [bookingId, r.room_type_id, r.room_id, r.base_price],
          );
        }
      }

      for (const svc of resolvedServices) {
        await manager.query(
          `INSERT INTO booking_services (booking_id, service_id, quantity, unit_price, total_price, note)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [bookingId, svc.service_id, svc.quantity, svc.unit_price, svc.total_price, svc.note || `Thêm khi sửa đơn: ${reason}`],
        );
      }

      if (chargeNow) {
        await manager.query(
          `INSERT INTO TRANSACTION (booking_id, type, amount, payment_method, note, created_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, NOW())`,
          [bookingId, TransactionType.PAYMENT, totalDelta, 'counter_cash', `Thu chênh lệch khi sửa đơn: ${reason}`, staff.id],
        );
      }
    });

    this.dateCountsCache.clear();

    await this.auditLogService.log({
      actor: staff.full_name,
      action: 'EDIT_BOOKING_DETAILS',
      entity_type: 'BOOKINGS',
      entity_id: bookingId,
      old_value: {
        apartment_id: booking.apartment_id,
        booked_start_time: booking.booked_start_time,
        booked_end_time: booking.booked_end_time,
        rooms: existingLines.map((l: any) => ({ id: l.id, room_types_id: l.room_types_id, room_id: l.room_id })),
        total_price: oldTotalPrice,
      },
      new_value: {
        apartment_id: newBranchId,
        booked_start_time: newCheckIn.format('YYYY-MM-DD HH:mm:ss'),
        booked_end_time: newCheckOut.format('YYYY-MM-DD HH:mm:ss'),
        rooms: validatedRooms.map(r => ({ room_type_id: r.room_type_id, room_id: r.room_id, room_number: r.room_number })),
        total_price: newTotalPrice,
        delta: roomDelta,
        remaining_to_collect: remainingToCollect,
        refund_to_wallet: refundToWallet,
        extra_charge: chargeNow ? roomDelta : 0,
        reason,
      },
    });

    this.realtimeSyncService.emitPostCommit(REALTIME_EVENTS.BOOKING_UPDATED, bookingId, {
      apartment_id: newBranchId,
      customer_id: booking.customer_id,
    });
    this.realtimeSyncService.emitPostCommit(REALTIME_EVENTS.AVAILABILITY_CHANGED, newBranchId, {
      apartment_id: newBranchId,
    });

    const firstRoom = validatedRooms[0];
    return {
      success: true,
      message: 'Đã cập nhật đơn đặt phòng.',
      booking_id: bookingId,
      new_check_in: newCheckIn.format('YYYY-MM-DD HH:mm:ss'),
      new_check_out: newCheckOut.format('YYYY-MM-DD HH:mm:ss'),
      new_nights: newNights,
      new_room_id: firstRoom?.room_id ?? null,
      new_room_number: firstRoom?.room_number ?? null,
      total_price: newTotalPrice,
      delta: roomDelta,
      remaining_to_collect: remainingToCollect,
      refund_to_wallet: refundToWallet,
      extra_charge: chargeNow ? roomDelta : 0,
    };
  }

  async editBooking(
    bookingId: number,
    dto: {
      check_in?: string;
      check_out?: string;
      room_type_id?: number;
      adults?: number;
      children?: number;
      lock_email?: string;
      note?: string;
    },
    staff: CurrentStaff
  ) {
    this.checkPermission(staff, Permission.EDIT_BOOKING);
    const [booking] = await this.dataSource.query(`SELECT * FROM BOOKINGS WHERE id = ?`, [bookingId]);
    if (!booking) throw new NotFoundException(`Không tìm thấy đơn #${bookingId}`);
    this.enforceBranchAccess(staff, booking.apartment_id);

    const [snapshotLine]=await this.dataSource.query('SELECT id FROM Booking_rooms WHERE bookings_id=? AND pricing_snapshot IS NOT NULL LIMIT 1',[bookingId]);
    if(snapshotLine){
      if(dto.check_in||dto.check_out||dto.room_type_id||dto.adults!==undefined||dto.children!==undefined)throw new BadRequestException('Đơn đã chốt cấu hình phòng và phụ thu. Cần tạo yêu cầu đổi phòng/ngày ở để kiểm tra lại giá; không sửa trực tiếp bằng biểu mẫu cũ.');
      await this.dataSource.query('UPDATE BOOKINGS SET lock_email=COALESCE(?,lock_email),note=COALESCE(?,note),updated_at=NOW() WHERE id=?',[dto.lock_email??null,dto.note??null,bookingId]);
      await this.auditLogService.log({actor:staff.full_name,action:'EDIT_BOOKING_CONTACT',entity_type:'BOOKINGS',entity_id:bookingId,new_value:dto});
      return {success:true,message:'Đã cập nhật liên hệ/ghi chú; giữ nguyên giá đã chốt.'};
    }
    if (booking.booking_status === BookingStatus.PENDING_PAYMENT) {
      const newCheckIn = dto.check_in || booking.booked_start_time;
      const newCheckOut = dto.check_out || booking.booked_end_time;
      const newAdults = dto.adults ?? booking.adults;
      const newChildren = dto.children ?? booking.children;

      let roomTypeId = dto.room_type_id;
      if (!roomTypeId) {
        const [br] = await this.dataSource.query(`SELECT room_types_id FROM Booking_rooms WHERE bookings_id = ? LIMIT 1`, [bookingId]);
        roomTypeId = br?.room_types_id;
      }

      // Kiểm tra sức chứa
      const [rt] = await this.dataSource.query(`SELECT * FROM room_types WHERE id = ?`, [roomTypeId]);
      if (newAdults + newChildren > rt.max_occupancy) {
        throw new BadRequestException(`Tổng số khách vượt quá sức chứa ${rt.max_occupancy} của loại phòng.`);
      }

      // Kiểm tra phòng trống
      const avail = await this.countAvailableRooms(roomTypeId, newCheckIn, newCheckOut, bookingId);
      if (avail <= 0) {
        throw new ConflictException('Không còn phòng trống trong khung thời gian mới.');
      }

      // Tính lại giá
      const price = calculateBookingPrice(Number(rt.base_price), newCheckIn, newCheckOut, booking.booking_type);

      await this.dataSource.query(
        `UPDATE BOOKINGS 
         SET booked_start_time = ?, booked_end_time = ?, adults = ?, children = ?,
             total_price = ?, lock_email = COALESCE(?, lock_email), note = COALESCE(?, note), updated_at = NOW()
         WHERE id = ?`,
        [newCheckIn, newCheckOut, newAdults, newChildren, price.finalTotal, dto.lock_email, dto.note, bookingId]
      );

      if (dto.room_type_id) {
        await this.dataSource.query(
          `UPDATE Booking_rooms SET room_types_id = ? WHERE bookings_id = ?`,
          [dto.room_type_id, bookingId]
        );
      }
    } else if (booking.booking_status === BookingStatus.CONFIRMED || booking.booking_status === BookingStatus.CHECKED_IN) {
      // Chặn sửa ngày và loại phòng
      if (dto.check_in || dto.check_out || dto.room_type_id) {
        throw new BadRequestException('Đơn đã xác nhận / đang ở KHÔNG được phép thay đổi ngày hoặc loại phòng.');
      }

      await this.dataSource.query(
        `UPDATE BOOKINGS SET lock_email = COALESCE(?, lock_email), note = COALESCE(?, note), updated_at = NOW() WHERE id = ?`,
        [dto.lock_email, dto.note, bookingId]
      );
    } else {
      throw new BadRequestException(`Không thể sửa đơn ở trạng thái '${booking.booking_status}'.`);
    }

    await this.auditLogService.log({
      actor: staff.full_name,
      action: 'EDIT_BOOKING',
      entity_type: 'BOOKINGS',
      entity_id: bookingId,
      old_value: { note: booking.note, lock_email: booking.lock_email },
      new_value: dto,
    });

    this.realtimeSyncService.emitPostCommit(REALTIME_EVENTS.BOOKING_UPDATED, bookingId, {
      apartment_id: booking.apartment_id,
      customer_id: booking.customer_id,
    });

    return { success: true, message: 'Cập nhật đơn thành công.' };
  }

  /**
   * 6. HỦY BOOKING
   * - pending_payment: manager & admin, nhả hold ngay
   * - confirmed: admin only, bắt buộc cancel_reason, nhả phòng, thu hồi PIN.
   *   Hoàn 50% vào số dư chỉ được ghi qua yêu cầu hoàn tiền đã duyệt.
   */
  async cancelBooking(bookingId: number, cancelReason: string, staff: CurrentStaff) {
    const [booking] = await this.dataSource.query(`SELECT * FROM BOOKINGS WHERE id = ?`, [bookingId]);
    if (!booking) throw new NotFoundException(`Không tìm thấy đơn #${bookingId}`);
    this.enforceBranchAccess(staff, booking.apartment_id);

    if (booking.booking_status === BookingStatus.PENDING_PAYMENT) {
      this.checkPermission(staff, Permission.CANCEL_PENDING_BOOKING);

      await this.stateMachineService.transitionStatus(bookingId, BookingStatus.CANCELLED, staff.full_name, {
        actorId: staff.id,
        actionReason: cancelReason || 'Hủy đơn giữ chỗ chưa thanh toán',
      });

      await this.dataSource.query(
        `UPDATE BOOKINGS SET cancel_reason = ?, cancelled_at = NOW(), cancelled_by = ?, hold_expires_at = NULL WHERE id = ?`,
        [cancelReason || 'Lễ tân / Khách hủy đơn chưa thanh toán', staff.id, bookingId]
      );
    } else if (booking.booking_status === BookingStatus.CONFIRMED) {
      // Admin only!
      this.checkPermission(staff, Permission.CANCEL_CONFIRMED_BOOKING);
      if (!cancelReason || !cancelReason.trim()) {
        throw new BadRequestException('Bắt buộc phải nhập lý do hủy đơn đã xác nhận.');
      }

      await this.stateMachineService.transitionStatus(bookingId, BookingStatus.CANCELLED, staff.full_name, {
        actorId: staff.id,
        actionReason: cancelReason,
      });

      // Giải phóng phòng
      await this.dataSource.query(`UPDATE Booking_rooms SET room_id = NULL WHERE bookings_id = ?`, [bookingId]);

      // Thu hồi lock_pin
      await this.dataSource.query(`UPDATE lock_pin SET status = 'revoked' WHERE booking_id = ?`, [bookingId]);

      await this.dataSource.query(
        `UPDATE BOOKINGS SET cancel_reason = ?, cancelled_at = NOW(), cancelled_by = ? WHERE id = ?`,
        [cancelReason, staff.id, bookingId]
      );
    } else {
      throw new BadRequestException(`Không thể hủy đơn ở trạng thái '${booking.booking_status}'.`);
    }

    return { success: true, message: 'Hủy đơn đặt phòng thành công.' };
  }

  /**
   * 7. GIA HẠN GIỮ CHỖ (+15 phút)
   */
  async extendHold(bookingId: number, staff: CurrentStaff) {
    this.checkPermission(staff, Permission.EXTEND_HOLD);
    const [booking] = await this.dataSource.query(`SELECT * FROM BOOKINGS WHERE id = ?`, [bookingId]);
    if (!booking) throw new NotFoundException(`Không tìm thấy đơn #${bookingId}`);
    this.enforceBranchAccess(staff, booking.apartment_id);

    if (booking.booking_status !== BookingStatus.PENDING_PAYMENT) {
      throw new ConflictException(`Chỉ có thể gia hạn cho đơn ở trạng thái 'pending_payment'.`);
    }

    const baseTime = booking.hold_expires_at && dayjs(booking.hold_expires_at).isAfter(dayjs())
      ? dayjs(booking.hold_expires_at)
      : dayjs();

    const newHoldExpiresAt = baseTime.add(EXTENDED_HOLD_MINUTES, 'minute').toDate();

    await this.dataSource.query(
      `UPDATE BOOKINGS SET hold_expires_at = ?, updated_at = NOW() WHERE id = ?`,
      [newHoldExpiresAt, bookingId]
    );

    await this.auditLogService.log({
      actor: staff.full_name,
      action: 'EXTEND_HOLD',
      entity_type: 'BOOKINGS',
      entity_id: bookingId,
      old_value: { hold_expires_at: booking.hold_expires_at },
      new_value: { hold_expires_at: newHoldExpiresAt, extended_minutes: EXTENDED_HOLD_MINUTES },
    });

    this.realtimeSyncService.emitPostCommit(REALTIME_EVENTS.BOOKING_UPDATED, bookingId, {
      apartment_id: booking.apartment_id,
      customer_id: booking.customer_id,
    });

    return {
      success: true,
      booking_id: bookingId,
      hold_expires_at: newHoldExpiresAt,
      message: `Đã gia hạn giữ chỗ thêm ${EXTENDED_HOLD_MINUTES} phút.`,
    };
  }

  /**
   * 8. CHECK-IN VÀ CHECK-OUT
   */
  async checkIn(bookingId: number, staff: CurrentStaff) {
    this.checkPermission(staff, Permission.CHECKIN_CHECKOUT);
    const [booking] = await this.dataSource.query(`SELECT * FROM BOOKINGS WHERE id = ?`, [bookingId]);
    if (!booking) throw new NotFoundException(`Không tìm thấy đơn #${bookingId}`);
    this.enforceBranchAccess(staff, booking.apartment_id);

    const guests = await this.dataSource.query(
      `SELECT id, full_name, date_of_birth, age_at_checkin, doc_type, doc_number, birth_cert_verified
       FROM booking_guests WHERE bookings_id = ? ORDER BY id ASC`,
      [bookingId]
    );
    if (!guests.length) {
      throw new BadRequestException('Đơn chưa có thông tin người ở. Vui lòng điền đầy đủ thông tin khách trước khi Check-in.');
    }

    const guestErrors: Array<{ guest_id: number; index: number; name: string; message: string }> = [];
    const docCheckInputs: Array<{ index: number; name: string; docNumber?: string | null; age?: number | null }> = [];

    for (let idx = 0; idx < guests.length; idx++) {
      const g = guests[idx];
      const name = String(g.full_name || '').trim() || `Khách #${idx + 1}`;
      const age = g.age_at_checkin ?? calculateAgeAtCheckIn(g.date_of_birth, booking.booked_start_time);
      if (!String(g.full_name || '').trim()) {
        guestErrors.push({ guest_id: g.id, index: idx + 1, name, message: `${name}: Thiếu họ và tên.` });
      }
      if (!g.date_of_birth) {
        guestErrors.push({ guest_id: g.id, index: idx + 1, name, message: `${name}: Thiếu ngày sinh.` });
      }
      const isChildVerified = age !== null && age < 15 && Number(g.birth_cert_verified) === 1;
      if (!isChildVerified) {
        docCheckInputs.push({ index: idx, name, docNumber: g.doc_number, age });
      }
    }

    const docErrors = validateGuestDocumentsUnique(docCheckInputs, true, booking.source === BookingSource.ADMIN);
    for (const de of docErrors) {
      const g = guests[de.index];
      guestErrors.push({
        guest_id: g.id,
        index: de.index + 1,
        name: String(g.full_name || '').trim() || `Khách #${de.index + 1}`,
        message: de.message,
      });
    }

    if (guestErrors.length > 0) {
      throw new BadRequestException({
        message: guestErrors.map((e) => e.message).join(' | '),
        guest_errors: guestErrors,
      });
    }

    const checkInTime = new Date();
    await this.dataSource.transaction('READ COMMITTED', async m => {
      const [current] = await m.query('SELECT * FROM bookings WHERE id=? FOR UPDATE',[bookingId]);
      if (!current || current.booking_status !== 'confirmed') throw new ConflictException('Chỉ nhận phòng cho đơn đã xác nhận.');
      this.enforceBranchAccess(staff,current.apartment_id);
      if((await m.query(`SELECT b.id FROM bookings b WHERE b.id=? AND ${hasPendingCase}`,[bookingId])).length)
        throw new ConflictException('Đơn chờ xử lý bảo trì. Hãy đổi phòng trước khi nhận khách.');
      const end = new Date(current.booked_end_time);
      if (end <= checkInTime) throw new ConflictException('Đơn đã quá giờ trả dự kiến.');
      const lines = await m.query('SELECT * FROM booking_rooms WHERE bookings_id=? ORDER BY id FOR UPDATE',[bookingId]);
      if (!lines.length || lines.some(l => !l.room_id) || new Set(lines.map(l => l.room_id)).size !== lines.length) {
        throw new ConflictException('Gán đủ phòng cụ thể cho đơn trước khi nhận phòng.');
      }
      const rooms = await m.query('SELECT * FROM rooms WHERE room_id IN (?) ORDER BY room_id FOR UPDATE',[lines.map(l=>l.room_id)]);
      for (const line of lines) {
        const room = rooms.find(r=>r.room_id===line.room_id);
        if (!room || room.room_type_id!==line.room_types_id) throw new ConflictException('Phòng đã gán không còn đúng hạng của đơn.');
        await this.verifyArrivalRoom(m,room,current,checkInTime,end,true);
        await m.query('INSERT INTO booking_room_assignments(booking_room_id,room_id,started_at,staff_id,reason) VALUES(?,?,?,?,?)',
          [line.id,line.room_id,checkInTime,staff.id,'Nhận phòng tại quầy']);
      }
      await m.query("UPDATE bookings SET booking_status='checked_in',check_in_actual=?,updated_at=NOW() WHERE id=?",[checkInTime,bookingId]);
      await m.query('INSERT INTO audit_logs(actor,action,entity_type,entity_id,new_value) VALUES(?,?,?,?,?)',
        [staff.full_name,'TRANSITION_CONFIRMED_TO_CHECKED_IN','BOOKINGS',bookingId,JSON.stringify({check_in_actual:checkInTime})]);
    });
    this.realtimeSyncService.emitPostCommit(REALTIME_EVENTS.BOOKING_UPDATED,bookingId,{apartment_id:booking.apartment_id,customer_id:booking.customer_id});
    this.dateCountsCache.clear();

    return { success: true, booking_id: bookingId, check_in_actual: checkInTime };
  }

  async toggleGuestBirthCert(
    bookingId: number,
    guestId: number,
    verified: boolean,
    staff: CurrentStaff,
  ) {
    this.checkPermission(staff, Permission.CHECKIN_CHECKOUT);
    const [guest] = await this.dataSource.query(
      `SELECT id, bookings_id FROM booking_guests WHERE id = ? AND bookings_id = ?`,
      [guestId, bookingId],
    );
    if (!guest) {
      throw new NotFoundException('Không tìm thấy khách lưu trú trong đơn.');
    }
    await this.dataSource.query(
      `UPDATE booking_guests
       SET birth_cert_verified = ?,
           id_status = ?,
           status = ?,
           updated_at = NOW()
       WHERE id = ?`,
      [
        verified ? 1 : 0,
        verified ? 'birth_cert_verified' : 'missing',
        verified ? GuestSlotStatus.MANUAL_CHILD : GuestSlotStatus.EMPTY,
        guestId,
      ],
    );
    return { success: true, guest_id: guestId, birth_cert_verified: Boolean(verified) };
  }

  async checkOut(
    bookingId: number,
    staff: CurrentStaff,
    dto?: { compensation_amount?: number; compensation_reason?: string; payment_method?: 'counter_cash' | 'bank_transfer' | 'wallet' },
  ) {
    this.checkPermission(staff, Permission.CHECKIN_CHECKOUT);
    const [booking] = await this.dataSource.query(`SELECT * FROM BOOKINGS WHERE id = ?`, [bookingId]);
    if (!booking) throw new NotFoundException(`Không tìm thấy đơn #${bookingId}`);
    this.enforceBranchAccess(staff, booking.apartment_id);
    if (booking.booking_type === 'hourly') throw new BadRequestException('Dùng nút quyết toán theo giờ.');

    const compensationAmount = Math.max(0, Number(dto?.compensation_amount || 0));
    const compensationReason = String(dto?.compensation_reason || '').trim();
    if (compensationAmount > 0 && !compensationReason) {
      throw new BadRequestException('Vui lòng nhập lý do đền bù khi có phụ thu đền bù.');
    }

    const paymentMethod = dto?.payment_method || 'counter_cash';
    if (!['counter_cash', 'bank_transfer', 'wallet'].includes(paymentMethod)) {
      throw new BadRequestException('Phương thức thanh toán không hợp lệ.');
    }

    const [payments, transactions, refunds] = await Promise.all([
      this.dataSource.getRepository(PaymentEntity).findBy({ booking_id: bookingId }),
      this.dataSource.getRepository(TransactionEntity).findBy({ booking_id: bookingId }),
      this.dataSource.getRepository(RefundEntity).findBy({ booking_id: bookingId }),
    ]);
    const netPaid = customerNetPaid(payments, transactions, refunds);
    const baseTotal = Number(booking.total_price || 0);
    const finalTotal = baseTotal + compensationAmount;
    const remainingToCollect = Math.max(0, finalTotal - netPaid);
    const refundDue = Math.max(0, netPaid - finalTotal);

    if (remainingToCollect > 0 && paymentMethod === 'wallet') {
      if (!booking.customer_id) {
        throw new BadRequestException('Đơn không gắn tài khoản khách hàng, không thể trừ ví thành viên.');
      }
      const [cust] = await this.dataSource.query(
        `SELECT COALESCE(wallet_balance, 0) AS wallet_balance FROM customer WHERE customer_id = ? LIMIT 1`,
        [booking.customer_id],
      );
      if (Number(cust?.wallet_balance || 0) < remainingToCollect) {
        throw new BadRequestException('Số dư ví khách hàng không đủ để thanh toán phần còn lại.');
      }
    }

    const checkOutTime = new Date();
    let existingCheckoutData: any = {};
    if (booking.checkout_data) {
      try {
        existingCheckoutData = typeof booking.checkout_data === 'string' ? JSON.parse(booking.checkout_data) : booking.checkout_data;
      } catch {
        existingCheckoutData = {};
      }
    }
    const nextCheckoutData = {
      ...existingCheckoutData,
      checkout_settlement: {
        base_total: baseTotal,
        compensation_amount: compensationAmount,
        compensation_reason: compensationReason || null,
        final_total: finalTotal,
        paid_before_checkout: netPaid,
        collected_at_checkout: remainingToCollect,
        refunded_to_wallet: refundDue,
        payment_method: remainingToCollect > 0 ? paymentMethod : null,
        settled_at: checkOutTime.toISOString(),
      },
    };

    await this.dataSource.transaction(async manager => {
      const [current] = await manager.query('SELECT booking_status FROM bookings WHERE id=? FOR UPDATE',[bookingId]);
      if (current?.booking_status !== 'checked_in') throw new ConflictException('Đơn không còn ở trạng thái đang lưu trú.');
      // 1. Ghi check_out_actual, total_price mới & checkout_data
      await manager.query(
        `UPDATE BOOKINGS SET booking_status='checked_out', check_out_actual = ?, total_price = ?, checkout_data = ?, updated_at = NOW() WHERE id = ?`,
        [checkOutTime, finalTotal, JSON.stringify(nextCheckoutData), bookingId],
      );
      await manager.query(`UPDATE booking_room_assignments a JOIN booking_rooms d ON d.id=a.booking_room_id
        SET a.ended_at=? WHERE a.ended_at IS NULL AND d.bookings_id=?`,[checkOutTime,bookingId]);
      await manager.query('INSERT INTO audit_logs(actor,action,entity_type,entity_id,new_value) VALUES(?,?,?,?,?)',
        [staff.full_name,'TRANSITION_CHECKED_IN_TO_CHECKED_OUT','BOOKINGS',bookingId,JSON.stringify(nextCheckoutData.checkout_settlement)]);

      // 2. Thu hồi lock_pin
      await manager.query(`UPDATE lock_pin SET status = 'revoked' WHERE booking_id = ?`, [bookingId]);

      // 3. Xóa ảnh CCCD theo chính sách lưu trữ (ghi doc_deleted_at)
      await manager.query(
        `UPDATE booking_guests SET doc_deleted_at = NOW() WHERE bookings_id = ?`,
        [bookingId],
      );

      await markCheckoutRoomsDirty(manager, bookingId);

      // 5. Quyết toán tài chính lúc check-out
      if (remainingToCollect > 0) {
        if (paymentMethod === 'wallet' && booking.customer_id) {
          await manager.query(
            `UPDATE customer SET wallet_balance = COALESCE(wallet_balance, 0) - ? WHERE customer_id = ?`,
            [remainingToCollect, booking.customer_id],
          );
        }
        await manager.query(
          `INSERT INTO TRANSACTION (booking_id, type, amount, payment_method, note, created_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, NOW())`,
          [
            bookingId,
            TransactionType.PAYMENT,
            remainingToCollect,
            paymentMethod,
            compensationAmount > 0
              ? `Quyết toán check-out (gồm đền bù ${compensationAmount.toLocaleString('vi-VN')}đ: ${compensationReason})`
              : 'Thanh toán phần còn lại lúc check-out',
            staff.id,
          ],
        );
      } else if (refundDue > 0 && booking.customer_id) {
        await manager.query(
          `UPDATE customer SET wallet_balance = COALESCE(wallet_balance, 0) + ? WHERE customer_id = ?`,
          [refundDue, booking.customer_id],
        );
        await manager.query(
          `INSERT INTO TRANSACTION (booking_id, type, amount, payment_method, note, created_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, NOW())`,
          [bookingId, TransactionType.REFUND, refundDue, 'wallet', 'Hoàn tiền chênh lệch giảm phòng vào ví thành viên khi check-out', staff.id],
        );
      }
    });

    this.dateCountsCache.clear();
    this.realtimeSyncService.emitPostCommit(REALTIME_EVENTS.BOOKING_UPDATED, bookingId, {
      apartment_id: booking.apartment_id,
      customer_id: booking.customer_id,
    });
    this.realtimeSyncService.emitPostCommit(REALTIME_EVENTS.AVAILABILITY_CHANGED, booking.apartment_id, {
      apartment_id: booking.apartment_id,
    });

    return {
      success: true,
      booking_id: bookingId,
      check_out_actual: checkOutTime,
      final_total: finalTotal,
      collected_at_checkout: remainingToCollect,
      refunded_to_wallet: refundDue,
    };
  }

  /**
   * 9. BACKGROUND CRON JOB: QUÉT ĐƠN QUÁ HẠN GIỮ CHỖ (Idempotent 1 phút)
   */
  async expireOverdueHolds() {
    const overdueBookings = await this.dataSource.query(
      `SELECT id, apartment_id, customer_id FROM BOOKINGS
       WHERE booking_status IN ('draft', 'pending_payment')
         AND hold_expires_at IS NOT NULL
         AND hold_expires_at <= NOW()`
    );

    const reason = 'Hết hạn giữ chỗ 30 phút mà chưa thanh toán';
    let cancelledCount = 0;
    for (const b of overdueBookings) {
      try {
        await this.stateMachineService.transitionStatus(b.id, BookingStatus.CANCELLED, 'cron_job_auto_expire', {
          actionReason: reason,
        });
        await this.dataSource.query(
          `UPDATE BOOKINGS SET cancel_reason = ?, cancelled_at = NOW(), cancelled_by = NULL,
                  hold_expires_at = NULL, updated_at = NOW()
            WHERE id = ? AND booking_status = 'cancelled'`,
          [reason, b.id],
        );
        cancelledCount++;
      } catch (err: any) {
        this.logger.error(`Lỗi khi hủy đơn quá hạn #${b.id}: ${err.message}`);
      }
    }

    if (cancelledCount > 0) {
      this.logger.log(`Cron job quét hoàn tất: Đã chuyển ${cancelledCount} đơn giữ chỗ quá hạn sang 'cancelled'.`);
    }

    return { cancelled_count: cancelledCount, expired_count: 0 };
  }

  /**
   * 10. REALTIME ALERTS CHO ADMIN / MANAGER
   * - Có đơn pending_payment mới
   * - Đơn giữ chỗ sắp hết hạn (< 5 phút)
   * - Hết phòng để gán tự động
   */
  async getRealtimeAlerts(staff: CurrentStaff) {
    const scopedApartmentId = this.enforceBranchAccess(staff);
    const aptFilter = scopedApartmentId ? `AND apartment_id = ${scopedApartmentId}` : '';

    // 1. Đơn pending mới (< 10 phút)
    const newPending = await this.dataSource.query(
      `SELECT id, booking_code, apartment_id, total_price, created_at
       FROM BOOKINGS
       WHERE booking_status = 'pending_payment'
         AND created_at >= DATE_SUB(NOW(), INTERVAL 10 MINUTE)
         ${aptFilter}
       ORDER BY created_at DESC LIMIT 5`
    );

    // 2. Đơn giữ chỗ sắp hết hạn (< 5 phút)
    const nearExpiry = await this.dataSource.query(
      `SELECT id, booking_code, apartment_id, hold_expires_at,
              TIMESTAMPDIFF(SECOND, NOW(), hold_expires_at) AS remaining_seconds
       FROM BOOKINGS
       WHERE booking_status = 'pending_payment'
         AND hold_expires_at > NOW()
         AND hold_expires_at <= DATE_SUB(NOW(), INTERVAL -5 MINUTE)
         ${aptFilter}
       ORDER BY hold_expires_at ASC LIMIT 5`
    );

    return {
      new_pending_bookings: newPending,
      near_expiry_holds: nearExpiry,
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * 11. HÀNG ĐỢI DUYỆT GIẤY TỜ (Verification Queue)
   */
  async getVerificationQueue() {
    const guests = await this.dataSource.query(
      `SELECT bg.*, b.booking_code, b.apartment_id, apt.name AS apartment_name
       FROM booking_guests bg
       JOIN BOOKINGS b ON bg.bookings_id = b.id
       LEFT JOIN APARTMENT apt ON b.apartment_id = apt.id
       WHERE bg.status IN ('ocr_done', 'ocr_low_confidence', 'uploading')
          OR b.verification_status = 'manual_review'
       ORDER BY bg.created_at ASC`
    );

    return guests.map((g: any) => ({
      ...g,
      doc_number_masked: maskDocumentNumber(g.doc_number),
    }));
  }

  async reviewGuestDocument(
    bookingId: number,
    guestId: number,
    decision: 'passed' | 'rejected',
    reviewedBy: string,
    notes?: string,
    correctedData?: { name?: string; date_of_birth?: string; doc_number?: string }
  ) {
    const newStatus = decision === 'passed' ? GuestSlotStatus.CONFIRMED : GuestSlotStatus.EMPTY;

    await this.dataSource.query(
      `UPDATE booking_guests 
       SET status = ?, 
           full_name = COALESCE(?, full_name),
           date_of_birth = COALESCE(?, date_of_birth),
           doc_number = COALESCE(?, doc_number),
           updated_at = NOW()
       WHERE id = ? AND bookings_id = ?`,
      [
        newStatus,
        correctedData?.name || null,
        correctedData?.date_of_birth || null,
        correctedData?.doc_number || null,
        guestId,
        bookingId,
      ]
    );

    const verificationStatus = decision === 'passed' ? 'passed' : 'rejected';
    await this.dataSource.query(
      `UPDATE BOOKINGS SET verification_status = ?, reviewed_at = NOW() WHERE id = ?`,
      [verificationStatus, bookingId]
    );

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

  async getUnmaskedGuestDoc(guestId: number, actor: string) {
    const [guest] = await this.dataSource.query(
      `SELECT bg.id, bg.bookings_id, bg.full_name, bg.doc_type, bg.doc_number, bg.status, b.apartment_id
       FROM booking_guests bg
       JOIN BOOKINGS b ON bg.bookings_id = b.id
       WHERE bg.id = ?`,
      [guestId]
    );

    if (!guest) {
      throw new NotFoundException(`Không tìm thấy hồ sơ người ở #${guestId}`);
    }

    // Ghi nhật ký kiểm toán hành vi xem số CCCD đầy đủ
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

  /**
   * Helper: Tính số phòng trống khả dụng của loại phòng trong khoảng ngày
   */
  private async countAvailableRooms(
    roomTypeId: number,
    checkIn: string,
    checkOut: string,
    excludeBookingId?: number
  ): Promise<number> {
    const inventory = new RoomInventoryService(this.dataSource);
    const date = (s:string) => new Date(s.replace(' ','T') + '+07:00');
    return (await inventory.available([roomTypeId],date(checkIn),date(checkOut),undefined,excludeBookingId)).length;
  }
  private async savedPriceSummary(booking:any){
    const [payments,transactions,refunds,services]=await Promise.all([
      this.dataSource.getRepository(PaymentEntity).findBy({booking_id:booking.id}),
      this.dataSource.getRepository(TransactionEntity).findBy({booking_id:booking.id}),
      this.dataSource.getRepository(RefundEntity).findBy({booking_id:booking.id}),
      this.dataSource.query(
        `SELECT bs.id, bs.service_id, s.name AS service_name, bs.quantity, bs.unit_price, bs.total_price, bs.note, bs.created_at
         FROM booking_services bs
         LEFT JOIN services s ON bs.service_id = s.id
         WHERE bs.booking_id = ?
         ORDER BY bs.id ASC`,
        [booking.id],
      ),
    ]);
    booking.services = services || [];
    booking.services_total = (services || []).reduce((sum: number, s: any) => sum + Number(s.total_price || 0), 0);
    booking.total_amount=Number(booking.total_price||0);
    booking.paid_amount=customerNetPaid(payments,transactions,refunds);
    booking.remaining_amount=Math.max(0,booking.total_amount-booking.paid_amount);
    booking.refund_due_amount=Math.max(0,booking.paid_amount-booking.total_amount);
    booking.customer_wallet_balance=Number(booking.customer_wallet_balance||0);
    if (typeof booking.checkout_data === 'string') {
      try { booking.checkout_data = JSON.parse(booking.checkout_data); } catch { booking.checkout_data = null; }
    }
    const compAmount = Number(booking.checkout_data?.checkout_settlement?.compensation_amount || 0);
    booking.compensation_amount = compAmount;
    booking.compensation_reason = booking.checkout_data?.checkout_settlement?.compensation_reason || null;
    booking.room_bill_total = Math.max(0, booking.total_amount - booking.services_total - compAmount);

    // Phân tách thanh toán ban đầu vs các khoản thanh toán bổ sung lúc sau (sửa đơn / dịch vụ / đền bù check-out)
    const isLaterNote = (note: string) =>
      /sửa đơn|chênh lệch|check-out|đền bù|quyết toán|dịch vụ/i.test(String(note || ''));
    const paidTxs = (transactions || []).filter((t: any) => String(t.type).toLowerCase() === 'payment');
    let initialPaid = (payments || [])
      .filter((p: any) => String(p.status).toLowerCase() === 'paid')
      .reduce((sum: number, p: any) => sum + Number(p.amount || 0), 0);
    let laterPaid = 0;
    const laterPaymentsList: Array<{ amount: number; method: string; note: string; created_at: any }> = [];

    for (const tx of paidTxs) {
      const amt = Number(tx.amount || 0);
      if (isLaterNote(tx.note) || (initialPaid > 0 && paidTxs.indexOf(tx) > 0)) {
        laterPaid += amt;
        laterPaymentsList.push({
          amount: amt,
          method: tx.payment_method,
          note: tx.note || 'Thanh toán bổ sung',
          created_at: tx.created_at,
        });
      } else {
        initialPaid += amt;
      }
    }
    booking.initial_paid_amount = initialPaid;
    booking.later_paid_amount = laterPaid;
    booking.later_payments = laterPaymentsList;
    booking.rooms=(booking.booking_rooms||[]).map(r=>{let snapshot=r.pricing_snapshot;if(typeof snapshot==='string'){try{snapshot=JSON.parse(snapshot);}catch{snapshot=null;}}return {...r,pricing_snapshot:snapshot};});
  }

}
