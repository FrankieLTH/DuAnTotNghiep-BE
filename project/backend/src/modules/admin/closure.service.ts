import { pendingCase } from './maintenance-cases';
import { PinDeliveryService } from '../locks/pin-delivery.service';
import { isEmail } from 'class-validator';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { createHash, randomBytes } from 'crypto';
import { compare } from 'bcrypt';
import { DataSource, EntityManager } from 'typeorm';
import { StaffContext } from '../../common/config/permissions.config';
import { bangkokDateString, isBangkokDateOnly } from '../../common/utils/bangkok-date';
import { CustomerMailService } from '../customer/customer-mail.service';
import { customerNetPaid } from '../customer/customer-finance';
import {
  applyFloors,
  FloorInput,
  validateFloorDefault,
  liveStay,
  protectInventory,
  record,
} from './property.service';

interface Closure {
  room_id?: number;
  room_ids?: number[];
  floors?: FloorInput[];
  inventory?: { id: number; floor: number; number: string }[];
  rooms_per_floor?: number;
  start: string;
  end?: string;
  reason: string;
  token?: string;
  password?: string;
  report_care?: boolean;
}

export async function creditClosure(
  m: EntityManager,
  booking: any,
  amount: number,
  key: string,
  reason: string,
  staffId?: number,
) {
  if (!amount) return;
  const result = await m.query('UPDATE customer SET wallet_balance=wallet_balance+? WHERE customer_id=?', [
    amount,
    booking.customer_id,
  ]);
  if (result.affectedRows !== 1) throw new ConflictException('Không xác định được ví nhận tiền.');
  await m.query(
    `INSERT INTO refunds(booking_id,refund_amount,refund_percentage,status,reason) VALUES(?,?,100,'processed',?)`,
    [booking.id, amount, reason],
  );
  await m.query(
    'INSERT INTO \`transaction\` (booking_id,type,amount,payment_method,transaction_code,note,created_by) VALUES(?,?,?,?,?,?,?)',
    [booking.id, 'refund', amount, 'wallet', key, reason, staffId || null],
  );
}

@Injectable()
export class ClosureService {
  private readonly logger = new Logger(ClosureService.name);
  private sending = false;
  constructor(
    private db: DataSource,
    private mail: CustomerMailService,
    private pins: PinDeliveryService,
  ) {}

  // SMTP is intentionally outside the financial transaction. Claim each
  // delivery before sending so concurrent workers cannot send the same row.
  @Interval(30000)
  async deliver() {
    if (this.sending) return;
    this.sending = true;
    try {
      const rows = await this.db.query(
        'SELECT * FROM closure_notices WHERE sent_at IS NULL AND next_try<=NOW() ORDER BY id LIMIT 25',
      );
      for (const n of rows) {
        const claim = await this.db.query(
          `UPDATE closure_notices SET attempts=attempts+1,
          next_try=DATE_ADD(NOW(),INTERVAL LEAST(60,POW(2,LEAST(attempts,6))) MINUTE)
          WHERE id=? AND sent_at IS NULL AND next_try<=NOW()`,
          [n.id],
        );
        if (!claim.affectedRows) continue;
        if (await this.mail.send(n.recipient, n.subject, n.body)) {
          await this.db.query('UPDATE closure_notices SET sent_at=NOW() WHERE id=?', [n.id]);
        } else this.logger.warn('Email đang chờ gửi lại #' + n.id);
      }
    } catch (e) {
      this.logger.error('Chưa thể xử lý thư đóng cửa: ' + e.message);
    } finally {
      this.sending = false;
    }
  }

  @Interval(30000)
  async applyDueRetirements() {
    await this.db.transaction(async (m) => {
      const due = await m.query(`SELECT rb.id,rb.room_id,rb.created_by FROM room_blocks rb
        WHERE retirement_state='scheduled' AND from_at<=NOW() ORDER BY rb.room_id FOR UPDATE`);
      for (const row of due) {
        const [stay] = await m.query(
          `SELECT b.id FROM bookings b LEFT JOIN booking_rooms d ON d.bookings_id=b.id
          WHERE b.booking_status='checked_in' AND IF(d.id IS NULL,b.room_id,d.room_id)=? LIMIT 1 FOR UPDATE`,
          [row.room_id],
        );
        if (stay) continue;
        await m.query('UPDATE rooms SET deleted_at=NOW() WHERE room_id=? AND deleted_at IS NULL', [
          row.room_id,
        ]);
        await m.query("UPDATE room_blocks SET retirement_state='retired' WHERE id=?", [row.id]);
        await record(m, row.created_by, 'RETIRE_ROOM', 'ROOMS', row.room_id, null, { block: row.id });
      }
    });
  }

  retirementHistory(branch: number) {
    return this.db.query(
      `SELECT b.id,b.room_id,b.retirement_state,b.created_by,b.created_at,b.to_at,
      DATE_FORMAT(b.from_at,'%Y-%m-%d') effective_date,r.room_number,r.floor
      FROM room_blocks b JOIN rooms r ON r.room_id=b.room_id
      WHERE r.apartment_id=? AND b.retirement_state IS NOT NULL ORDER BY b.id DESC`,
      [branch],
    );
  }

  async restore(branch: number, block: number, staff: StaffContext) {
    if (staff.role !== 'admin') throw new ForbiddenException();
    return this.db.transaction(async (m) => {
      await m.query('SELECT id FROM apartments WHERE id=? FOR UPDATE', [branch]);
      const [entry] = await m.query(
        `SELECT b.* FROM room_blocks b JOIN rooms r ON r.room_id=b.room_id
        WHERE b.id=? AND r.apartment_id=? AND b.retirement_state IN ('scheduled','retired') FOR UPDATE`,
        [block, branch],
      );
      if (!entry) throw new ConflictException('Lịch đã thay đổi. Hãy tải lại.');
      const archived = entry.retirement_state === 'retired';
      if (archived) {
        const [total] = await m.query(
          'SELECT COUNT(*) n FROM rooms WHERE apartment_id=? AND deleted_at IS NULL',
          [branch],
        );
        if (total.n >= 500) throw new ConflictException('Khôi phục sẽ vượt 500 phòng.');
        await m.query(
          `UPDATE rooms r JOIN branch_floors f ON f.apartment_id=r.apartment_id AND f.floor=r.floor
          SET r.deleted_at=NULL,r.is_hidden=(r.hidden_direct OR f.is_hidden) WHERE r.room_id=?`,
          [entry.room_id],
        );
      }
      await m.query('UPDATE room_blocks SET to_at=NOW(),retirement_state=? WHERE id=?', [
        archived ? 'restored' : 'cancelled',
        block,
      ]);
      await record(
        m,
        staff.actor,
        archived ? 'RESTORE_ROOM' : 'CANCEL_RETIREMENT',
        'ROOMS',
        entry.room_id,
        { block },
        null,
      );
      return { success: true };
    });
  }

  async finishBlock(roomId: number, blockId: number, staff: StaffContext) {
    return this.db.transaction(async (m) => {
      const [block] = await m.query(
        `SELECT b.*,r.apartment_id FROM room_blocks b JOIN rooms r ON r.room_id=b.room_id
        WHERE b.id=? AND b.room_id=? AND b.retirement_state IS NULL AND (b.to_at IS NULL OR b.to_at>NOW()) FOR UPDATE`,
        [blockId, roomId],
      );
      if (!block) throw new NotFoundException();
      if (staff.role !== 'admin' && staff.apartmentId !== block.apartment_id) throw new ForbiddenException();
      await m.query('UPDATE room_blocks SET to_at=NOW() WHERE id=?', [blockId]);
      await record(m, staff.actor, 'END_ROOM_BLOCK', 'ROOMS', roomId, block, { ended: true });
      return { success: true, apartment_id: Number(block.apartment_id) };
    });
  }

  private async replacement(m: EntityManager, booking: any, source: any, planned: any[], excluded: number[], maintenance: boolean) {
    const [line] = await m.query(
      'SELECT id,room_types_id,pricing_snapshot FROM booking_rooms WHERE bookings_id=? AND room_id=? FOR UPDATE',
      [booking.id, source.room_id],
    );
    if (!line && booking.slots > 0)
      throw new ConflictException('Phân phòng đã thay đổi. Vui lòng kiểm tra lại đơn.');
    const type = line?.room_types_id ?? booking.room_type_id ?? source.room_type_id;
    if (!type) throw new ConflictException('Cần kiểm tra hạng phòng của đơn ' + booking.booking_code);
    const start = booking.start_at ?? booking.booked_start_time;
    const end = booking.end_at ?? booking.booked_end_time;
    const staying = booking.booking_status === 'checked_in';
    // Preserve both the booked snapshot and the currently assigned room's features.
    const snapshot = typeof line?.pricing_snapshot === 'string' ? JSON.parse(line.pricing_snapshot) : line?.pricing_snapshot;
    const original = await m.query('SELECT feature_id FROM room_feature_map WHERE room_id=? FOR UPDATE', [source.room_id]);
    const required = !maintenance ? [] : [...new Set<number>([...original.map(f => Number(f.feature_id)),
      ...(snapshot?.features ?? []).map(f => Number(f.id ?? f.feature_id ?? f))])];
    if (required.some(id => !Number.isSafeInteger(id) || id < 1)) return null;
    const candidates = await m.query(
      `SELECT r.room_id,r.room_number FROM rooms r
       WHERE r.apartment_id=? AND r.room_type_id=? AND r.room_id NOT IN (?)
       AND (? IS NULL OR r.special_features=?)
       AND (SELECT COUNT(DISTINCT fm.feature_id) FROM room_feature_map fm
         WHERE fm.room_id=r.room_id AND fm.feature_id IN (?))=?
       AND r.deleted_at IS NULL AND r.is_hidden=0 AND r.status NOT IN ('inactive','maintenance')
       AND ((?=0 AND ?>NOW()) OR (r.status='available' AND r.housekeeping='clean'))
       AND NOT EXISTS (SELECT 1 FROM room_blocks rb WHERE rb.room_id=r.room_id
          AND rb.from_at<? AND (rb.to_at IS NULL OR rb.to_at>IF(?=1,NOW(),?)))
       AND NOT EXISTS (SELECT 1 FROM bookings b LEFT JOIN booking_rooms br ON br.bookings_id=b.id
          WHERE b.apartment_id=r.apartment_id AND IF(br.id IS NULL,b.room_id,br.room_id)=r.room_id
          AND ${liveStay} AND ((COALESCE(b.start_at,b.booked_start_time)<?
          AND COALESCE(b.end_at,b.booked_end_time)>IF(?=1,NOW(),?))
          OR ((?=1 OR ?<=NOW()) AND b.booking_status='checked_in')))
       ORDER BY ABS(r.floor-?),r.room_number,r.room_id FOR UPDATE`,
      [
        source.apartment_id,
        type,
        excluded,
        maintenance && source.special_features || null, source.special_features || null,
        required.length ? required : [0], required.length,
        +staying,
        start,
        end,
        +staying,
        start,
        end,
        +staying,
        start,
        +staying,
        start,
        source.floor,
      ],
    );
    const target = candidates.find(
      (r) => !planned.some((p) => p.move?.id === r.room_id && p.start < end && p.end > start),
    );
    if (!target) return null;
    return {
      id: target.room_id,
      number: target.room_number,
      from: source.room_number,
      line: line?.id ?? null,
    };
  }

  private async moveGuest(
    m: EntityManager,
    b: any,
    item: any,
    source: any,
    staff: StaffContext,
    token: string,
  ) {
    const move = item.move;
    await m.query('DELETE FROM maintenance_cases WHERE booking_id=? AND room_id=?',[b.id,source.room_id]);
    const cause = item.retiring ? 'ngừng sử dụng phòng' : 'bảo trì';
    if (b.booking_status === 'checked_in') {
      if (move.line) {
        await m.query('UPDATE booking_room_assignments SET ended_at=NOW() WHERE open_booking_room_id=?', [
          move.line,
        ]);
        await m.query(
          'INSERT INTO booking_room_assignments(booking_room_id,room_id,started_at,staff_id,reason) VALUES(?,?,NOW(),?,?)',
          [move.line, move.id, staff.staffId, 'Chuyển phòng do ' + cause],
        );
      }
      await m.query("UPDATE rooms SET housekeeping='dirty',status='available' WHERE room_id=?", [
        source.room_id,
      ]);
      await m.query("UPDATE rooms SET status='occupied' WHERE room_id=?", [move.id]);
    }
    if (move.line) await m.query('UPDATE booking_rooms SET room_id=? WHERE id=?', [move.id, move.line]);
    await m.query('UPDATE bookings SET room_id=? WHERE id=? AND room_id=?', [move.id, b.id, source.room_id]);
    await m.query(
      "UPDATE lock_pin p JOIN locks l ON l.id=p.lock_id SET p.status='revoked' WHERE p.booking_id=? AND l.room_id=?",
      [b.id, source.room_id],
    );
    await record(
      m,
      staff.actor,
      'CHANGE_BOOKING_ROOM',
      'BOOKINGS',
      b.id,
      { room_id: source.room_id },
      { room_id: move.id, reason: cause },
    );
    const body = [
      'Kính chào Quý khách,',
      'Do ' +
        cause +
        ', đơn ' +
        b.booking_code +
        ' được chuyển từ phòng ' +
        source.room_number +
        ' sang phòng ' +
        move.number +
        ' cùng hạng, giữ nguyên giá và thời gian lưu trú.',
      'Đồi Bông Gòn xin lỗi vì sự bất tiện này.',
    ].join('\n\n');
    await m.query(
      'INSERT INTO closure_notices(event_key,booking_id,recipient,subject,body) VALUES(?,?,?,?,?)',
      [
        'MOVE-' + token + '-' + b.id + '-' + source.room_id,
        b.id,
        item.email,
        'Thông báo chuyển phòng · ' + b.booking_code,
        body,
      ],
    );
  }

  private async verifyPassword(m: EntityManager, staff: StaffContext, password?: string) {
    const [account] = await m.query('SELECT password_hash FROM staff WHERE staff_id=? AND is_blocked=0',[staff.staffId]);
    if(!account || !password || typeof password!=='string' || !(await compare(password, account.password_hash)))
      throw new ForbiddenException('Mật khẩu xác nhận không đúng.');
  }

  async careRefund(id:number,staff:StaffContext,input:{password?:string; token?:string},confirm:boolean) {
    if(staff.role!=='manager'||!staff.apartmentId) throw new ForbiddenException();
    const result=await this.db.transaction('READ COMMITTED',async m=>{
      const [b]=await m.query(`SELECT b.*,c.email,a.name,a.hotline FROM bookings b
        LEFT JOIN customer c ON c.customer_id=b.customer_id JOIN apartments a ON a.id=b.apartment_id
        WHERE b.id=? FOR UPDATE`,[id]);
      if(!b || b.apartment_id!==staff.apartmentId) throw new ForbiddenException();
      const cases=await m.query(`SELECT mc.*,DATE_FORMAT(mc.starts_on,'%Y-%m-%d') first_day,
        DATE_FORMAT(mc.ends_on,'%Y-%m-%d') last_day FROM maintenance_cases mc JOIN bookings b ON b.id=mc.booking_id
        WHERE b.id=? AND ${pendingCase} ORDER BY mc.room_id FOR UPDATE`,[id]);
      if(!cases.length) throw new ConflictException('Đơn không còn chờ xử lý bảo trì.');
      if(b.booking_status==='checked_in') throw new ConflictException('Khách đang lưu trú. Hãy đổi phòng hoặc xử lý trả phòng trực tiếp.');
      if(!b.customer_id || !isEmail(b.email)) throw new ConflictException('Cần tài khoản và email của khách để hoàn tiền.');
      const payments=await m.query('SELECT * FROM payments WHERE booking_id=? ORDER BY id FOR UPDATE',[id]);
      const ledger=await m.query('SELECT * FROM `transaction` WHERE booking_id=? ORDER BY id FOR UPDATE',[id]);
      const refunds=await m.query('SELECT * FROM refunds WHERE booking_id=? ORDER BY id FOR UPDATE',[id]);
      if(payments.some(p=>p.provider_data?.review_required)||refunds.some(r=>r.status==='approved'))
        throw new ConflictException('Cần đối soát thanh toán trước.');
      const amount=customerNetPaid(payments,ledger,refunds);
      const reserved=payments.filter(p=>p.payment_status==='pending').reduce((n,p)=>n+Number(p.provider_data?.wallet_reserved||0),0);
      const lines=await m.query('SELECT id,room_id FROM booking_rooms WHERE bookings_id=? ORDER BY id FOR UPDATE',[id]);
      const token=createHash('sha256').update(JSON.stringify([staff.staffId,id,b.booking_status,b.updated_at,b.customer_id,b.email,cases,lines,amount,reserved])).digest('hex');
      if(!confirm) return {token,amount,rooms:lines.length||1};
      if(input.token!==token) throw new ConflictException('Dữ liệu đã đổi. Vui lòng kiểm tra lại số tiền.');
      await this.verifyPassword(m,staff,input.password);
      const c=cases[0];
      await this.cancelAndCredit(m,b,{amount,reserved},staff,'Hủy theo thỏa thuận với khách do bảo trì phòng','bảo trì phòng',b,c.first_day,c.last_day,false);
      return {amount};
    });
    if(confirm) void this.deliver();
    return result;
  }

  private async cancelAndCredit(m:EntityManager,b:any,item:{amount:number;reserved:number},staff:StaffContext,
    note:string,operation:string,a:{name:string;hotline:string},start:string,end:string|null,retiring:boolean) {
        await m.query('DELETE FROM maintenance_cases WHERE booking_id=?',[b.id]);
        const key = 'CLOSURE-' + b.id;
        if (item.reserved) {
          const released = await m.query(
            'UPDATE customer SET wallet_reserved=wallet_reserved-? WHERE customer_id=? AND wallet_reserved>=?',
            [item.reserved, b.customer_id, item.reserved],
          );
          if (!released.affectedRows) throw new ConflictException('Cần đối soát tiền giữ trong ví.');
        }
        await m.query(
          `UPDATE payments SET provider_data=JSON_SET(COALESCE(provider_data,JSON_OBJECT()),'$.wallet_reserved',0),
          payment_status=IF(payment_status='pending','failed','refunded') WHERE booking_id=? AND payment_status IN ('paid','pending','partially_refunded')`,
          [b.id],
        );
        await m.query(
          `UPDATE refunds SET status='rejected',reason=? WHERE booking_id=? AND status='requested'`,
          [retiring ? 'Hoàn do ngừng sử dụng phòng' : 'Thay bằng hoàn do cơ sở đóng cửa', b.id],
        );
        await creditClosure(m, b, item.amount, key, note, staff.staffId);
        const data = b.checkout_data || {};
        data.closure = { key, amount: item.amount, start, end };
        for (const request of data.requests || [])
          if (
            ['refund', 'cancel'].includes(request.type) &&
            ['pending', 'reviewing'].includes(request.status)
          ) {
            request.status = 'resolved';
            request.staff_reply = retiring
              ? 'Đã xử lý do ngừng sử dụng phòng.'
              : 'Đã xử lý theo chính sách cơ sở đóng cửa.';
          }
        await m.query(
          `UPDATE bookings SET booking_status='cancelled',cancelled_by=?,cancelled_at=NOW(),cancel_reason=?,
          hold_expires_at=NULL,checkout_data=? WHERE id=?`,
          [staff.staffId, note, JSON.stringify(data), b.id],
        );
        await m.query("UPDATE lock_pin SET status='revoked' WHERE booking_id=?", [b.id]);
        await record(m, staff.actor, 'CLOSURE_CANCEL', 'BOOKINGS', b.id, b.booking_status, {
          key,
          amount: item.amount,
          note,
        });
        const period = 'từ ' + start + (end ? ' đến hết ' + end : retiring ? '' : ' cho tới khi mở lại');
        const message = [
          'Kính chào Quý khách,',
          '',
          'Đồi Bông Gòn thành thật xin lỗi vì ' + operation + ' tại ' + a.name + ' ' + period + '.',
          'Chúng tôi đã hủy đơn ' +
            b.booking_code +
            (retiring
              ? ' do không còn phòng cùng hạng trong thời gian lưu trú.'
              : ' do lịch lưu trú trùng với thời gian trên.'),
          item.amount
            ? 'Đã hoàn ' +
              item.amount.toLocaleString('vi-VN') +
              'đ vào Ví hoàn tiền của tài khoản đặt phòng. Khoản hoàn này bảo đảm hoàn đủ 100% số tiền đã thanh toán, sau khi trừ các khoản đã hoàn trước đó.'
            : 'Không còn khoản thanh toán nào cần hoàn cho đơn này.',
          'Quý khách có thể kiểm tra đơn và lịch sử ví trong tài khoản. Nếu cần hỗ trợ, vui lòng liên hệ ' +
            (a.hotline || 'bộ phận chăm sóc khách hàng') +
            '.',
          '',
          'Trân trọng,',
          'Đồi Bông Gòn',
        ].join('\n');
        await m.query(
          'INSERT INTO closure_notices(event_key,booking_id,recipient,subject,body) VALUES(?,?,?,?,?)',
          [key, b.id, b.email, 'Đồi Bông Gòn xin lỗi về việc hủy đơn ' + b.booking_code, message],
        );
  }

  async schedule(branch: number, input: Closure, staff: StaffContext, apply: boolean, retiring = false) {
    const { room_id, start, reason, token } = input;
    const end = input.end || null;
    if (retiring && (staff.role !== 'admin' || !input.room_ids?.length || end))
      throw new ForbiddenException();
    const ids = input.room_ids ?? (room_id === undefined ? [] : [room_id]);
    if (
      input.room_ids !== undefined &&
      (!Array.isArray(input.room_ids) ||
        room_id !== undefined ||
        !ids.length ||
        new Set(ids).size !== ids.length ||
        ids.some((id) => !Number.isSafeInteger(id) || id < 1))
    )
      throw new BadRequestException('Danh sách phòng không hợp lệ.');
    if (staff.role !== 'admin' && (staff.role !== 'manager' || branch !== staff.apartmentId))
      throw new ForbiddenException();
    if (
      (room_id !== undefined && (!Number.isInteger(room_id) || room_id < 1)) ||
      typeof start !== 'string' ||
      !isBangkokDateOnly(start) ||
      start < bangkokDateString(new Date()) ||
      (end && (!isBangkokDateOnly(end) || end < start)) ||
      typeof reason !== 'string' ||
      !reason.trim() ||
      reason.length > 400
    )
      throw new BadRequestException('Kiểm tra ngày bắt đầu, ngày kết thúc và lý do.');
    if (apply && (typeof token !== 'string' || !/^[0-9a-f]{48}$/.test(token)))
      throw new BadRequestException('Cần xem trước khi xác nhận.');
    const moved: { id: number; room: number; status: string }[] = [];
    const result = await this.db.transaction('READ COMMITTED', async (m) => {
      const [a] = await m.query(
        `SELECT *, (closure_start IS NOT NULL AND (closure_end IS NULL OR closure_end>=CURDATE())) AS has_schedule
         FROM apartments WHERE id=? FOR UPDATE`,
        [branch],
      );
      if (!a) throw new NotFoundException();
      if (!ids.length && Number(a.has_schedule) === 1)
        throw new ConflictException(
          'Chi nhánh đã có lịch đóng. Kiểm tra và gỡ lịch cũ trước khi đặt lịch mới.',
        );
      const rooms = ids.length
        ? await m.query(
            'SELECT * FROM rooms WHERE room_id IN (?) AND apartment_id=? AND deleted_at IS NULL ORDER BY room_id FOR UPDATE',
            [ids, branch],
          )
        : [];
      if (rooms.length !== ids.length) throw new NotFoundException('Không tìm thấy phòng trong chi nhánh.');
      const room = rooms[0];
      if (retiring && input.inventory) {
        const inventory = await m.query(
          `SELECT room_id,floor,room_number FROM rooms
          WHERE apartment_id=? AND deleted_at IS NULL ORDER BY room_id FOR UPDATE`,
          [branch],
        );
        if (
          !Array.isArray(input.inventory) ||
          inventory.length !== input.inventory.length ||
          inventory.some(
            (r, i) =>
              r.room_id !== input.inventory[i]?.id ||
              r.floor !== input.inventory[i]?.floor ||
              r.room_number !== input.inventory[i]?.number,
          )
        )
          throw new ConflictException('Sơ đồ phòng đã thay đổi. Đóng và mở lại cấu trúc tầng để kiểm tra.');
      }
      if (retiring) {
        const [pending] = await m.query(
          "SELECT id FROM room_blocks WHERE room_id IN (?) AND retirement_state IN ('scheduled','retired') FOR UPDATE",
          [ids],
        );
        if (pending) throw new ConflictException('Phòng đã có lịch ngừng sử dụng.');
      }
      if (room && !retiring) {
        const [overlap] = await m.query(
          'SELECT room_id FROM room_blocks WHERE room_id IN (?) AND (to_at IS NULL OR to_at>GREATEST(?,NOW())) AND (? IS NULL OR from_at<DATE_ADD(?,INTERVAL 1 DAY)) FOR UPDATE',
          [ids, start, end, end],
        );
        if (overlap) {
          const conflict = rooms.find((r) => r.room_id === overlap.room_id);
          throw new ConflictException(
            'Phòng ' + conflict.room_number + ' đã có lịch bảo trì hoặc ngừng sử dụng trùng thời gian.',
          );
        }
      }
      const bookings = await m.query(
        `SELECT b.*,c.email,c.phone AS contact_phone,c.full_name AS contact_name,
        (SELECT COUNT(*) FROM booking_rooms x WHERE x.bookings_id=b.id) slots
        FROM bookings b LEFT JOIN customer c ON b.customer_id=c.customer_id
        WHERE b.apartment_id=? AND ${liveStay}
        AND (COALESCE(b.end_at,b.booked_end_time)>GREATEST(?,NOW()) OR (b.booking_status='checked_in' AND ?=CURDATE()))
        AND (? IS NULL OR COALESCE(b.start_at,b.booked_start_time)<DATE_ADD(?,INTERVAL 1 DAY))
        AND (? = 0 OR b.room_id IN (?) OR EXISTS(SELECT 1 FROM booking_rooms br WHERE br.bookings_id=b.id AND br.room_id IN (?)))
        ORDER BY COALESCE(b.start_at,b.booked_start_time),b.id FOR UPDATE`,
        [branch, start, start, end, end, ids.length, room ? ids : [null], room ? ids : [null]],
      );
      const rows = [];
      for (const booking of bookings) {
        if (!room) {
          rows.push(booking);
          continue;
        }
        const lines = await m.query(
          'SELECT room_id FROM booking_rooms WHERE bookings_id=? AND room_id IN (?) ORDER BY id FOR UPDATE',
          [booking.id, ids],
        );
        if (!lines.length && !Number(booking.slots)) lines.push({ room_id: booking.room_id });
        for (const line of lines) rows.push({ ...booking, source: line.room_id });
      }
      const impacts = [];
      for (const b of rows) {
        if (room) {
          const source = rooms.find((r) => r.room_id === b.source);
          if (!source) throw new ConflictException('Cần kiểm tra phân phòng trước khi bảo trì.');
          const move = await this.replacement(m, b, source, impacts, ids, !retiring);
          if (move) {
            const email = isEmail(b.email) ? b.email : b.lock_email;
            impacts.push({
              id: b.id,
              code: b.booking_code,
              status: b.booking_status,
              email,
              move,
              retiring,
              source: source.room_id,
              start: b.start_at ?? b.booked_start_time,
              end: b.end_at ?? b.booked_end_time,
              amount: 0,
              version: b.updated_at,
              blocked: isEmail(email) ? null : 'Cần cập nhật email khách trước khi chuyển phòng.',
            });
            continue;
          }
          if (!retiring) {
            const data = typeof b.checkout_data === 'string' ? JSON.parse(b.checkout_data) : b.checkout_data;
            const [detail] = await m.query(`SELECT t.name grade, GROUP_CONCAT(f.name ORDER BY f.name SEPARATOR ', ') features
              FROM room_types t LEFT JOIN room_feature_map fm ON fm.room_id=?
              LEFT JOIN room_features f ON f.id=fm.feature_id WHERE t.id=? GROUP BY t.id,t.name`,
              [source.room_id, source.room_type_id]);
            impacts.push({ id:b.id, code:b.booking_code, status:b.booking_status, source:b.source,
              start:b.start_at ?? b.booked_start_time, end:b.end_at ?? b.booked_end_time, amount:0,
              contact:{name:data?.booker?.full_name || b.contact_name, phone:data?.booker?.phone || b.contact_phone,
                room:source.room_number, grade:detail?.grade, features:detail?.features, note:b.note},
              blocked:'Không có phòng đáp ứng đủ điều kiện. Báo CSKH gọi khách để thống nhất phương án trước khi tiếp tục.' });
            continue;
          }
          if (staff.role !== 'admin')
            throw new ForbiddenException(
              'Không còn phòng cùng hạng cho đơn ' + b.booking_code + '. Hãy chuyển Admin tổng xử lý.',
            );
        }
        const payments = await m.query('SELECT * FROM payments WHERE booking_id=? ORDER BY id FOR UPDATE', [
          b.id,
        ]);
        const ledger = await m.query(
          'SELECT * FROM \`transaction\` WHERE booking_id=? ORDER BY id FOR UPDATE',
          [b.id],
        );
        const refunds = await m.query('SELECT * FROM refunds WHERE booking_id=? ORDER BY id FOR UPDATE', [
          b.id,
        ]);
        const amount = customerNetPaid(payments, ledger, refunds);
        const paid = customerNetPaid(
          payments,
          ledger.filter((t) => t.type === 'payment'),
          [],
        );
        const reserved = payments
          .filter((p) => p.payment_status === 'pending')
          .reduce((n, p) => n + Number(p.provider_data?.wallet_reserved || 0), 0);
        const blocked =
          b.booking_status === 'checked_in'
            ? 'Khách đang lưu trú. Cần xử lý trực tiếp.'
            : room && Number(b.slots) > 1
              ? 'Đơn nhiều phòng. Cần chuyển phòng hoặc xử lý toàn đơn.'
              : !b.customer_id || !isEmail(b.email)
                ? 'Thiếu tài khoản hoặc email nhận thông báo.'
                : payments.some((p) => p.provider_data?.review_required) ||
                    refunds.some((r) => r.status === 'approved')
                  ? 'Cần đối soát thanh toán trước.'
                  : null;
        impacts.push({
          source: b.source,
          id: b.id,
          code: b.booking_code,
          status: b.booking_status,
          customer: b.customer_id,
          email: b.email,
          start: b.booked_start_time,
          end: b.booked_end_time,
          paid,
          refunded: paid - amount,
          amount,
          reserved,
          blocked,
          version: b.updated_at,
          refunds: refunds.map((r) => [r.id, r.status]),
        });
      }
      if (retiring && !impacts.some((i) => i.blocked)) {
        await protectInventory(m, branch, rooms, start, undefined, impacts);
      }
      const total = impacts.reduce((n, i) => n + i.amount, 0);
      const fingerprint = createHash('sha256')
        .update(
          JSON.stringify([
            branch,
            a.updated_at,
            retiring ? [input.floors, input.rooms_per_floor, input.inventory, retiring] : null,
            rooms.map((r) => [r.room_id, r.updated_at]),
            start,
            end,
            reason,
            impacts,
          ]),
        )
        .digest('hex');
      if (!apply) {
        const preview = randomBytes(24).toString('hex');
        await m.query(
          'INSERT INTO closure_previews(token,actor,fingerprint,expires_at) VALUES(?,?,?,DATE_ADD(NOW(),INTERVAL 5 MINUTE))',
          [preview, staff.staffId, fingerprint],
        );
        return { token: preview, impacts, total };
      }
      const [preview] = await m.query(
        'SELECT token FROM closure_previews WHERE token=? AND actor=? AND fingerprint=? AND expires_at>NOW() AND used_at IS NULL FOR UPDATE',
        [token || '', staff.staffId, fingerprint],
      );
      if (!preview) throw new ConflictException('Dữ liệu đã đổi hoặc phiên hết hạn. Xem trước lại.');
      if (input.report_care === true && !retiring && room) {
        const pending = impacts.filter(i => i.contact && i.blocked);
        if (!pending.length) throw new ConflictException('Không còn đơn cần báo CSKH.');
        await this.verifyPassword(m, staff, input.password);
        await m.query('UPDATE closure_previews SET used_at=NOW() WHERE token=?', [token]);
        for(const i of pending) {
          await m.query(`INSERT INTO maintenance_cases
            (booking_id,room_id,apartment_id,starts_on,ends_on,reason,excluded_rooms,reported_by)
            VALUES(?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE starts_on=VALUES(starts_on),
            ends_on=VALUES(ends_on),reason=VALUES(reason),excluded_rooms=VALUES(excluded_rooms),
            reported_by=VALUES(reported_by),reported_at=NOW(6)`,
            [i.id,i.source,branch,start,end,reason.trim(),JSON.stringify(ids),staff.staffId]);
          await record(m,staff.actor,'MAINTENANCE_CARE','BOOKINGS',i.id,null,{room:i.source,start,end,reason});
        }
        return {success:true,total:0,count:0,moved:0,reported:new Set(pending.map(i=>i.id)).size};
      }
      if (impacts.some((i) => i.blocked)) throw new ConflictException('Còn đơn cần xử lý trước khi đóng.');
      if (impacts.some((i) => !i.move)) {
        await this.verifyPassword(m,staff,input.password);
      }
      await m.query('UPDATE closure_previews SET used_at=NOW() WHERE token=?', [token]);
      const operation = retiring
        ? 'ngừng sử dụng phòng ' + rooms.map((r) => r.room_number).join(', ')
        : room
          ? 'bảo trì phòng ' + rooms.map((r) => r.room_number).join(', ')
          : end
            ? 'bảo trì chi nhánh'
            : 'tạm đóng chi nhánh';
      const note = 'Cơ sở ' + operation + ' · ' + reason.trim();
      for (const [index, b] of rows.entries()) {
        const item = impacts[index];
        if (item.move) {
          await this.moveGuest(
            m,
            b,
            item,
            rooms.find((r) => r.room_id === item.source),
            staff,
            token,
          );
          moved.push({ id: b.id, room: item.move.id, status: b.booking_status });
          continue;
        }
        await this.cancelAndCredit(m,b,item,staff,note,operation,a,start,end,retiring);
      }
      if (retiring) {
        const now = start === bangkokDateString(new Date());
        await protectInventory(m, branch, rooms, start);
        for (const target of rooms) {
          await m.query(
            `INSERT INTO room_blocks(room_id,from_at,reason,created_by,retirement_state)
            VALUES(?,GREATEST(?,NOW()),?,?,?)`,
            [target.room_id, start, reason, staff.actor, now ? 'retired' : 'scheduled'],
          );
        }
        if (now) await m.query('UPDATE rooms SET deleted_at=NOW() WHERE room_id IN (?)', [ids]);
        if (input.floors) await applyFloors(m, branch, input.floors, staff.actor);
        if (input.rooms_per_floor != null && a.rooms_per_floor == null) {
          validateFloorDefault(input.rooms_per_floor);
          await m.query('UPDATE apartments SET rooms_per_floor=? WHERE id=?', [
            input.rooms_per_floor,
            branch,
          ]);
        }
      } else if (room) {
        const [range] = await m.query('SELECT DATE_ADD(?,INTERVAL 1 DAY) until_at', [end]);
        await protectInventory(m, branch, rooms, start, range.until_at);
        for (const target of rooms)
          await m.query(
            'INSERT INTO room_blocks(room_id,from_at,to_at,reason,created_by) VALUES(?,?,DATE_ADD(?,INTERVAL 1 DAY),?,?)',
            [target.room_id, start, end, reason, staff.actor],
          );
      } else
        await m.query('UPDATE apartments SET closure_start=?,closure_end=? WHERE id=?', [start, end, branch]);
      const summary = { start, end, reason, total, count: rows.length };
      for (const target of room ? rooms : [null]) {
        await record(
          m,
          staff.actor,
          retiring
            ? start === bangkokDateString(new Date())
              ? 'RETIRE_ROOM'
              : 'SCHEDULE_RETIREMENT'
            : 'CLOSURE_APPLIED',
          target ? 'ROOMS' : 'APARTMENT',
          target?.room_id ?? branch,
          null,
          summary,
        );
      }
      return { success: true, total, count: rows.length - moved.length, moved: moved.length };
    });
    if (apply && (result.count || moved.length)) {
      void this.deliver();
      for (const transfer of moved) {
        if (['confirmed', 'checked_in'].includes(transfer.status))
          void this.pins
            .ensureAndSend(transfer.id, staff.actor, false, transfer.room)
            .catch((e) =>
              this.logger.error('Lỗi cấp lại mã sau chuyển phòng ' + transfer.id + ': ' + e.message),
            );
      }
    }
    return result;
  }
}
