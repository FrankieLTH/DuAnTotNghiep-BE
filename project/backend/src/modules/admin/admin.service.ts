import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import dayjs, { Dayjs } from 'dayjs';
import { Booking, Payment, Refund, Lock, LockPin } from '../../entities/booking.entity';
import { Room, Apartment } from '../../entities/room.entity';
import { User } from '../../entities/user.entity';

export type DashboardPeriod = 'week' | 'month' | 'quarter' | 'year' | 'all';

type RevenueSeriesItem = {
  key: string;
  label: string;
  total: number;
  by_branch: Record<string, number>;
};

type CheckoutItem = {
  booking_id: number;
  booking_code: string;
  room_numbers: string;
  branch_name: string;
  guest_name: string;
  checkout_time: string;
  booking_status: string;
};

function numberValue(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

@Injectable()
export class AdminService {
  constructor(
    @InjectRepository(Booking)
    private bookingRepository: Repository<Booking>,
    @InjectRepository(Payment)
    private paymentRepository: Repository<Payment>,
    @InjectRepository(Refund)
    private refundRepository: Repository<Refund>,
    @InjectRepository(Room)
    private roomRepository: Repository<Room>,
    @InjectRepository(Apartment)
    private apartmentRepository: Repository<Apartment>,
    @InjectRepository(User)
    private userRepository: Repository<User>,
    @InjectRepository(Lock)
    private lockRepository: Repository<Lock>,
    @InjectRepository(LockPin)
    private lockPinRepository: Repository<LockPin>,
  ) {}

  private getPeriodStart(period: DashboardPeriod, now: Dayjs): Dayjs | null {
    if (period === 'week') {
      // "7 ngày gần nhất" is a rolling window, not Monday-to-today.
      return now.startOf('day').subtract(6, 'day');
    }
    if (period === 'month') return now.startOf('month');
    if (period === 'quarter') {
      return now.startOf('year').add(Math.floor(now.month() / 3) * 3, 'month');
    }
    if (period === 'year') return now.startOf('year');
    return null;
  }

  private getBucketKey(value: Dayjs | Date | string, period: DashboardPeriod): string {
    const date = dayjs(value);
    return period === 'week' || period === 'month'
      ? date.format('YYYY-MM-DD')
      : date.format('YYYY-MM');
  }

  private getBucketLabel(value: Dayjs, period: DashboardPeriod): string {
    return period === 'week' || period === 'month'
      ? value.format('DD/MM')
      : value.format('MM/YYYY');
  }

  async getDashboardStats(period: DashboardPeriod = 'week', apartmentId?: number | null) {
    const manager = this.bookingRepository.manager;
    const now = dayjs();
    const endAt = now.endOf('day');
    const startAt = this.getPeriodStart(period, now);
    const branchFilter = apartmentId ? ' AND b.apartment_id = ?' : '';
    const bookingBranchFilter = apartmentId ? ' AND b.apartment_id = ?' : '';
    const txParams: any[] = [endAt.toDate()];
    if (startAt) txParams.push(startAt.toDate());
    if (apartmentId) txParams.push(apartmentId);

    const transactions: Array<{ payment_method:string; amount: unknown; type: string; created_at: Date | string; apartment_id: number }> = await manager.query(
      `SELECT t.amount,t.payment_method, t.type, t.created_at, b.apartment_id
         FROM transaction t
         JOIN bookings b ON b.id = t.booking_id
        WHERE t.created_at <= ?${startAt ? ' AND t.created_at >= ?' : ''}${branchFilter}
        ORDER BY t.created_at ASC`,
      txParams,
    );

    const bookingParams: any[] = [endAt.toDate()];
    if (startAt) bookingParams.push(startAt.toDate());
    if (apartmentId) bookingParams.push(apartmentId);
    const bookings: Array<{ id: number; apartment_id: number; booking_status: string; created_at: Date | string }> = await manager.query(
      `SELECT b.id, b.apartment_id, b.booking_status, b.created_at
         FROM bookings b
        WHERE b.created_at <= ?${startAt ? ' AND b.created_at >= ?' : ''}${bookingBranchFilter}
        ORDER BY b.created_at ASC`,
      bookingParams,
    );

    const todayStart = now.startOf('day').toDate();
    const todayEnd = now.endOf('day').toDate();
    const roomRows: Array<{ apartment_id: number; total_rooms: unknown; vacant_rooms: unknown }> = await manager.query(
      `SELECT r.apartment_id,
              COUNT(*) AS total_rooms,
              SUM(CASE
                WHEN r.status = 'available'
                 AND r.housekeeping = 'clean'
                 AND NOT EXISTS (
                   SELECT 1
                     FROM booking_rooms br
                     JOIN bookings b ON b.id = br.bookings_id
                    WHERE br.room_id = r.room_id
                      AND b.booking_status IN ('confirmed', 'checked_in', 'pending_payment', 'draft')
                      AND b.booked_start_time < ?
                      AND b.booked_end_time > ?
                      AND (b.booking_status NOT IN ('pending_payment', 'draft') OR b.hold_expires_at > ? OR b.hold_expires_at IS NULL)
                 )
                 AND NOT EXISTS (
                   SELECT 1
                     FROM room_blocks rb
                    WHERE rb.room_id = r.room_id
                      AND rb.from_at < ?
                      AND (rb.to_at IS NULL OR rb.to_at > ?)
                 )
                THEN 1 ELSE 0 END) AS vacant_rooms
         FROM rooms r
        WHERE r.is_hidden = 0 AND r.deleted_at IS NULL
        GROUP BY r.apartment_id`,
      [todayEnd, todayStart, new Date(), todayEnd, todayStart],
    );

    const refundParams: any[] = [];
    const refundBranchFilter = apartmentId ? ' AND b.apartment_id = ?' : '';
    if (apartmentId) refundParams.push(apartmentId);
    const refundRows: Array<{ apartment_id: number; pending_count: unknown }> = await manager.query(
      `SELECT b.apartment_id, COUNT(*) AS pending_count
         FROM refunds r
         JOIN bookings b ON b.id = r.booking_id
        WHERE r.status IN ('requested', 'approved')${refundBranchFilter}
        GROUP BY b.apartment_id`,
      refundParams,
    );

    const checkoutParams: any[] = [now.format('YYYY-MM-DD')];
    const checkoutBranchFilter = apartmentId ? ' AND b.apartment_id = ?' : '';
    if (apartmentId) checkoutParams.push(apartmentId);
    const checkoutRows: CheckoutItem[] = await manager.query(
      `SELECT b.id AS booking_id,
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
                  JOIN rooms r ON r.room_id = br.room_id
                 WHERE br.bookings_id = b.id
              ) AS room_numbers
         FROM bookings b
         LEFT JOIN apartments a ON a.id = b.apartment_id
         LEFT JOIN customer c ON c.customer_id = b.customer_id
        WHERE DATE(b.booked_end_time) = ?
          AND b.booking_status='checked_in'${checkoutBranchFilter}
        ORDER BY b.booked_end_time ASC
        LIMIT 20`,
      checkoutParams,
    );

    const apartments = await this.apartmentRepository.find({where:apartmentId ? {id:apartmentId} : {}, order: { id: 'ASC' } });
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

    const roomByBranch = new Map<number, { total: number; vacant: number }>();
    for (const row of roomRows || []) {
      roomByBranch.set(Number(row.apartment_id), {
        total: numberValue(row.total_rooms),
        vacant: numberValue(row.vacant_rooms),
      });
    }
    const selectedRoomStats = apartmentId
      ? roomByBranch.get(Number(apartmentId)) || { total: 0, vacant: 0 }
      : [...roomByBranch.values()].reduce((acc, item) => ({ total: acc.total + item.total, vacant: acc.vacant + item.vacant }), { total: 0, vacant: 0 });

    const refundByBranch = new Map<number, number>();
    for (const row of refundRows || []) {
      refundByBranch.set(Number(row.apartment_id), numberValue(row.pending_count));
    }
    const pendingRefundCount = apartmentId
      ? refundByBranch.get(Number(apartmentId)) || 0
      : [...refundByBranch.values()].reduce((sum, value) => sum + value, 0);

    const occupancyRate = selectedRoomStats.total > 0
      ? Math.round(((selectedRoomStats.total - selectedRoomStats.vacant) / selectedRoomStats.total) * 100)
      : 0;

    const txBranchTotals = new Map<number, number>();
    for (const row of txRows) {
      const branchId = Number(row.apartment_id);
      const amount = numberValue(row.amount);
      txBranchTotals.set(branchId, (txBranchTotals.get(branchId) || 0) + (String(row.type).toLowerCase() === 'refund' ? -amount : amount));
    }

    const bookingByBranch = new Map<number, number>();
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
      ? dayjs(txRows[0].created_at)
      : (startAt || now).startOf(period === 'week' || period === 'month' ? 'day' : 'month');
    let chartStart = period === 'week' || period === 'month'
      ? (startAt || bucketSeed.startOf('day'))
      : (startAt || bucketSeed.startOf('month'));
    if (period === 'all') {
      const earliestAllowed = now.subtract(11, 'month').startOf('month');
      if (chartStart.isBefore(earliestAllowed)) chartStart = earliestAllowed;
    }

    const bucketTotals = new Map<string, { total: number; byBranch: Map<number, number> }>();
    for (const row of txRows) {
      const created = dayjs(row.created_at);
      if (created.isBefore(chartStart, period === 'week' || period === 'month' ? 'day' : 'month')) continue;
      const key = this.getBucketKey(created, period);
      const bucket = bucketTotals.get(key) || { total: 0, byBranch: new Map<number, number>() };
      const amount = numberValue(row.amount) * (String(row.type).toLowerCase() === 'refund' ? -1 : 1);
      bucket.total += amount;
      const branchId = Number(row.apartment_id);
      bucket.byBranch.set(branchId, (bucket.byBranch.get(branchId) || 0) + amount);
      bucketTotals.set(key, bucket);
    }

    const series: RevenueSeriesItem[] = [];
    const unit: 'day' | 'month' = period === 'week' || period === 'month' ? 'day' : 'month';
    for (let cursor = chartStart; !cursor.isAfter(now, unit); cursor = cursor.add(1, unit)) {
      const key = this.getBucketKey(cursor, period);
      const bucket = bucketTotals.get(key);
      const byBranch: Record<string, number> = {};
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
      report: {
        ...await stayReport(manager,startAt,now,apartmentId),
        received: selectedTransactions.filter(t=>t.type==='payment').reduce((n,t)=>n+Number(t.amount),0),
        returned: selectedTransactions.filter(t=>t.type==='refund').reduce((n,t)=>n+Number(t.amount),0),
        external: selectedTransactions.filter(t=>!String(t.payment_method).includes('wallet')).reduce((n,t)=>n+(t.type==='payment'?1:-1)*Number(t.amount),0),
      },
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
        checkoutTime: dayjs(row.checkout_time).format('HH:mm'),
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

  async toggleCustomerStatus(id: number, status: 'active' | 'blocked') {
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
}

// Business days are local dates. Use half-open intervals so adjacent stays do not share a night.
async function stayReport(db:EntityManager, start:Dayjs|null, now:Dayjs, branch?:number|null) {
  const from=start?.format('YYYY-MM-DD') ?? '1000-01-01';
  const [operations]=await db.query(`SELECT
    SUM(r.status='occupied') occupied,
    SUM(r.housekeeping='dirty') dirty,
    SUM(r.status='maintenance' OR EXISTS(SELECT 1 FROM room_blocks rb WHERE rb.room_id=r.room_id AND rb.from_at<=NOW() AND (rb.to_at IS NULL OR rb.to_at>NOW()))) maintenance
    FROM rooms r WHERE r.deleted_at IS NULL AND r.is_hidden=0 AND (? IS NULL OR r.apartment_id=?)`,[branch??null,branch??null]);
  const inventory=await db.query(`SELECT r.room_id,r.created_at,r.deleted_at,rb.from_at,rb.to_at,
      a.closure_start,a.closure_end
    FROM rooms r JOIN apartments a ON a.id=r.apartment_id
    LEFT JOIN room_blocks rb ON rb.room_id=r.room_id AND (rb.to_at IS NULL OR rb.to_at>?) AND rb.from_at<NOW()
    WHERE r.is_hidden=0 AND r.room_type_id IS NOT NULL AND (r.deleted_at IS NULL OR r.deleted_at>?)
      AND (? IS NULL OR r.apartment_id=?) ORDER BY r.room_id,rb.from_at`,[from,from,branch??null,branch??null]);
  const capacity=new Map<number,{first:number;last:number;blocks:number[][]}>();
  const day=(date:any)=>dayjs(date).startOf('day').diff(now.startOf('day'),'day');
  const low=start?day(start):-Infinity;
  for(const r of inventory){
    if(!capacity.has(r.room_id)) capacity.set(r.room_id,{first:Math.max(low,day(r.created_at)),last:r.deleted_at?Math.min(0,day(r.deleted_at)):0,blocks:[]});
    const c=capacity.get(r.room_id);
    if(r.from_at) c.blocks.push([day(r.from_at),r.to_at?day(r.to_at):0]);
    if(r.closure_start) c.blocks.push([day(r.closure_start),r.closure_end?day(r.closure_end)+1:0]);
  }
  let available=0;
  for(const c of capacity.values()){
    let cursor=c.first;
    for(const [a,z] of c.blocks.sort((x,y)=>x[0]-y[0])){
      available+=Math.max(0,Math.min(a,c.last)-cursor);
      cursor=Math.max(cursor,z);
    }
    available+=Math.max(0,c.last-cursor);
  }
  const rows=await db.query(`SELECT b.id,b.booking_status status,b.booking_type kind,b.total_price price,b.created_at,b.apartment_id,
      COALESCE(b.check_in_actual,b.booked_start_time) arrival,COALESCE(b.check_out_actual,IF(b.booking_status='checked_out',b.booked_end_time,NOW())) departure,
      b.booked_end_time, b.booked_start_time,
      COALESCE(JSON_EXTRACT(b.checkout_data,'$.checkout_settlement.compensation_amount'),0) extra,
      GREATEST(1,(SELECT COUNT(*) FROM booking_rooms br WHERE br.bookings_id=b.id)) units,
      COALESCE((SELECT SUM(IF(t.type='payment',t.amount,-t.amount)) FROM \`transaction\` t WHERE t.booking_id=b.id),
        (SELECT SUM(p.amount) FROM payments p WHERE p.booking_id=b.id AND p.payment_status='paid'),0) paid
    FROM bookings b WHERE (? IS NULL OR b.apartment_id=?) AND (b.created_at>=? OR b.booking_status IN ('confirmed','checked_in','pending_payment') OR
      (b.booking_status='checked_out' AND COALESCE(b.check_out_actual,b.booked_end_time)>=?))`,[branch??null,branch??null,from,from]);
  let nights=0, lodging=0, hours=0, shortStay=0, advances=0, debt=0, booked=0, extras=0, cancellations=0, orders=0, overdue=0, arrivals=0, departures=0,stays=0;
  const grades=new Map<string,number>();
  for(const r of rows){
    if(day(r.created_at)>=low){
      orders++; booked+=Number(r.price);
      if(r.status==='cancelled') cancellations++;
    }
    if(['confirmed','pending_payment'].includes(r.status)) advances+=Math.max(0,Number(r.paid));
    if(r.status==='confirmed' && day(r.booked_start_time)===0) arrivals++;
    if(r.status==='checked_in'){
      if(dayjs(r.booked_end_time).isBefore(now)) overdue++;
      if(day(r.booked_end_time)===0) departures++;
    }
    if(!['checked_in','checked_out'].includes(r.status)) continue;
    const first=day(r.arrival), last=day(r.departure);
    const finished=r.status==='checked_out' && last>=low;
    if(finished){
      debt+=Math.max(0,r.price-r.paid);
      extras+=Number(r.extra);
    }
    const value=Math.max(0,r.price-r.extra);
    if(r.kind==='hourly'||r.kind==='daily'||last===first && finished){
      if(finished) {
        hours+=r.units*Math.max(0,dayjs(r.departure).diff(dayjs(r.arrival),'minute'))/60;
        shortStay+=value;
      }
      continue;
    }
    const used=Math.max(0,Math.min(last,0)-Math.max(low,first));
    if(!used) continue;
    stays++;
    nights+=used*r.units;
    lodging+=value*used/Math.max(1,finished?last-first:Math.max(last,day(r.booked_end_time))-first);
  }
  const byGrade=await db.query(`SELECT COALESCE(t.name,'Chưa gán') grade,SUM(br.unit_price) gross
    FROM bookings b JOIN booking_rooms br ON br.bookings_id=b.id LEFT JOIN room_types t ON t.id=br.room_types_id
    WHERE b.booking_status='checked_out' AND b.check_out_actual>=? AND (? IS NULL OR b.apartment_id=?) GROUP BY t.name`,[from,branch??null,branch??null]);
  for(const g of byGrade) grades.set(g.grade,Number(g.gross));
  return {operations,overdue,arrivals,departures,nights,available,lodging:Math.round(lodging),hours:+hours.toFixed(1),shortStay,
    advances,debt,booked,extras,cancellations,orders,stays,grades:[...grades]};
}
