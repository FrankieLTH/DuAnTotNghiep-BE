import { markCheckoutRoomsDirty } from '../rooms/checkout-housekeeping';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { computeStayWindow, STAY_TYPE_FACTORS } from '@shared/stay-window';
import { counterCheckout, ROOM_REMINDER_MINUTES, hourlyCharge } from '@shared/front-desk';
import { getVietnamDateString, validateGuestDocumentsUnique } from '@shared/index';
import { isBangkokDateOnly } from '../../common/utils/bangkok-date';
import { StaffContext } from '../../common/config/permissions.config';
import { RoomInventoryService } from '../rooms/room-inventory.service';
import { RealtimeSyncService } from './realtime-sync.service';

function departure(value: unknown, start: Date) {
  const end = counterCheckout(value);
  if (!end) throw new BadRequestException('Vui lòng nhập đủ ngày và giờ trả phòng hợp lệ.');
  if (end <= start || +end <= Date.now())
    throw new BadRequestException('Giờ trả phải sau giờ nhận phòng và thời điểm hiện tại.');
  return end;
}

@Injectable()
export class FrontDeskService {
  private readonly inventory: RoomInventoryService;

  constructor(
    private readonly db: DataSource,
    private readonly realtime: RealtimeSyncService,
  ) {
    this.inventory = new RoomInventoryService(db);
  }

  private checkBranch(branch: number, staff: StaffContext) {
    if (staff.role !== 'admin' && staff.apartmentId !== branch) throw new ForbiddenException();
  }

  async arrivalWarnings(branch: number, staff: StaffContext) {
    this.checkBranch(branch, staff);
    // Use the database clock for both the threshold and overdue state.
    return this.db.query(
      `
      WITH assigned AS (
        SELECT b.id,b.booking_code,b.booking_status,b.booked_start_time,b.check_in_actual,
          IF(d.id IS NULL,b.room_id,d.room_id) AS room_id
        FROM bookings b LEFT JOIN booking_rooms d ON d.bookings_id=b.id
        WHERE b.apartment_id=? AND (b.booking_status='checked_in' OR
          (b.booking_status='confirmed' AND b.booked_start_time<=DATE_ADD(NOW(),INTERVAL ? MINUTE)))
      ), conflicts AS (
        SELECT n.id,n.booking_code,n.booked_start_time AS start_at,r.room_id,r.room_number,
          n.booked_start_time<=NOW() AS overdue,
          ROW_NUMBER() OVER (PARTITION BY r.room_id ORDER BY n.booked_start_time,n.id) AS priority
        FROM rooms r JOIN assigned n ON n.room_id=r.room_id AND n.booking_status='confirmed'
        WHERE r.apartment_id=?
          AND EXISTS(SELECT 1 FROM assigned c WHERE c.room_id=r.room_id AND c.booking_status='checked_in'
            AND COALESCE(c.check_in_actual,c.booked_start_time)<=n.booked_start_time)
      )
      SELECT id,booking_code,start_at,room_id,room_number,overdue
      FROM conflicts WHERE priority=1 ORDER BY start_at,room_id
    `,
      [branch, ROOM_REMINDER_MINUTES, branch],
    );
  }

  async offers(branch: number, input: any, staff: StaffContext) {
    this.checkBranch(branch, staff);
    const { kind, from, to, adults, children } = input;
    if (
      !['hourly', 'overnight', 'daily', 'extended'].includes(kind) ||
      !Number.isSafeInteger(adults) ||
      adults < 1 ||
      !Number.isSafeInteger(children) ||
      children < 0
    ) {
      throw new BadRequestException('Kiểm tra loại lưu trú và số khách.');
    }
    const now = new Date();
    if (
      kind !== 'hourly' &&
      (!isBangkokDateOnly(from) ||
        !isBangkokDateOnly(to) ||
        from < getVietnamDateString() ||
        (kind === 'daily' ? to !== from : to <= from))
    ) {
      throw new BadRequestException('Kiểm tra ngày nhận và trả phòng.');
    }
    const window = kind === 'hourly' ? null : computeStayWindow(from, to, kind);
    const start = window ? new Date(window.startAt + '+07:00') : now;
    const end = departure(input.check_out, start);
    if (window && input.check_out.slice(0, 10) !== to)
      throw new BadRequestException('Ngày trả phòng không khớp.');
    const types = await this.db.query('SELECT id FROM room_types WHERE apartment_id=? AND is_active=1', [
      branch,
    ]);
    const units = await this.inventory.available(
      types.map((t) => t.id),
      start,
      end,
      undefined,
      0,
      branch,
    );
    return units
      .filter(
        ({ type }) =>
          type.max_occupancy >= adults &&
          (type.child_capacity || 0) >= children &&
          Number(type.base_price) > 0,
      )
      .map(({ room, type }) => ({
        room_id: room.id,
        room_number: room.room_number,
        room_type_id: type.id,
        grade: type.name,
        price: window
          ? Math.round(Number(type.base_price) * window.priceFactor * Math.ceil((+end - +start) / 86400000))
          : hourlyCharge(Math.round(Number(type.base_price) * STAY_TYPE_FACTORS.overnight.factor), now, now)
              .total,
      }));
  }

  async startHourly(branch: number, input: any, staff: StaffContext) {
    this.checkBranch(branch, staff);
    const { room_id, room_type_id, request_id, guests, children } = input;
    if (
      !Number.isSafeInteger(room_id) ||
      room_id < 1 ||
      !Number.isSafeInteger(room_type_id) ||
      room_type_id < 1 ||
      typeof request_id !== 'string' ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(request_id) ||
      !Array.isArray(guests) ||
      !guests.length ||
      guests.length > 20 ||
      !Number.isSafeInteger(children) ||
      children < 0 ||
      children >= guests.length ||
      guests.some(
        (g) =>
          !g ||
          typeof g.name !== 'string' ||
          !g.name.trim() ||
          g.name.length > 255 ||
          !isBangkokDateOnly(g.dob) ||
          g.dob > getVietnamDateString() ||
          typeof g.document !== 'string',
      )
    ) {
      throw new BadRequestException('Kiểm tra phòng và thông tin tất cả khách lưu trú.');
    }
    const errors = validateGuestDocumentsUnique(
      guests.map((g, i) => ({
        index: i,
        name: g.name,
        docNumber: g.document.trim(),
      })),
      true, true,
    );
    if (errors.length) throw new BadRequestException(errors.map((e) => e.message).join(' '));

    const result = await this.db.transaction('READ COMMITTED', async (m) => {
      const [type] = await m.query(
        'SELECT id FROM room_type_links WHERE id=? AND apartment_id=? FOR UPDATE',
        [room_type_id, branch],
      );
      if (!type) throw new NotFoundException('Hạng phòng không thuộc chi nhánh.');
      const [prior] = await m.query(
        'SELECT id,booking_code,apartment_id,created_by FROM bookings WHERE front_desk_key=?',
        [request_id],
      );
      if (prior) {
        if (prior.apartment_id !== branch || prior.created_by !== staff.staffId)
          throw new ConflictException();
        return { id: prior.id, booking_code: prior.booking_code, replayed: true };
      }
      const [locked] = await m.query(
        'SELECT room_id FROM rooms WHERE room_id=? AND apartment_id=? FOR UPDATE',
        [room_id, branch],
      );
      if (!locked) throw new NotFoundException('Phòng không thuộc chi nhánh.');
      const start = new Date();
      const end = departure(input.check_out, start);
      const available = await this.inventory.available([room_type_id], start, end, m, 0, branch);
      const unit = available.find((u) => u.room.id === room_id);
      if (
        !unit ||
        guests.length - children > unit.type.max_occupancy ||
        children > (unit.type.child_capacity || 0)
      ) {
        throw new ConflictException('Phòng không còn trống đến giờ trả đã chọn hoặc không đủ sức chứa.');
      }
      const rate = Math.round(Number(unit.type.base_price) * STAY_TYPE_FACTORS.overnight.factor);
      if (rate <= 0) throw new ConflictException('Hạng phòng chưa có giá qua đêm hợp lệ.');
      const code = 'BK-' + randomUUID().slice(0, 8).toUpperCase();
      const price = { overnight_rate: rate, first_pct: 40, following_pct: 10 };
      const booking = await m.query(
        `INSERT INTO bookings(booking_code,apartment_id,adults,children,booking_type,stay_type,
         booked_start_time,booked_end_time,start_at,end_at,check_in_actual,booking_status,source,created_by,front_desk_key,total_price,checkout_data)
         VALUES (?,?,?,?,'hourly','hourly',?,?,?,?,?,'checked_in','admin',?,?,0,?)`,
        [
          code,
          branch,
          guests.length - children,
          children,
          start,
          end,
          start,
          end,
          start,
          staff.staffId,
          request_id,
          JSON.stringify({ hourly: price }),
        ],
      );
      const line = await m.query(
        'INSERT INTO booking_rooms(bookings_id,room_types_id,room_id,adults,children,pricing_snapshot) VALUES(?,?,?,?,?,?)',
        [booking.insertId, room_type_id, room_id, guests.length - children, children, JSON.stringify(price)],
      );
      for (const [index, g] of guests.entries()) {
        await m.query(
          `INSERT INTO booking_guests(bookings_id,guest_type,full_name,date_of_birth,doc_type,doc_number,is_staying,status)
           VALUES(?,?,?,?,'cccd',?,1,'confirmed')`,
          [booking.insertId, index ? 'additional' : 'primary', g.name.trim(), g.dob, g.document.trim()],
        );
      }
      await m.query(
        'INSERT INTO booking_room_assignments(booking_room_id,room_id,started_at,staff_id,reason) VALUES(?,?,?,?,?)',
        [line.insertId, room_id, start, staff.staffId, 'Giao phòng theo giờ'],
      );
      await m.query(
        'INSERT INTO audit_logs(actor,action,entity_type,entity_id,new_value) VALUES(?,?,?,?,?)',
        [
          staff.actor,
          'START_HOURLY_STAY',
          'BOOKINGS',
          booking.insertId,
          JSON.stringify({ room_id, booking_code: code }),
        ],
      );
      return { id: booking.insertId, booking_code: code, replayed: false };
    });
    if (!result.replayed)
      this.realtime.emitPostCommit('booking.updated', result.id, { apartment_id: branch });
    return result;
  }

  private bill(booking: any, departure: Date) {
    if (
      booking.booking_type !== 'hourly' ||
      booking.booking_status !== 'checked_in' ||
      !booking.check_in_actual
    ) {
      throw new ConflictException('Đơn không còn ở trạng thái lưu trú theo giờ.');
    }
    return hourlyCharge(
      Number(booking.checkout_data?.hourly?.overnight_rate),
      new Date(booking.check_in_actual),
      departure,
    );
  }

  async quoteCheckout(id: number, staff: StaffContext) {
    const [booking] = await this.db.query('SELECT * FROM bookings WHERE id=?', [id]);
    if (!booking) throw new NotFoundException();
    this.checkBranch(booking.apartment_id, staff);
    const departure = new Date();
    return { ...this.bill(booking, departure), started_at: booking.check_in_actual, departure };
  }

  async finishHourly(id: number, input: any, staff: StaffContext) {
    const { expected_total, method } = input;
    if (
      !Number.isSafeInteger(expected_total) ||
      expected_total <= 0 ||
      !['counter_cash', 'bank_transfer'].includes(method)
    ) {
      throw new BadRequestException('Xác nhận số tiền và phương thức thu tại quầy.');
    }
    const result = await this.db.transaction('READ COMMITTED', async (m) => {
      const [booking] = await m.query('SELECT * FROM bookings WHERE id=? FOR UPDATE', [id]);
      if (!booking) throw new NotFoundException();
      this.checkBranch(booking.apartment_id, staff);
      const previous = booking.checkout_data?.checkout_settlement;
      if (
        booking.booking_type === 'hourly' &&
        booking.booking_status === 'checked_out' &&
        previous?.final_total === expected_total &&
        previous?.payment_method === method
      ) {
        return { ...previous, replayed: true, branch: booking.apartment_id };
      }
      const departure = new Date();
      const bill = this.bill(booking, departure);
      if (bill.total !== expected_total)
        throw new ConflictException('Số giờ tính tiền đã thay đổi. Vui lòng lấy lại báo giá.');
      const settlement = {
        hours: bill.hours,
        final_total: bill.total,
        payment_method: method,
        settled_at: departure,
      };
      await m.query(
        "UPDATE bookings SET booking_status='checked_out', check_out_actual=?,total_price=?,checkout_data=? WHERE id=?",
        [
          departure,
          bill.total,
          JSON.stringify({ ...booking.checkout_data, checkout_settlement: settlement }),
          id,
        ],
      );
      await m.query(
        `UPDATE booking_room_assignments a JOIN booking_rooms d ON d.id=a.booking_room_id
        SET a.ended_at=? WHERE a.ended_at IS NULL AND d.bookings_id=?`,
        [departure, id],
      );
      await m.query('UPDATE booking_rooms SET unit_price=? WHERE bookings_id=?', [bill.total, id]);
      await markCheckoutRoomsDirty(m, id);
      await m.query("UPDATE lock_pin SET status='revoked' WHERE booking_id=?", [id]);
      await m.query('UPDATE booking_guests SET doc_deleted_at=NOW() WHERE bookings_id=?', [id]);
      await m.query(
        "INSERT INTO `transaction`(booking_id,type,amount,payment_method,transaction_code,note,created_by) VALUES (?,'payment',?,?,?,?,?)",
        [id, bill.total, method, 'HOURLY_CHECKOUT:' + id, 'Quyết toán lưu trú theo giờ', staff.staffId],
      );
      await m.query(
        'INSERT INTO audit_logs(actor,action,entity_type,entity_id,new_value) VALUES(?,?,?,?,?)',
        [staff.actor, 'CHECK_OUT_HOURLY_STAY', 'BOOKINGS', id, JSON.stringify(settlement)],
      );
      return { ...settlement, replayed: false, branch: booking.apartment_id };
    });
    if (!result.replayed) {
      this.realtime.emitPostCommit('booking.updated', id, { apartment_id: result.branch });
      this.realtime.emitPostCommit('availability.changed', result.branch, { apartment_id: result.branch });
    }
    return result;
  }
}
