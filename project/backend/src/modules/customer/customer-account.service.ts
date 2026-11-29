import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Customer } from '../../entities/user.entity';
import { Booking, Payment } from '../../entities/booking.entity';
import { GuestType } from '@shared/enums';
import { bangkokDateString } from '../../common/utils/bangkok-date';
import { CustomerAuthService } from './customer-auth.service';

@Injectable()
export class CustomerAccountService {
  constructor(private db: DataSource, private auth: CustomerAuthService) {}

  /**
   * Activate a passwordless account from a booking that has already been paid.
   * The account always belongs to the booker, never to a guest booked on their behalf.
   */
  async activateFromBooking(customerId: number, bookingId: number) {
    const result = await this.db.transaction(async manager => {
      const customer = await manager.getRepository(Customer)
        .createQueryBuilder('c')
        .where('c.customer_id = :id', { id: customerId })
        .setLock('pessimistic_write')
        .getOne();
      if (!customer) throw new NotFoundException('Không tìm thấy tài khoản.');
      if (customer.is_blocked || customer.is_hidden) throw new ForbiddenException('Tài khoản không khả dụng.');
      if (customer.account_created_at) return { customer, activated: false };

      const booking = await manager.getRepository(Booking).findOne({
        where: { id: bookingId, customer_id: customerId },
        relations: ['guests'],
      });
      if (!booking) throw new NotFoundException('Không tìm thấy đơn đặt phòng.');

      const paid = await manager.getRepository(Payment)
        .createQueryBuilder('p')
        .where('p.booking_id = :id', { id: bookingId })
        .andWhere('p.payment_status = :status', { status: 'paid' })
        .getCount();
      if (!paid) throw new ConflictException('Đơn đặt phòng chưa được thanh toán. Vui lòng hoàn tất thanh toán trước khi tạo tài khoản.');

      const booker = (booking.checkout_data as any)?.booker || {};
      customer.full_name = String(booker.full_name || customer.full_name || '').trim() || customer.full_name;
      customer.phone = String(booker.phone || customer.phone || '').trim();

      // Only the person who made the booking becomes the account holder.
      // If they are not staying, the booking has no primary guest for them,
      // so identity fields stay empty and can be filled in the profile later.
      const primary = booking.guests?.find(guest => guest.guest_type === GuestType.PRIMARY);
      if (primary) {
        if (primary.date_of_birth) customer.date_of_birth = bangkokDateString(new Date(primary.date_of_birth));
        if (primary.doc_type === 'cccd' || primary.doc_type === 'passport') customer.id_type = primary.doc_type;
        if (primary.doc_number) customer.id_number = primary.doc_number;
      }

      // MySQL DATETIME stores whole seconds and may round a Date with
      // milliseconds. Truncate before saving so the token's `av` claim keeps
      // matching the value loaded by authenticate immediately afterwards.
      const activatedAt = new Date();
      activatedAt.setMilliseconds(0);
      customer.account_created_at = activatedAt;
      customer.email_verified_at = activatedAt;
      await manager.getRepository(Customer).save(customer);
      return { customer, activated: true };
    });

    const session = await this.auth.issueSession(result.customer, 'account');
    return { ...session, activated: result.activated };
  }
}
