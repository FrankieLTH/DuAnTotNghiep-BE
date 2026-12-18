import { creditClosure } from '../admin/closure.service';
import { RoomInventoryService } from '../rooms/room-inventory.service';
import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { Booking, Payment, PaymentMethod, Transaction, Refund, AuditLog, BookingRoom } from '../../entities/booking.entity';
import { RoomType } from '../../entities/room.entity';
import { Customer } from '../../entities/user.entity';
import { BookingStatus, TransactionType } from '@shared/enums';
import { customerNetPaid } from '../customer/customer-finance';
import { CustomerMailService } from '../customer/customer-mail.service';
import { PayosGateway } from './payos.gateway';
import { PinDeliveryService } from '../locks/pin-delivery.service';

@Injectable()
export class PaymentsService {
  private readonly log = new Logger(PaymentsService.name);
  private syncing = false;
  @Interval(60000)
  async syncPending() {
    if (this.syncing || !this.config.get('PAYOS_CLIENT_ID')) return;
    this.syncing = true;
    try {
      const rows = await this.db.getRepository(Payment).createQueryBuilder('p').where("p.payment_status = 'pending' AND p.provider_data IS NOT NULL").andWhere('p.created_at >= :since', { since: new Date(Date.now() - 7 * 86400000) }).orderBy('p.id', 'DESC').take(10).getMany();
      for (const row of rows) { try { await this.reconcile(row); } catch { this.log.warn(`Payment ${row.id}: waiting for provider reconciliation.`); } }
    } finally { this.syncing = false; }
  }
  constructor(private db: DataSource, private gateway: PayosGateway, private config: ConfigService, private mail: CustomerMailService, private inventory: RoomInventoryService, private pinDelivery: PinDeliveryService) {}
  private demoCharge(): number | null {
    const enabled = String(this.config.get('PAYOS_DEMO_MODE', 'false')).toLowerCase() === 'true';
    const demo = Math.round(Number(this.config.get('PAYOS_DEMO_AMOUNT', 0)));
    return enabled && Number.isSafeInteger(demo) && demo > 0 ? demo : null;
  }

  private async owned(customerId: number, id: number) {
    const booking = await this.db.getRepository(Booking).findOneBy({ id, customer_id: customerId });
    if (!booking) throw new NotFoundException('Không tìm thấy đơn đặt phòng.');
    return booking;
  }
  private view(payment: Payment) {
    return { payment_id: payment.id, booking_id: payment.booking_id, amount: Number(payment.amount),
      payos_amount: Number(payment.provider_data?.demo_amount ?? payment.amount),
      demo: payment.provider_data?.demo_amount != null, status: payment.payment_status,
      checkout_url: payment.provider_data?.checkout_url, order_code: payment.provider_data?.order_code, review_required: !!payment.provider_data?.review_required, wallet_used: Number(payment.provider_data?.wallet_reserved || 0) };
  }
  async walletHistory(customerId:number) {
    return this.db.query("SELECT t.id,b.booking_code,t.amount,t.type,t.created_at FROM `transaction` t JOIN bookings b ON b.id=t.booking_id WHERE b.customer_id=? AND t.payment_method IN ('wallet','customer_wallet') ORDER BY t.id DESC LIMIT 50",[customerId]);
  }

  async wallet(customerId: number) {
    const customer = await this.db.getRepository(Customer).findOneByOrFail({ id: customerId });
    return { balance: Number(customer.wallet_balance || 0), available: Math.max(0, Number(customer.wallet_balance || 0) - Number(customer.wallet_reserved || 0)), demo_payos_amount: this.demoCharge() };
  }
  private checkoutUrl(value: string) {
    try { const url = new URL(value); if (url.protocol === 'https:' && (url.hostname === 'pay.payos.vn' || url.hostname.endsWith('.payos.vn'))) return url.href; } catch {}
    throw new BadRequestException('Đường dẫn thanh toán PayOS không hợp lệ.');
  }
  async createPayOSUrl(customerId: number, bookingId: number, useWallet = false, clientOrigin?: string) {
    await this.owned(customerId, bookingId);
    // Reconcile an earlier attempt before offering another link; never overwrite a paid receipt.
    const previous = await this.db.getRepository(Payment).findOne({ where: { booking_id: bookingId, payment_status: 'pending' }, order: { id: 'DESC' } });
    if (previous?.provider_data?.link_id) await this.reconcile(previous);
    const heldRooms = useWallet ? await this.db.getRepository(BookingRoom).findBy({ bookings_id: bookingId }) : [];
    const lockedTypes = [...new Set(heldRooms.map(room => room.room_types_id))].sort((a, b) => a - b);
    const decision = await this.db.transaction(async manager => {
      for (const id of lockedTypes) {
        await manager.getRepository(RoomType).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      }
      const booking = await manager.getRepository(Booking).findOne({ where: { id: bookingId, customer_id: customerId }, lock: { mode: 'pessimistic_write' } });
      if (!booking) throw new NotFoundException('Không tìm thấy đơn đặt phòng.');
      if (booking.booking_status === BookingStatus.CONFIRMED) {
        const receipt = await manager.getRepository(Transaction).findOneBy({
          booking_id: bookingId, type: TransactionType.PAYMENT, payment_method: 'customer_wallet',
          transaction_code: `WALLET_PAYMENT_${bookingId}`,
        });
        if (receipt) return { kind: 'wallet' as const, walletUsed: Number(receipt.amount), settledNow: false };
      }
      if (booking.booking_status !== BookingStatus.PENDING_PAYMENT || !booking.hold_expires_at || booking.hold_expires_at <= new Date()) {
        throw new ConflictException('Đơn chưa đủ thông tin, đã hết giữ chỗ hoặc đã được xử lý. Vui lòng xem lại đơn.');
      }
      const payments = await manager.getRepository(Payment).findBy({ booking_id: bookingId });
      const transactions = await manager.getRepository(Transaction).findBy({ booking_id: bookingId });
      const refunds = await manager.getRepository(Refund).findBy({ booking_id: bookingId });
      const remaining = Math.round(Number(booking.total_price) - customerNetPaid(payments, transactions, refunds));
      if (!Number.isSafeInteger(remaining) || remaining < 1) throw new ConflictException('Đơn không còn số tiền cần thanh toán.');
      const pending = payments.find(p => p.payment_status === 'pending' && p.provider_data?.order_code);
      if (pending) {
        const pendingDemo = Number(pending.provider_data.demo_amount || 0) > 0;
        const pendingRemaining = Number(pending.amount) + Number(pending.provider_data.wallet_reserved || 0) - (pendingDemo ? 0 : Number(pending.provider_data.received_amount || 0));
        if (pendingRemaining !== remaining || pending.provider_data.hold_until !== booking.hold_expires_at.toISOString()) throw new ConflictException('Đơn đã thay đổi. Vui lòng liên hệ homestay để kiểm tra giao dịch trước đó.');
        return { kind: 'payos' as const, payment: pending };
      }
      const customer = await manager.getRepository(Customer).findOne({ where: { id: customerId }, lock: { mode: 'pessimistic_write' } });
      const available = Math.max(0, Math.floor(Number(customer.wallet_balance || 0) - Number(customer.wallet_reserved || 0)));
      const walletAmount = useWallet ? Math.min(available, remaining) : 0;
      const amount = remaining - walletAmount;
      if (amount === 0) {
        const rooms = await manager.getRepository(BookingRoom).findBy({ bookings_id: bookingId });
        const typeIds = [...new Set(rooms.map(room => room.room_types_id))];
        if (typeIds.some(id => !lockedTypes.includes(id))) {
          throw new ConflictException('Danh sách phòng vừa thay đổi. Vui lòng kiểm tra lại đơn trước khi thanh toán.');
        }
        const availableRooms = await this.inventory.available(typeIds, booking.booked_start_time, booking.booked_end_time, manager, booking.id, booking.apartment_id);
        const assignedRoomsAvailable = rooms.every(line => !line.room_id || availableRooms.some(unit => unit.room.id === line.room_id));
        const enoughRooms = typeIds.every(typeId => availableRooms.filter(unit => unit.type.id === typeId).length >= rooms.filter(line => line.room_types_id === typeId).length);
        if (!rooms.length || !assignedRoomsAvailable || !enoughRooms) throw new ConflictException('Phòng không còn trống. Số dư chưa bị trừ.');
        const allocation = planPhysicalRooms(rooms,availableRooms);
        if (allocation.length!==rooms.length) throw new ConflictException('Không còn đủ phòng có thể gán.');
        for (const [index,line] of rooms.entries()) {
          if (!line.room_id) await manager.getRepository(BookingRoom).update(line.id,{room_id:allocation[index].id});
        }
        if (!transactions.length) {
          for (const old of payments.filter(p => p.payment_status === 'paid')) await manager.getRepository(Transaction).save(manager.getRepository(Transaction).create({ booking_id: bookingId, type: TransactionType.PAYMENT, amount: old.amount, payment_method: 'legacy_payment', transaction_code: `PAYMENT_${old.id}`, note: 'Đối soát khoản thu đã lưu' }));
        }
        customer.wallet_balance = Number(customer.wallet_balance) - walletAmount;
        await manager.getRepository(Customer).save(customer);
        await manager.getRepository(Transaction).save(manager.getRepository(Transaction).create({ booking_id: bookingId, type: TransactionType.PAYMENT, amount: walletAmount, payment_method: 'customer_wallet', transaction_code: `WALLET_PAYMENT_${bookingId}`, note: 'Thanh toán bằng số dư khách hàng' }));
        booking.booking_status = BookingStatus.CONFIRMED;
        booking.hold_expires_at = null;
        await manager.getRepository(Booking).save(booking);
        if (booking.voucher_id) await manager.query('UPDATE vouchers SET used_count = used_count + 1 WHERE id = ?', [booking.voucher_id]);
        await manager.getRepository(AuditLog).save(manager.getRepository(AuditLog).create({ actor: `customer:${customerId}`, action: 'WALLET_PAYMENT_CONFIRMED', entity_type: 'BOOKINGS', entity_id: bookingId, new_value: JSON.stringify({ amount: walletAmount }) }));
        return { kind: 'wallet' as const, walletUsed: walletAmount, settledNow: true };
      }
      if (walletAmount > 0) {
        customer.wallet_reserved = Number(customer.wallet_reserved || 0) + walletAmount;
        await manager.getRepository(Customer).save(customer);
      }
      const methods = manager.getRepository(PaymentMethod);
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
      const demoCharge = this.demoCharge();
      let row = await manager.getRepository(Payment).save(manager.getRepository(Payment).create({ booking_id: bookingId, payment_method_id: method.id, amount, payment_status: 'pending' }));
      // PayOS order codes must stay unique across database resets (payment ids restart at 1),
      // otherwise PayOS returns a link created by an earlier deployment. Time-based codes avoid it.
      const orderCode = Date.now() * 1000 + (row.id % 1000);
      row.transaction_id = `PAYOS_${orderCode}`;
      row.provider_data = { order_code: orderCode, hold_until: booking.hold_expires_at.toISOString(), wallet_reserved: walletAmount, ...(demoCharge ? { demo_amount: demoCharge } : {}) };
      return { kind: 'payos' as const, payment: await manager.getRepository(Payment).save(row) };
    });
    if (decision.kind === 'wallet') {
      if (decision.settledNow) {
        try { await this.pinDelivery.ensureAndSend(bookingId, 'system'); }
        catch (error) { this.log.warn(`PIN delivery after wallet payment failed for booking ${bookingId}: ${(error as Error).message}`); }
      }
      return { booking_id: bookingId, amount: 0, payos_amount: 0, status: 'paid', wallet_used: decision.walletUsed };
    }
    const { payment } = decision;
    const charge = Number(payment.provider_data?.demo_amount ?? payment.amount);
    const origin = clientOrigin || this.getFrontendOrigin();
    if (payment.provider_data.checkout_url && payment.provider_data.origin === origin) return this.view(payment);
    const path = `${origin}/tra-cuu/don/${bookingId}`;
    // Repeating the same attempt uses the same order code, including after a network timeout.
    let link: any;
    try { link = await this.gateway.create({ orderCode: payment.provider_data.order_code, amount: charge, description: `DP ${bookingId}`, returnUrl: `${path}?payment_return=1`, cancelUrl: `${path}?payment_return=1&cancel=1`, expiredAt: Math.floor(new Date(payment.provider_data.hold_until).getTime() / 1000) }); }
    catch (err) {
      let state: any;
      try { state = await this.gateway.get(payment.provider_data.order_code); } catch { throw err; }
      await this.applyState(payment.id, state);
      if (state.status === 'PAID') return this.view(await this.db.getRepository(Payment).findOneByOrFail({ id: payment.id }));
      // A create timeout may still have created the provider link. Recover that same link.
      if (!['PENDING', 'PROCESSING'].includes(state.status) || !/^[a-f0-9]{32}$/i.test(state.id)) throw err;
      link = { orderCode: state.orderCode, amount: state.amount, currency: 'VND', paymentLinkId: state.id, checkoutUrl: `https://pay.payos.vn/web/${state.id}` };
    }
    if (Number(link.orderCode) !== payment.provider_data.order_code || Number(link.amount) !== charge || link.currency !== 'VND' || !link.paymentLinkId) throw new BadRequestException('Thông tin liên kết PayOS không khớp đơn.');
    const url = this.checkoutUrl(link.checkoutUrl);
    await this.db.transaction(async manager => {
      // All payment operations lock booking first, then payment: no webhook/create lock inversion.
      await manager.getRepository(Booking).findOne({ where: { id: bookingId }, lock: { mode: 'pessimistic_write' } });
      const row = await manager.getRepository(Payment).findOne({ where: { id: payment.id }, lock: { mode: 'pessimistic_write' } });
      row.provider_data = { ...row.provider_data, link_id: link.paymentLinkId, checkout_url: url, origin };
      await manager.getRepository(Payment).save(row);
    });
    return this.view(await this.db.getRepository(Payment).findOneByOrFail({ id: payment.id }));
  }
  async status(customerId: number, bookingId: number) {
    const booking = await this.owned(customerId, bookingId);
    const rows = await this.db.getRepository(Payment).find({ where: { booking_id: bookingId }, order: { id: 'DESC' } });
    for (const row of rows.filter(p => p.payment_status === 'pending' && p.provider_data?.order_code)) await this.reconcile(row);
    const fresh = await this.db.getRepository(Payment).find({ where: { booking_id: bookingId }, order: { id: 'DESC' } });
    return { booking_id: booking.id, payments: fresh.filter(p => p.provider_data?.order_code).map(p => this.view(p)) };
  }
  private async reconcile(payment: Payment) { await this.applyState(payment.id, await this.gateway.get(payment.provider_data.order_code)); }

  async handlePayOSWebhook(body: any) {
    const data = this.gateway.verify(body);
    if (!data || data.code !== '00' || data.currency !== 'VND') throw new BadRequestException('Thông báo PayOS chưa xác nhận giao dịch thành công.');
    const row = await this.db.getRepository(Payment).findOneBy({ transaction_id: `PAYOS_${data.orderCode}` });
    // payOS sends a signed sample when registering the webhook. Unknown samples cannot alter any booking.
    if (!row?.provider_data?.order_code) return { success: true, ignored: true };
    if (row.provider_data.link_id && row.provider_data.link_id !== data.paymentLinkId) throw new BadRequestException('Mã liên kết thanh toán không khớp.');
    // Even a valid webhook must be reconciled against the provider's aggregate receipt (supports partial transfers).
    await this.reconcile(row);
    return { success: true };
  }
  private async applyState(paymentId: number, state: any) {
    const original = await this.db.getRepository(Payment).findOneByOrFail({ id: paymentId });
    const expectedAmount = Number(original.provider_data?.demo_amount ?? original.amount);
    if (Number(state.orderCode) !== original.provider_data?.order_code || Number(state.amount) !== expectedAmount || !state.id || (original.provider_data.link_id && state.id !== original.provider_data.link_id)) throw new BadRequestException('Giao dịch PayOS không khớp với đơn đã lưu.');
    if (state.status === 'PAID' && (!Number.isFinite(Number(state.amountPaid)) || Number(state.amountPaid) < expectedAmount || Number(state.amountRemaining) !== 0)) throw new BadRequestException('PayOS chưa xác nhận đủ tiền của đơn.');
    let receipt: { to: string; code: string; amount: number; demoValue?: number; review: boolean } | null = null;
    let pinBookingId: number | null = null;
    await this.db.transaction(async manager => {
      const bookedRooms = await manager.getRepository(BookingRoom).findBy({ bookings_id: original.booking_id });
      for (const id of [...new Set(bookedRooms.map(r => r.room_types_id))].sort((a, b) => a - b)) await manager.getRepository(RoomType).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      const booking = await manager.getRepository(Booking).findOne({ where: { id: original.booking_id }, relations: ['customer'], lock: { mode: 'pessimistic_write' } });
      const row = await manager.getRepository(Payment).findOne({ where: { id: paymentId }, lock: { mode: 'pessimistic_write' } });
      if (['paid', 'refunded', 'partially_refunded'].includes(row.payment_status)) return; // webhook/return/poll replay
      const received = Number(state.amountPaid);
      const captured = Number(row.provider_data.received_amount || 0);
      if (!Number.isSafeInteger(received) || received < 0) throw new BadRequestException('Số tiền PayOS không hợp lệ.');
      const delta = Math.max(0, received - captured);
      const ledger = await manager.getRepository(Transaction).findBy({ booking_id: booking.id });
      const demoAmount = Number(row.provider_data.demo_amount || 0);
      if (delta > 0) {
        if (!ledger.length) {
          const legacy = await manager.getRepository(Payment).findBy({ booking_id: booking.id, payment_status: 'paid' });
          for (const other of legacy.filter(p => p.id !== row.id)) await manager.getRepository(Transaction).save(manager.getRepository(Transaction).create({ booking_id: booking.id, type: TransactionType.PAYMENT, amount: other.amount, payment_method: 'legacy_payment', transaction_code: `PAYMENT_${other.id}`, note: 'Đối soát khoản thu đã lưu' }));
        }
        // Demo mode collects a small PayOS amount but credits the real booking value,
        // so confirmation, PIN release and refunds keep working.
        const credited = Number(row.provider_data.demo_credited || 0);
        const demoPaidInFull = demoAmount > 0 && received >= demoAmount;
        const ledgerAmount = demoAmount > 0
          ? (demoPaidInFull ? Math.max(0, Number(original.amount) - credited) : 0)
          : delta;
        if (demoAmount > 0) row.provider_data.demo_credited = credited + ledgerAmount;
        if (ledgerAmount > 0) {
          await manager.getRepository(Transaction).save(manager.getRepository(Transaction).create({ booking_id: booking.id, type: TransactionType.PAYMENT, amount: ledgerAmount, payment_method: demoAmount > 0 ? 'payos_demo' : 'payos', transaction_code: `${row.transaction_id}:${received}`, note: demoAmount > 0 ? `PayOS đã thu ${demoAmount.toLocaleString('vi-VN')} đ, ghi nhận ${ledgerAmount.toLocaleString('vi-VN')} đ giá trị đơn demo` : 'Khoản thu đã đối soát PayOS' }));
        }
      }
      row.provider_data = { ...row.provider_data, received_amount: Math.max(captured, received), provider_status: state.status, link_id: state.id };
      if (booking.booking_status===BookingStatus.CANCELLED && (booking.checkout_data as any)?.closure) {
        const paid=await manager.getRepository(Transaction).findBy({booking_id:booking.id});
        const refunds=await manager.getRepository(Refund).findBy({booking_id:booking.id});
        const amount=customerNetPaid([],paid,refunds);
        if(amount>0) await creditClosure(manager,booking,amount,'LATE-'+row.id+'-'+received,'Hoàn khoản thanh toán đến sau lịch đóng cửa');
        row.payment_status=state.status==='PAID'?'refunded':'failed';
        await manager.getRepository(Payment).save(row);
        return;
      }
      if (state.status !== 'PAID') {
        if (['CANCELLED', 'EXPIRED'].includes(state.status)) {
          row.payment_status = 'failed'; row.provider_data.review_required = received > 0;
          const reserved = Number(row.provider_data.wallet_reserved || 0);
          if (reserved > 0) {
            const customer = await manager.getRepository(Customer).findOne({ where: { id: booking.customer_id }, lock: { mode: 'pessimistic_write' } });
            customer.wallet_reserved = Math.max(0, Number(customer.wallet_reserved) - reserved);
            await manager.getRepository(Customer).save(customer);
            row.provider_data.wallet_reserved = 0;
          }
        }
        await manager.getRepository(Payment).save(row);
        if (delta > 0) await manager.getRepository(AuditLog).save(manager.getRepository(AuditLog).create({ actor: 'payos', action: 'PAYMENT_PARTIAL_RECEIPT', entity_type: 'BOOKINGS', entity_id: booking.id, new_value: JSON.stringify({ payment_id: row.id, received_amount: received, provider_status: state.status }) }));
        return;
      }
      const now = new Date();
      const walletAmount = Number(row.provider_data.wallet_reserved || 0);
      if (walletAmount > 0) {
        const customer = await manager.getRepository(Customer).findOne({ where: { id: booking.customer_id }, lock: { mode: 'pessimistic_write' } });
        if (Number(customer.wallet_reserved) < walletAmount || Number(customer.wallet_balance) < walletAmount) throw new ConflictException('Số dư đã giữ không còn khớp. Cần kiểm tra giao dịch.');
        customer.wallet_reserved = Number(customer.wallet_reserved) - walletAmount;
        customer.wallet_balance = Number(customer.wallet_balance) - walletAmount;
        await manager.getRepository(Customer).save(customer);
        await manager.getRepository(Transaction).save(manager.getRepository(Transaction).create({ booking_id: booking.id, type: TransactionType.PAYMENT, amount: walletAmount, payment_method: 'customer_wallet', transaction_code: `WALLET_PAYMENT_${booking.id}_${row.id}`, note: 'Thanh toán bằng số dư khách hàng' }));
      }
      const existingPayments = await manager.getRepository(Payment).findBy({ booking_id: booking.id });
      const existingLedger = await manager.getRepository(Transaction).findBy({ booking_id: booking.id });
      const existingRefunds = await manager.getRepository(Refund).findBy({ booking_id: booking.id });
      const sufficient = customerNetPaid(existingPayments, existingLedger, existingRefunds) >= Number(booking.total_price);
      const available=await this.inventory.available([...new Set(bookedRooms.map(r=>r.room_types_id))],booking.booked_start_time,booking.booked_end_time,manager,booking.id);
      const requiredTypes=[...new Set(bookedRooms.map(r=>r.room_types_id))];
      const roomStillAvailable=bookedRooms.every(line=>!line.room_id||available.some(u=>u.room.id===line.room_id))&&requiredTypes.every(type=>available.filter(u=>u.type.id===type).length>=bookedRooms.filter(line=>line.room_types_id===type).length);
      const allocation = planPhysicalRooms(bookedRooms,available);
      const review = !bookedRooms.length || allocation.length!==bookedRooms.length || !roomStillAvailable || !sufficient || booking.booking_status !== BookingStatus.PENDING_PAYMENT || !booking.hold_expires_at || booking.hold_expires_at <= now || row.provider_data.hold_until !== booking.hold_expires_at.toISOString();
      const oldStatus = booking.booking_status;
      row.payment_status = 'paid'; row.paid_at = now;
      row.provider_data = { ...row.provider_data, link_id: state.id, provider_status: 'PAID', review_required: review, received_amount: Number(state.amountPaid) };
      await manager.getRepository(Payment).save(row);
      if (!review) {
        for (const [index,line] of bookedRooms.entries()) {
          if (!line.room_id) await manager.getRepository(BookingRoom).update(line.id,{room_id:allocation[index].id});
        }
        booking.booking_status = BookingStatus.CONFIRMED;
        booking.hold_expires_at = null;
        await manager.getRepository(Booking).save(booking);
        if (booking.voucher_id) await manager.query('UPDATE vouchers SET used_count = used_count + 1 WHERE id = ?', [booking.voucher_id]);
        if (booking.verification_status === 'passed') pinBookingId = booking.id;
      }
      await manager.getRepository(AuditLog).save(manager.getRepository(AuditLog).create({ actor: 'payos', action: review ? 'PAYMENT_REVIEW_REQUIRED' : 'PAYMENT_CONFIRMED', entity_type: 'BOOKINGS', entity_id: booking.id, old_value: JSON.stringify({ booking_status: oldStatus }), new_value: JSON.stringify({ payment_id: row.id, amount: Number(row.amount), received_amount: Number(state.amountPaid), review_required: review, booking_status: booking.booking_status }) }));
      if (booking.customer?.email) receipt = { to: booking.customer.email, code: booking.booking_code, amount: Number(state.amountPaid), demoValue: demoAmount > 0 ? Number(original.amount) : undefined, review };
    });
    if (pinBookingId) {
      try { await this.pinDelivery.ensureAndSend(pinBookingId, 'system'); }
      catch (error) { this.log.warn(`PIN delivery after payment failed for booking ${pinBookingId}: ${(error as Error).message}`); }
    }
    // Email is a notification after commit; an SMTP failure can never roll back or duplicate money.
    if (receipt) {
      const received = receipt.amount.toLocaleString('vi-VN');
      const paymentText = receipt.demoValue == null
        ? `Đồi Bông Gòn đã nhận thanh toán ${received} đ cho đơn ${receipt.code}.`
        : `PayOS đã nhận ${received} đ cho giao dịch demo của đơn ${receipt.code}. Giá trị ghi nhận trong hệ thống demo là ${receipt.demoValue.toLocaleString('vi-VN')} đ.`;
      try { await this.mail.send(receipt.to, `Đã nhận thanh toán · ${receipt.code}`, `${paymentText} ${receipt.review ? 'Đơn cần homestay kiểm tra lại tình trạng giữ phòng. Vui lòng liên hệ hỗ trợ.' : 'Đơn đặt phòng đã được xác nhận.'} Tra cứu thông tin tại ${this.getFrontendOrigin()}/tra-cuu. Mã vào cửa chỉ hiển thị khi đủ điều kiện lưu trú.`); }
      catch { this.log.warn(`Payment ${paymentId}: receipt email was not delivered; payment remains recorded.`); }
    }
  }

  private getFrontendOrigin(): string {
    const raw = this.config.get<string>('FRONTEND_URL', 'http://localhost:5173');
    try {
      const formatted = raw.startsWith('http://') || raw.startsWith('https://') ? raw : `https://${raw}`;
      return new URL(formatted).origin;
    } catch {
      return 'http://localhost:5173';
    }
  }
}
import { nearbyRooms } from '@shared/front-desk';
import type { AvailableRoomUnit } from '../rooms/room-inventory.service';

function planPhysicalRooms(lines: BookingRoom[], available: AvailableRoomUnit[]) {
  return nearbyRooms(lines.map(line => available
    .filter(unit => unit.type.id===line.room_types_id && (!line.room_id || line.room_id===unit.room.id))
    .map(({room}) => ({id:room.id,floor:room.floor,roomNumber:room.room_number}))));
}
