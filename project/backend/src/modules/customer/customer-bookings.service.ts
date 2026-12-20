import { RoomInventoryService } from '../rooms/room-inventory.service';
import { isStayBookableNow } from './customer-stay-window';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { randomUUID } from 'crypto';
import { Customer } from '../../entities/user.entity';
import { Room, RoomType } from '../../entities/room.entity';
import { Booking, BookingRoom, BookingGuest, Payment, Transaction, Refund } from '../../entities/booking.entity';
import { BookingStatus, BookingType, GuestType, GuestSlotStatus } from '@shared/enums';
import { CustomerBookingQuery, GuestBookingDto, CompleteCheckoutDto, CheckoutBookerDto, SaveGuestDraftDto } from './customer.dto';
import { computeStayWindow } from '@shared/stay-window';
import { BOOKING_ADULT_AGE, bookingParty, findGuestRoomPlan, groupChildAges, guestAgeOnDate, RoomAssignment } from '@shared/guest-booking';
import {
  ID_NUMBER_REGEX,
  validateGuestDocumentsUnique,
} from '@shared/occupancy';
import { customerNetPaid } from './customer-finance';
import { bangkokDateString, isBangkokDateOnly } from '../../common/utils/bangkok-date';

type GuestOffer = ReturnType<RoomInventoryService['guestOffer']>;

function childSurchargeLines(assignments: RoomAssignment<GuestOffer>[]) {
  return assignments.filter(assignment => assignment.children > 0).map(assignment => {
    const { type } = assignment.room.unit;
    return {
      room_type_id: type.id, free_count: assignment.freeChildren, paid_count: assignment.paidChildren,
      total: assignment.childSurcharge,
      label: `${type.name} · ${assignment.freeChildren} miễn phí, ${assignment.paidChildren} tính phụ thu`,
    };
  });
}

@Injectable()
export class CustomerBookingsService {
  constructor(private db: DataSource, private inventory: RoomInventoryService) {}

  // [VIVI-LOCKED:START] Method phục vụ AI Vivi (theo docs/VIVI-PLAN.md) - Không sửa/gọi nếu không làm theo VIVI-PLAN.md
  async itineraryStays(customerId: number, now: Date, bookingId?: number) {
    const query = this.db.getRepository(Booking).createQueryBuilder('booking')
      .leftJoin('booking.apartment', 'apartment')
      .select([
        'booking.id', 'booking.booking_code', 'booking.booking_status', 'booking.booked_start_time',
        'booking.booked_end_time', 'booking.check_in_actual', 'booking.children', 'apartment.id', 'apartment.name',
      ])
      .where('booking.customer_id = :customerId', { customerId })
      .andWhere('booking.booking_status IN (:...statuses)', {
        statuses: [BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN],
      })
      .andWhere('booking.booked_end_time > :now AND booking.check_out_actual IS NULL', { now })
      .orderBy('booking.booked_start_time', 'ASC')
      .addOrderBy('booking.id', 'ASC')
      .take(10);
    if (bookingId !== undefined) query.andWhere('booking.id = :bookingId', { bookingId });
    return query.getMany();
  }
  // [VIVI-LOCKED:END]

  async list(customerId: number, query: CustomerBookingQuery) {
    const page = query.page || 1;
    const [bookings, total] = await this.db.getRepository(Booking).findAndCount({
      where: { customer_id: customerId, ...(query.status ? { booking_status: query.status as BookingStatus } : {}) },
      relations: ['apartment', 'room', 'room.room_type', 'booking_rooms', 'booking_rooms.room_type', 'booking_rooms.room', 'guests'],
      order: { created_at: 'DESC', id: 'DESC' }, skip: (page - 1) * 10, take: 10,
    });
    const ids = bookings.map(b => b.id);
    const payments = ids.length ? await this.db.getRepository(Payment).find({ where: { booking_id: In(ids) } }) : [];
    const transactions = ids.length ? await this.db.getRepository(Transaction).find({ where: { booking_id: In(ids) } }) : [];
    const refunds = ids.length ? await this.db.getRepository(Refund).find({ where: { booking_id: In(ids) } }) : [];
    const reviews = ids.length ? await this.db.query(`SELECT id, booking_id, rating, comment, staff_reply AS admin_reply, created_at FROM reviews WHERE is_demo = 0 AND booking_id IN (${ids.map(() => '?').join(',')})`, ids) : [];
    return { items: bookings.map(b => ({ ...this.serialize(b, payments.filter(p => p.booking_id === b.id), transactions.filter(t => t.booking_id === b.id), refunds.filter(r => r.booking_id === b.id)), review: reviews.find((rv: any) => Number(rv.booking_id) === b.id) || null })), total, page, page_size: 10 };
  }
  async detail(customerId: number, id: number) {
    // Ownership is part of the query: another customer's ID behaves like a missing ID.
    const b = await this.db.getRepository(Booking).findOne({
      where: { id, customer_id: customerId },
      relations: ['apartment', 'room', 'room.room_type', 'booking_rooms', 'booking_rooms.room_type', 'booking_rooms.room', 'guests'],
    });
    if (!b) throw new NotFoundException('Không tìm thấy booking.');
    const payments = await this.db.getRepository(Payment).find({ where: { booking_id: id }, order: { created_at: 'DESC' } });
    const transactions = await this.db.getRepository(Transaction).find({ where: { booking_id: id }, order: { created_at: 'DESC' } });
    const refunds = await this.db.getRepository(Refund).find({ where: { booking_id: id }, order: { created_at: 'DESC' } });
    const [review] = await this.db.query(`SELECT id, booking_id, rating, comment, staff_reply AS admin_reply, created_at FROM reviews WHERE booking_id = ? AND is_demo = 0 LIMIT 1`, [id]);
    return {
      ...this.serialize(b, payments, transactions, refunds),
      review: review || null,
      payments: payments.map(p => ({ id: p.id, amount: Number(p.amount), status: p.payment_status, paid_at: p.paid_at })),
      transactions: transactions.map(t => ({ id: t.id, type: t.type, amount: Number(t.amount), payment_method: t.payment_method, created_at: t.created_at })),
      refunds: refunds
        .map(r => ({ id: r.id, amount: Number(r.refund_amount), status: r.status, created_at: r.created_at })),
      verification_status: b.verification_status,
      guest_declaration: b.checkout_data?.guest_declaration ?? 'online',
      guests: (b.guests || []).map((g: any) => ({
        id: g.id,
        full_name: g.full_name || '',
        guest_type: g.guest_type,
        age_at_checkin: g.age_at_checkin,
        id_status: g.id_status || (g.birth_cert_verified ? 'birth_cert_verified' : g.doc_number ? 'valid' : b.checkout_data?.guest_declaration === 'reception' ? 'reception' : 'missing'),
        doc_number_masked: g.doc_number ? `${String(g.doc_number).slice(0, 3)}******${String(g.doc_number).slice(-3)}` : null,
      })),
    };
  }
  private serialize(b: Booking, payments: Payment[], transactions: Transaction[], refunds: Refund[] = []) {
    // TRANSACTION is the cash ledger; payments may describe the same receipts, so never add both totals.
    const paid = customerNetPaid(payments, transactions, refunds);
    const total = Number(b.total_price);
    const payment_status = paid >= total && total > 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
    return {
      id: b.id, booking_code: b.booking_code, booking_status: b.booking_status,
      apartment_id: b.apartment_id || b.room?.apartment?.id || null,
      apartment_name: b.apartment?.name || b.room?.apartment?.name || null,
      stay_type: b.stay_type || 'fullday',
      address: b.apartment?.address || null, booked_start_time: b.booked_start_time, booked_end_time: b.booked_end_time,
      adults: b.adults, children: b.children, total_price: total, discount_amount: Number(b.discount_amount),
      child_groups: b.checkout_data?.extras?.child_groups,
      paid_amount: paid, remaining_amount: Math.max(0, total - paid), payment_status,
      hold_expires_at: b.hold_expires_at, created_at: b.created_at,
      can_resume: (b.booking_status === 'expired' || (['draft', 'pending_payment'].includes(b.booking_status) && !!b.hold_expires_at && b.hold_expires_at <= new Date())) && isStayBookableNow(b.booked_start_time, b.booked_end_time) && !!b.checkout_data?.booker && paid === 0,
      can_continue: ['draft', 'pending_payment'].includes(b.booking_status) && !!b.hold_expires_at && b.hold_expires_at > new Date(),
      rooms: b.booking_rooms?.length ? b.booking_rooms.map(r => ({ room_type_id: r.room_types_id || r.room_type?.id || null, room_type_name: r.room_type?.name, room_number: ['confirmed','checked_in','checked_out'].includes(b.booking_status) && paid >= total ? r.room?.room_number || null : null }))
        : b.room ? [{ room_type_id: (b.room as any).room_types_id || b.room.room_type?.id || null, room_type_name: b.room.room_type?.name, room_number: ['confirmed','checked_in','checked_out'].includes(b.booking_status) && paid >= total ? b.room.room_number : null }] : [],
    };
  }
  private ensureCheckoutOpen(booking: Booking) {
    if (!['draft', 'pending_payment'].includes(booking.booking_status) || !booking.hold_expires_at || booking.hold_expires_at <= new Date()) {
      throw new ConflictException('Đơn đã hết thời gian giữ chỗ hoặc không còn được tiếp tục. Vui lòng chọn phòng lại.');
    }
  }

  async resume(customerId: number, id: number) {
    await this.db.transaction(async manager => {
      const original = await manager.getRepository(Booking).findOne({ where: { id, customer_id: customerId }, relations: ['booking_rooms'] });
      if (!original) throw new NotFoundException('Không tìm thấy booking.');
      const quantities = new Map<number, number>();
      for (const row of original.booking_rooms) quantities.set(row.room_types_id, (quantities.get(row.room_types_id) || 0) + 1);
      if (!quantities.size || !original.checkout_data?.booker) throw new ConflictException('Đơn này cần lễ tân hỗ trợ để tiếp tục.');
      // Match the lock order used when creating reservations to serialize capacity checks.
      const types: RoomType[] = [];
      for (const typeId of [...quantities.keys()].sort((a, b) => a - b)) {
        const type = await manager.getRepository(RoomType).findOne({ where: { id: typeId, is_active: true }, lock: { mode: 'pessimistic_write' } });
        if (!type) throw new ConflictException('Loại phòng này hiện không còn nhận đặt.');
        types.push(type);
      }
      const booking = await manager.getRepository(Booking).findOne({ where: { id, customer_id: customerId }, lock: { mode: 'pessimistic_write' } });
      if (!booking) throw new NotFoundException('Không tìm thấy booking.');
      const now = new Date();
      if (['draft', 'pending_payment'].includes(booking.booking_status) && booking.hold_expires_at > now) return;
      if (!['expired', 'draft', 'pending_payment'].includes(booking.booking_status)) throw new ConflictException('Trạng thái đơn không cho phép tiếp tục đặt phòng.');
      if (!isStayBookableNow(booking.booked_start_time, booking.booked_end_time, now)) throw new ConflictException('Ngày ở đã qua hoặc đã hết giờ trả phòng. Vui lòng chọn ngày ở mới.');
      if (await manager.getRepository(Payment).createQueryBuilder('p').where('p.booking_id = :id', { id }).andWhere("(p.payment_status != 'failed' OR p.provider_data IS NULL)").getCount() || await manager.getRepository(Transaction).countBy({ booking_id: id }) || await manager.getRepository(Refund).countBy({ booking_id: id })) throw new ConflictException('Đơn có giao dịch cần lễ tân kiểm tra trước khi tiếp tục.');
      const date = (d: Date) => bangkokDateString(d);
      const window = computeStayWindow(date(booking.booked_start_time), date(booking.booked_end_time), booking.stay_type || 'fullday');
      const available=await this.inventory.available(types.map(t=>t.id),booking.booked_start_time,booking.booked_end_time,manager,id);
      const extras = booking.checkout_data?.extras;
      const used = new Set<number>();
      const bedCounts = { ...extras?.extra_beds_by_type };
      const renewed: { line: BookingRoom; offer: GuestOffer; snapshot: GuestOffer['snapshot'] }[] = [];
      for(const line of original.booking_rooms){
        const unit=available.find(u=>u.type.id===line.room_types_id&&!used.has(u.room.id)&&(!line.room_id||u.room.id===line.room_id));
        if(!unit)throw new ConflictException('Phòng đã có khách khác giữ chỗ hoặc đang bảo trì. Vui lòng chọn phòng hoặc ngày ở khác.');
        used.add(unit.room.id);const extraBed=line.pricing_snapshot?!!line.pricing_snapshot.extra_bed:Number(bedCounts[line.room_types_id]||0)>0;
        if(!line.pricing_snapshot&&extraBed)bedCounts[line.room_types_id]--;
        const snapshot=this.inventory.snapshot(unit,window.nightsOrDays,window.priceFactor,extraBed);
        renewed.push({ line, offer: this.inventory.guestOffer(unit, window.nightsOrDays, window.priceFactor), snapshot });
      }
      const party = extras?.child_groups && bookingParty(booking.adults, booking.children, extras.child_groups);
      const plan = party && findGuestRoomPlan(renewed.map(row => row.offer), party, { roomCount: renewed.length, useAll: true });
      if (extras?.child_groups && !plan) throw new ConflictException('Giỏ phòng không còn đủ sức chứa. Vui lòng chọn phòng lại.');
      const assignments = new Map((plan ? plan.assignments : []).map(assignment => [assignment.room.id, assignment]));
      let roomTotal = 0;
      let bedTotal = 0;
      for (const { line, offer, snapshot } of renewed) {
        const assignment = assignments.get(offer.id);
        await manager.getRepository(BookingRoom).update(line.id, {
          room_id: offer.id, unit_price: snapshot.room_total, pricing_snapshot: snapshot as any,
          extra_bed_total: snapshot.extra_bed_total,
          ...(assignment && { adults: assignment.adults, children: assignment.children, child_surcharge_total: assignment.childSurcharge }),
        });
        roomTotal += snapshot.room_total;
        bedTotal += snapshot.extra_bed_total;
      }
      const childSurcharge = plan ? plan.childSurcharge : Number(extras?.child_surcharge_total || 0);
      if (extras) {
        extras.extra_bed_total = bedTotal;
        if (plan) {
          extras.child_surcharge_total = childSurcharge;
          extras.child_surcharge_lines = childSurchargeLines(plan.assignments);
        }
      }
      const storedDiscount = Math.max(0, Number(booking.discount_amount || 0));
      booking.total_price = Math.max(0, Math.round(roomTotal + bedTotal + childSurcharge) - storedDiscount);
      if (booking.checkout_data?.pricing_breakdown) {
        Object.assign(booking.checkout_data.pricing_breakdown, {
          room_subtotal: roomTotal, extra_bed_total: bedTotal, total_price: booking.total_price,
          child_surcharge_total: childSurcharge, child_lines: extras?.child_surcharge_lines,
        });
      }
      booking.hold_expires_at = new Date(Math.floor((Date.now() + 30 * 60000) / 1000) * 1000);
      const guests = booking.checkout_data?.guests || [];
      const completedGuests = await manager.getRepository(BookingGuest).countBy({ bookings_id: id });
      booking.booking_status = completedGuests === booking.adults + booking.children && guests.length === completedGuests && guests.every(g => g.slot_status === 'confirmed') ? BookingStatus.PENDING_PAYMENT : BookingStatus.DRAFT;
      await manager.getRepository(Booking).save(booking);
    });
    return this.checkout(customerId, id);
  }

  async checkout(customerId: number, id: number) {
    const booking = await this.db.getRepository(Booking).findOne({ where: { id, customer_id: customerId }, relations: ['customer', 'apartment', 'booking_rooms', 'booking_rooms.room_type'] });
    if (!booking) throw new NotFoundException('Không tìm thấy booking.');
    this.ensureCheckoutOpen(booking);
    const date = (d: Date) => bangkokDateString(d);
    const stayNights = computeStayWindow(date(booking.booked_start_time), date(booking.booked_end_time), booking.stay_type || 'fullday').nightsOrDays;
    const selections = new Map<string,any>();
    for(const line of booking.booking_rooms){
      const snapshot=line.pricing_snapshot;
      const key=snapshot?`room:${line.room_id}`:`type:${line.room_types_id}`;
      const old=selections.get(key);if(old){old.count++;continue;}
      selections.set(key,{nightly_prices:snapshot?.nightly_prices,room_type_id:line.room_types_id,room_ids:line.room_id?[line.room_id]:undefined,room_type_name:line.room_type?.name||'Loại phòng',room_number:null,room_type_image:'',count:1,price:Number(line.unit_price)/stayNights,base_price_per_night:snapshot?.base_nightly_price??Number(line.unit_price)/stayNights,feature_price_per_night:snapshot?.feature_price_per_night||0,features:snapshot?.features||[],max_occupancy:line.room_type?.max_occupancy||1,has_extra_bed:snapshot?!!snapshot.extra_bed:Number(booking.checkout_data?.extras?.extra_beds_by_type?.[line.room_types_id]||0)>0,extra_beds:snapshot?(snapshot.extra_bed?1:0):Number(booking.checkout_data?.extras?.extra_beds_by_type?.[line.room_types_id]||0)});
    }
    const types=[...selections.values()];
    const saved = booking.checkout_data || {};
    const guests = saved.guests?.length ? saved.guests : Array.from({ length: booking.adults + booking.children }, (_, i) => ({ id: `slot-${i + 1}`, slot_index: i + 1, guest_type: i < booking.adults ? 'adult' : 'child', full_name: '', date_of_birth: '', is_booker: i === 0 && saved.booker?.is_staying !== false, is_foreigner: false, id_type: 'cccd', id_number: '', slot_status: 'empty', retry_count: 0 }));
    const payments = await this.db.getRepository(Payment).findBy({ booking_id: id });
    const transactions = await this.db.getRepository(Transaction).findBy({ booking_id: id });
    const refunds = await this.db.getRepository(Refund).findBy({ booking_id: id });
    const paid = customerNetPaid(payments, transactions, refunds);
    return {
      paid_amount: paid, remaining_amount: Math.max(0, Number(booking.total_price) - paid),
      id: String(id), server_booking_id: id, booking_code: booking.booking_code,
      apartment_id: booking.apartment_id, apartment_name: booking.apartment?.name || '', apartment_address: booking.apartment?.address || '',
      room_type_id: types[0]?.room_type_id, room_type_name: types[0]?.room_type_name || '', room_type_image: '', booking_rooms: types,
      num_rooms: booking.booking_rooms.length, check_in_date: date(booking.booked_start_time), check_out_date: date(booking.booked_end_time),
      stay_type: booking.stay_type || 'fullday', nights: stayNights,
      num_adults: booking.adults, num_children: booking.children, children_ages: saved.extras?.child_ages || [], child_groups: saved.extras?.child_groups, price_breakdown: [],
      extra_bed_fee: Number(saved.extras?.extra_bed_total || 0), has_extra_bed: Number(saved.extras?.extra_bed_total || 0) > 0,
      child_surcharge_total: Number(saved.extras?.child_surcharge_total || 0),
      room_subtotal: Number(saved.pricing_breakdown?.room_subtotal
        ?? (Number(booking.total_price) + Number(booking.discount_amount || 0)
          - Number(saved.extras?.extra_bed_total || 0) - Number(saved.extras?.child_surcharge_total || 0))),
      extra_fee_total: Number(saved.extras?.extra_bed_total || 0) + Number(saved.extras?.child_surcharge_total || 0),
      service_total: 0, discount_amount: Number(booking.discount_amount), total_price: Number(booking.total_price),
      hold_expires_at: booking.hold_expires_at.getTime(), status: booking.booking_status === 'draft' ? 'pending_info' : 'pending_payment',
      resume_stage: booking.booking_status === 'draft' ? 'guests' : 'payment',
      guest_declaration: saved.guest_declaration ?? 'online',
      booker: { ...saved.booker, full_name: saved.booker?.full_name || booking.customer.full_name, email: booking.customer.email, phone: saved.booker?.phone || booking.customer.phone || '', is_staying: saved.booker?.is_staying !== false, email_verified: true, consent_data_protection: true },
      guests,
    };
  }

  async updateBooker(customerId: number, id: number, data: CheckoutBookerDto) {
    return this.db.transaction(async manager => {
      const booking = await manager.getRepository(Booking).findOne({ where: { id, customer_id: customerId }, lock: { mode: 'pessimistic_write' } });
      if (!booking) throw new NotFoundException('Không tìm thấy booking.');
      this.ensureCheckoutOpen(booking);
      const customer = await manager.getRepository(Customer).findOneByOrFail({ id: customerId });
      booking.checkout_data = { ...booking.checkout_data, booker: { ...data, email: customer.email, consent_data_protection: true } };
      await manager.getRepository(Booking).save(booking);
      return { booking_id: id, booking_code: booking.booking_code, total_price: Number(booking.total_price), hold_expires_at: booking.hold_expires_at };
    });
  }

  async saveGuestDraft(customerId: number, id: number, data: SaveGuestDraftDto) {
    return this.db.transaction(async manager => {
      const booking = await manager.getRepository(Booking).findOne({ where: { id, customer_id: customerId }, lock: { mode: 'pessimistic_write' } });
      if (!booking) throw new NotFoundException('Không tìm thấy booking.');
      this.ensureCheckoutOpen(booking);
      if (booking.booking_status !== 'draft') throw new ConflictException('Đơn đã sang bước thanh toán.');
      if (data.guests.length !== booking.adults + booking.children) throw new BadRequestException('Số người ở không khớp với đơn.');
      booking.checkout_data = { ...booking.checkout_data, guests: data.guests.map((g, i) => ({ ...g, id: `slot-${i + 1}`, slot_index: i + 1, retry_count: 0 })) };
      await manager.getRepository(Booking).save(booking);
      return { saved: true };
    });
  }

  async completeCheckout(customerId: number, id: number, data: CompleteCheckoutDto) {
    return this.db.transaction(async manager => {
      const booking = await manager.getRepository(Booking).findOne({ where: { id, customer_id: customerId }, lock: { mode: 'pessimistic_write' } });
      if (!booking) throw new NotFoundException('Không tìm thấy booking.');
      this.ensureCheckoutOpen(booking);

      const declaration = data.guest_declaration ?? 'online';
      const guestCount = booking.adults + booking.children;
      const reception = declaration === 'reception';
      const arrivalDate = bangkokDateString(booking.booked_start_time);

      if (reception && data.guests?.length) {
        throw new BadRequestException('Khai báo tại lễ tân không nhận thông tin người ở qua web.');
      }

      if (!reception) {
        if (!data.guests || data.guests.length !== guestCount || data.guests.filter(g => g.guest_type === 'adult').length !== booking.adults) {
          throw new BadRequestException('Danh sách người ở chưa khớp số khách đã đặt.');
        }

        const expectedGroups = booking.checkout_data?.extras?.child_groups;
        const actualChildAges: number[] = [];
        const docCheckInputs: Array<{ index: number; name: string; docNumber?: string | null; age?: number | null }> = [];
        for (let i = 0; i < data.guests.length; i++) {
          const guest = data.guests[i];
          const age = guestAgeOnDate(guest.date_of_birth, arrivalDate);
          if (age === null) throw new BadRequestException('Ngày sinh của thành viên không hợp lệ.');
          if (expectedGroups && (guest.guest_type === 'adult') !== (age >= BOOKING_ADULT_AGE)) {
            throw new BadRequestException('Nhóm tuổi theo ngày sinh không khớp với số khách đã đặt.');
          }
          if (guest.guest_type === 'child') actualChildAges.push(age);
          const doc = guest.id_number?.trim() || '';
          if ((guest.guest_type === 'adult' || age >= 10) && !doc) {
            throw new BadRequestException(`${guest.full_name || `Khách #${i + 1}`}: Bắt buộc nhập số giấy tờ (12 chữ số) hoặc chọn Khai báo tại lễ tân.`);
          }
          if (doc && !ID_NUMBER_REGEX.test(doc)) {
            throw new BadRequestException(`${guest.full_name || `Khách #${i + 1}`}: Số giấy tờ phải gồm đúng 12 chữ số.`);
          }
          docCheckInputs.push({ index: i, name: guest.full_name || `Khách #${i + 1}`, docNumber: doc || null, age });
        }

        const actualGroups = groupChildAges(actualChildAges);
        if (expectedGroups && (actualGroups.children0To6 !== expectedGroups.children0To6
          || actualGroups.children7To12 !== expectedGroups.children7To12)) {
          throw new BadRequestException('Số trẻ 0–6 tuổi và 7–12 tuổi theo ngày sinh phải khớp với đơn đặt phòng.');
        }
        const dupErrors = validateGuestDocumentsUnique(docCheckInputs, false);
        if (dupErrors.length > 0) {
          throw new BadRequestException(dupErrors[0].message);
        }
      }

      const alreadyDeferred = reception && booking.checkout_data?.guest_declaration === 'reception' && booking.booking_status === BookingStatus.PENDING_PAYMENT;
      if (!alreadyDeferred) {
        const booker = booking.checkout_data?.booker;
        await manager.getRepository(BookingGuest).delete({ bookings_id: id });
        const rows = reception
          ? Array.from({ length: guestCount }, (_, i) => {
              const isBooker = i === 0 && booker?.is_staying !== false;
              return {
                bookings_id: id,
                full_name: isBooker ? booker?.full_name || '' : '',
                guest_type: isBooker ? GuestType.PRIMARY : GuestType.ADDITIONAL,
                is_staying: true,
                id_status: 'reception',
                status: GuestSlotStatus.EMPTY,
              };
            })
          : data.guests.map(g => {
              const age = guestAgeOnDate(g.date_of_birth, arrivalDate);
              const doc = g.id_number?.trim() || null;
              return {
                bookings_id: id,
                full_name: g.full_name.trim(),
                date_of_birth: new Date(`${g.date_of_birth}T00:00:00+07:00`),
                age_at_checkin: age,
                guest_type: g.is_booker ? GuestType.PRIMARY : GuestType.ADDITIONAL,
                is_staying: true,
                doc_type: g.id_type as any,
                doc_number: doc,
                id_status: doc ? 'valid' : (age !== null && age < 10 ? 'exempt_under_10' : 'missing'),
                status: doc ? GuestSlotStatus.CONFIRMED : GuestSlotStatus.EMPTY,
              };
            });
        await manager.getRepository(BookingGuest).save(rows as any);
        booking.checkout_data = {
          ...booking.checkout_data,
          guest_declaration: declaration,
          guests: reception ? [] : data.guests.map((g, i) => ({ ...g, id: `slot-${i + 1}`, slot_index: i + 1, slot_status: 'confirmed', retry_count: 0 })),
        };
        booking.booking_status = BookingStatus.PENDING_PAYMENT;
        booking.verification_status = 'pending' as any;
        await manager.getRepository(Booking).save(booking);
      }
      return { booking_id: id, booking_code: booking.booking_code, booking_status: booking.booking_status, guest_declaration: declaration, total_price: Number(booking.total_price), hold_expires_at: booking.hold_expires_at };
    });
  }

  async createGuestBooking(data: GuestBookingDto, draft = false) {
    const childAges = data.child_ages ?? [];
    const groups = data.children_0_6 !== undefined || data.children_7_12 !== undefined
      ? { children0To6: data.children_0_6, children7To12: data.children_7_12 }
      : groupChildAges(childAges);
    const party = bookingParty(data.adults, data.children, groups);
    if (!party) throw new BadRequestException('Cần ít nhất 1 khách từ 13 tuổi; tổng hai nhóm tuổi phải bằng số trẻ em đã nhập.');
    const selected = data.selected_rooms || (data.room_type_id ? [{ room_type_id: data.room_type_id, quantity: data.num_rooms || 1, extra_beds: 0, room_ids: undefined, feature_ids: undefined }] : []);
    const quantities = new Map<number, number>();
    for (const item of selected) {
      quantities.set(item.room_type_id, (quantities.get(item.room_type_id) || 0) + item.quantity);
    }
    const roomCount = [...quantities.values()].reduce((a, b) => a + b, 0);
    if (!roomCount || roomCount > party.adults) throw new BadRequestException('Mỗi phòng cần ít nhất một khách từ 13 tuổi.');
    const stayType = data.stay_type || 'fullday';
    if (stayType !== 'fullday' && stayType !== 'overnight') {
      throw new BadRequestException('Kênh đặt trực tuyến hỗ trợ gói qua ngày và qua đêm.');
    }
    const todayBangkok = bangkokDateString(new Date());
    const inDate = data.check_in_date;
    if (!inDate || inDate < todayBangkok) throw new BadRequestException('Ngày nhận phòng không được ở quá khứ. Vui lòng chọn lại ngày.');
    const outDate = data.check_out_date;
    if (!isBangkokDateOnly(inDate) || !isBangkokDateOnly(outDate) || outDate <= inDate) {
      throw new BadRequestException('Kỳ lưu trú không hợp lệ.');
    }
    const window = computeStayWindow(inDate, outDate, stayType);
    if (stayType === 'overnight' && window.nightsOrDays !== 1) {
      throw new BadRequestException('Gói qua đêm chỉ áp dụng một đêm. Vui lòng chọn gói qua ngày nếu ở lâu hơn.');
    }
    const start = new Date(`${window.startAt}+07:00`), end = new Date(`${window.endAt}+07:00`);
    if (!isStayBookableNow(start, end)) throw new BadRequestException('Khung giờ lưu trú đã kết thúc. Vui lòng chọn ngày khác.');
    if (window.nightsOrDays > 90) throw new BadRequestException('Số đêm lưu trú tối đa là 90 đêm.');
    const requestedIds = selected.flatMap(item => item.room_ids ?? []);
    if (new Set(requestedIds).size !== requestedIds.length || selected.some(item =>
      (item.room_ids && item.room_ids.length !== item.quantity) || (item.extra_beds ?? 0) > item.quantity)) {
      throw new BadRequestException('Danh sách phòng hoặc nệm phụ không khớp số lượng.');
    }
    const requested = new Set(requestedIds);
    return this.db.transaction(async manager => {
      const types: RoomType[] = [];
      for (const id of [...quantities.keys()].sort((a, b) => a - b)) {
        const type = await manager.getRepository(RoomType).findOne({ where: { id, is_active: true }, lock: { mode: 'pessimistic_write' } });
        if (!type) throw new NotFoundException('Loại phòng không khả dụng.');
        types.push(type);
      }
      if (new Set(types.map(t => t.apartment_id)).size !== 1) throw new BadRequestException('Các phòng phải thuộc cùng một chi nhánh.');

      const available = await this.inventory.available(types.map(t => t.id), start, end, manager, 0, types[0].apartment_id);
      const used = new Set<number>();
      const beds = new Set<number>();
      const extraBedsByType = new Map<number, number>();
      const offers: GuestOffer[] = [];
      const hasFeatures = selected.some(item => item.feature_ids?.length);
      if (hasFeatures) await this.inventory.loadFeatures(available, manager);
      const positioned = available.map(unit=>({id:unit.room.id,floor:unit.room.floor,roomNumber:unit.room.room_number,unit}));
      const pools = selected.flatMap(selection => Array.from({length:selection.quantity},(_,index) =>
        positioned.filter(({id,unit})=>unit.type.id===selection.room_type_id &&
          (!selection.feature_ids || selection.feature_ids.every(featureId => unit.features.some(f => f.id === featureId))) &&
           (selection.room_ids ? id===selection.room_ids[index] : !requested.has(id)))));
      const allocation = nearbyRooms(pools);
      if (hasFeatures && allocation.length !== roomCount) {
        throw new ConflictException('Không còn đủ phòng có đặc điểm đã chọn. Vui lòng chọn lại nhóm đặc điểm.');
      }
      if (allocation.length !== roomCount) throw new ConflictException('Không còn đủ phòng trống cho kỳ lưu trú. Vui lòng tìm phòng lại.');
      let offset=0;
      for (const selection of selected) {
        const candidates = allocation.slice(offset,offset+selection.quantity).map(r=>r.unit);
        offset += selection.quantity;
        if (candidates.length < selection.quantity) {
          throw new ConflictException('Không còn đủ phòng trống cho kỳ lưu trú. Vui lòng tìm phòng lại.');
        }
        const extraBeds = selection.extra_beds ?? 0;
        if (extraBeds) extraBedsByType.set(selection.room_type_id, (extraBedsByType.get(selection.room_type_id) ?? 0) + extraBeds);
        for (const [index, unit] of candidates.slice(0, selection.quantity).entries()) {
          used.add(unit.room.id);
          if (index < extraBeds) beds.add(unit.room.id);
          offers.push(this.inventory.guestOffer(unit, window.nightsOrDays, window.priceFactor));
        }
      }
      const plan = findGuestRoomPlan(offers, party, { roomCount, useAll: true });
      if (!plan) throw new BadRequestException('Giỏ phòng không đủ sức chứa hoặc không thể phân khách vào từng phòng.');
      const quoted = plan.assignments.map(assignment => ({
        ...assignment,
        snapshot: beds.has(assignment.room.id)
          ? this.inventory.snapshot(assignment.room.unit, window.nightsOrDays, window.priceFactor, true)
          : assignment.room.snapshot,
      }));
      const childLines = childSurchargeLines(plan.assignments);
      const totalExtraBeds = beds.size;
      const totalExtraBedPrice = quoted.reduce((sum, q) => sum + q.snapshot.extra_bed_total, 0);
      const roomSubtotal = plan.roomTotal;
      const total = plan.total + totalExtraBedPrice;
      if (data.expected_total !== undefined && data.expected_total !== total) {
        throw new ConflictException('Giá phòng hoặc phụ thu đã thay đổi. Vui lòng tìm phòng lại để xem giá mới.');
      }

      const customer = await manager.getRepository(Customer).findOneBy({ email: data.email.trim().toLowerCase(), is_blocked: false, is_hidden: false });
      if (!customer) throw new BadRequestException('Vui lòng xác thực email người đặt trước.');
      if (!customer.account_created_at) await manager.getRepository(Customer).update(customer.id, { full_name: data.full_name, phone: data.phone || customer.phone });
      const booking = await manager.getRepository(Booking).save({
        booking_code: `BK-${randomUUID().slice(0, 8).toUpperCase()}`, customer_id: customer.id,
        apartment_id: types[0].apartment_id, booking_type: (stayType === 'fullday' ? 'extended' : 'overnight') as BookingType,
        room_id: quoted[0].room.id,
        room_type_id: types[0]?.id || null,
        stay_type: stayType, start_at: start, end_at: end, booked_start_time: start, booked_end_time: end,
        adults: data.adults, children: data.children, booking_status: draft ? BookingStatus.DRAFT : BookingStatus.PENDING_PAYMENT,
        checkout_data: {
          extras: {
            extra_beds_by_type: Object.fromEntries(extraBedsByType),
            extra_beds_total: totalExtraBeds,
            extra_bed_total: totalExtraBedPrice,
            child_surcharge_total: plan.childSurcharge,
            child_surcharge_lines: childLines,
            child_ages: childAges,
            child_groups: groups,
          },
          pricing_breakdown: {
            nights: window.nightsOrDays,
            room_subtotal: roomSubtotal,
            extra_bed_total: totalExtraBedPrice,
            child_surcharge_total: plan.childSurcharge,
            child_lines: childLines,
            total_price: Math.round(total),
          },
          booker: { full_name: data.full_name, email: data.email.trim().toLowerCase(), phone: data.phone || '', is_staying: data.is_staying !== false, consent_data_protection: true },
        },
        total_price: Math.round(total), hold_expires_at: new Date(Math.floor((Date.now() + 30 * 60000) / 1000) * 1000),
      });
      for (const q of quoted) {
        await manager.getRepository(BookingRoom).save({
          bookings_id: booking.id,
          room_types_id: q.room.unit.type.id,
          room_id: q.room.id,
          unit_price: q.snapshot.room_total,
          pricing_snapshot: q.snapshot,
          adults: q.adults,
          children: q.children,
          extra_beds: beds.has(q.room.id) ? 1 : 0,
          extra_bed_total: q.snapshot.extra_bed_total,
          child_surcharge_total: q.childSurcharge,
        });
      }
      return {
        booking_id: booking.id,
        booking_code: booking.booking_code,
        booking_status: booking.booking_status,
        total_price: Number(booking.total_price),
        hold_expires_at: booking.hold_expires_at,
        pricing_breakdown: {
          nights: window.nightsOrDays,
          room_subtotal: roomSubtotal,
          extra_beds_total: totalExtraBeds,
          extra_bed_total: totalExtraBedPrice,
          child_surcharge_total: plan.childSurcharge,
          child_lines: childLines,
        },
      };
    });
  }

  async submitReview(customerId: number, bookingId: number, data: { rating: number; comment: string }) {
    const rating = Number(data?.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw new BadRequestException('Số sao đánh giá phải từ 1 đến 5.');
    }
    const comment = typeof data?.comment === 'string' ? data.comment.trim() : '';
    if (comment.length < 5) {
      throw new BadRequestException('Vui lòng nhập nhận xét tối thiểu 5 ký tự.');
    }
    return this.db.transaction(async manager => {
      const booking = await manager.getRepository(Booking).findOne({
        where: { id: bookingId, customer_id: customerId, is_archived: false },
        lock: { mode: 'pessimistic_write' },
      });
      if (!booking) throw new NotFoundException('Không tìm thấy booking.');
      if (booking.booking_status !== BookingStatus.CHECKED_OUT) {
        throw new BadRequestException('Chỉ đơn đặt phòng đã hoàn thành (đã trả phòng) mới có thể đánh giá.');
      }
      const [existing] = await manager.query(
        `SELECT id, is_demo FROM reviews WHERE booking_id = ? FOR UPDATE`, [bookingId],
      );
      if (existing && Number(existing.is_demo) !== 1) {
        throw new ConflictException('Bạn đã đánh giá đơn đặt phòng này trước đó.');
      }
      const now = new Date();
      let reviewId = existing?.id;
      if (existing) {
        await manager.query(
          `UPDATE reviews SET rating = ?, comment = ?, is_demo = 0, is_hidden = 0,
             staff_reply = NULL, replied_by = NULL, replied_at = NULL, created_at = ? WHERE id = ?`,
          [rating, comment, now, reviewId],
        );
      } else {
        const result = await manager.query(
          `INSERT INTO reviews (booking_id, customer_id, apartment_id, rating, comment, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [bookingId, customerId, booking.apartment_id, rating, comment, now],
        );
        reviewId = result.insertId;
      }
      return {
        success: true,
        review: { id: reviewId, booking_id: bookingId, rating, comment, admin_reply: null, created_at: now.toISOString() },
      };
    });
  }
}
import { nearbyRooms } from '@shared/front-desk';
