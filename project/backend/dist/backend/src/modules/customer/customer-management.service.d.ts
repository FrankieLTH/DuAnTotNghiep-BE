import { DataSource } from 'typeorm';
import { Booking } from '../../entities/booking.entity';
import { RoomType } from '../../entities/room.entity';
import { CustomerBookingRequestDto, ReviewCustomerRequestDto, UpdateCustomerProfileDto } from './customer.dto';
import { StaffContext } from '../../common/config/permissions.config';
export declare class CustomerManagementService {
    private db;
    constructor(db: DataSource);
    updateProfile(customerId: number, data: UpdateCustomerProfileDto): Promise<{
        customer: import("./customer-profile.service").CustomerProfileView;
    }>;
    ownedBooking(customerId: number, id: number): Promise<Booking>;
    private requestView;
    private refundRequest;
    requests(customerId: number, bookingId: number): Promise<any[]>;
    roomOptions(customerId: number, bookingId: number): Promise<RoomType[]>;
    createRequest(customerId: number, bookingId: number, data: CustomerBookingRequestDto): Promise<{
        id: number;
        status: string;
        message: string;
    }>;
    pins(customerId: number, bookingId: number): Promise<{
        room_number: string;
        pin: string;
        valid_from: Date;
        valid_until: Date;
    }[]>;
    staffRequests(staff: StaffContext): Promise<any[]>;
    reviewRequest(staff: StaffContext, id: number, data: ReviewCustomerRequestDto): Promise<{
        message: string;
    }>;
}
