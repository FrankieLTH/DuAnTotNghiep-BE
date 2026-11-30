import { Repository } from 'typeorm';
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
export declare class AdminService {
    private bookingRepository;
    private paymentRepository;
    private refundRepository;
    private roomRepository;
    private apartmentRepository;
    private userRepository;
    private lockRepository;
    private lockPinRepository;
    constructor(bookingRepository: Repository<Booking>, paymentRepository: Repository<Payment>, refundRepository: Repository<Refund>, roomRepository: Repository<Room>, apartmentRepository: Repository<Apartment>, userRepository: Repository<User>, lockRepository: Repository<Lock>, lockPinRepository: Repository<LockPin>);
    private getPeriodStart;
    private getBucketKey;
    private getBucketLabel;
    getDashboardStats(period?: DashboardPeriod, apartmentId?: number | null): Promise<{
        period: DashboardPeriod;
        apartment_id: number;
        revenue: number;
        booking_count: number;
        vacant_rooms_count: number;
        total_rooms_count: number;
        occupancy_rate: number;
        pending_refunds_count: number;
        upcoming_checkouts_count: number;
        revenue_series: RevenueSeriesItem[];
        branches: {
            id: number;
            name: string;
        }[];
        branch_comparison: {
            apartment_id: number;
            name: string;
            revenue: number;
            booking_count: number;
            total_rooms: number;
            vacant_rooms: number;
            occupancy_rate: number;
        }[];
        checkouts_today: {
            booking_id: number;
            bookingCode: string;
            roomNumber: string;
            branchName: string;
            guestName: string;
            checkoutTime: string;
            bookingStatus: string;
        }[];
        generated_at: string;
    }>;
    getCustomers(): Promise<User[]>;
    toggleCustomerStatus(id: number, status: 'active' | 'blocked'): Promise<{
        message: string;
        id: number;
        status: "active" | "blocked";
    }>;
    getAccessCodes(): Promise<{
        id: number;
        booking_code: string;
        apartment_name: string;
        room_number: string;
        passcode: string;
        lock_status: string;
        valid_from: Date;
        valid_to: Date;
        status: string;
    }[]>;
}
export {};
