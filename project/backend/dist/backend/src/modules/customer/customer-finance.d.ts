import { Payment, Refund, Transaction } from '../../entities/booking.entity';
export declare function customerNetPaid(payments: Payment[], transactions: Transaction[], refunds?: Refund[]): number;
