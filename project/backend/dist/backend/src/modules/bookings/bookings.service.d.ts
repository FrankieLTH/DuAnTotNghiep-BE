import { Repository } from 'typeorm';
import { Booking, Voucher, LockPin } from '../../entities/booking.entity';
import { Room } from '../../entities/room.entity';
export declare class BookingsService {
    private bookingRepository;
    private voucherRepository;
    private lockPinRepository;
    private roomRepository;
    constructor(bookingRepository: Repository<Booking>, voucherRepository: Repository<Voucher>, lockPinRepository: Repository<LockPin>, roomRepository: Repository<Room>);
    applyVoucher(code: string, orderValue: number): Promise<{
        voucher_id: number;
        code: string;
        title: string;
        discount_amount: number;
        final_price: number;
    }>;
    createBooking(data: {
        user_id?: number;
        room_id: number;
        voucher_code?: string;
        booking_type?: string;
        booked_start_time: string;
        booked_end_time: string;
        guests_list?: any[];
    }): Promise<{
        message: string;
        booking_id: number;
        booking_code: string;
        total_price: number;
        discount_amount: number;
        booking_status: import("@shared/enums").BookingStatus;
    }>;
    getUserBookings(userId: number): Promise<any[]>;
    getBookingById(id: number, userId?: number): Promise<{
        id: number;
        booking_code: string;
        room_id: number;
        room_number: string;
        apartment_name: string;
        address: string;
        guests_list: any;
        booked_start_time: Date;
        booked_end_time: Date;
        booking_status: import("@shared/enums").BookingStatus;
        total_price: number;
        discount_amount: number;
        passcode: string;
        created_at: Date;
    }>;
    cancelBooking(id: number, reason?: string, userId?: number): Promise<void>;
    getVouchers(): Promise<Voucher[]>;
}
