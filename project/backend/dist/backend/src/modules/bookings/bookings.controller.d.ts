import { BookingsService } from './bookings.service';
export declare class VouchersController {
    private readonly bookingsService;
    constructor(bookingsService: BookingsService);
    getVouchers(): Promise<import("../../entities/booking.entity").Voucher[]>;
    applyVoucher(body: {
        code: string;
        order_value: number;
    }): Promise<{
        voucher_id: number;
        code: string;
        title: string;
        discount_amount: number;
        final_price: number;
    }>;
}
export declare class BookingsController {
    private readonly bookingsService;
    constructor(bookingsService: BookingsService);
    getVouchers(): Promise<import("../../entities/booking.entity").Voucher[]>;
    applyVoucher(body: {
        code: string;
        order_value: number;
    }): Promise<{
        voucher_id: number;
        code: string;
        title: string;
        discount_amount: number;
        final_price: number;
    }>;
    createBooking(body: {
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
    getMyBookings(req: any): Promise<any[]>;
    getBookingById(id: number, req: any): Promise<{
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
    cancelBooking(id: number, body: {
        reason?: string;
    }, req: any): Promise<void>;
}
