import { StaffContext } from '../../common/config/permissions.config';
import { AdminService, DashboardPeriod } from './admin.service';
export declare class AdminDashboardController {
    private readonly adminService;
    constructor(adminService: AdminService);
    stats(staff: StaffContext, periodRaw?: string, apartmentIdRaw?: string): Promise<{
        period: DashboardPeriod;
        apartment_id: number;
        revenue: number;
        booking_count: number;
        vacant_rooms_count: number;
        total_rooms_count: number;
        occupancy_rate: number;
        pending_refunds_count: number;
        upcoming_checkouts_count: number;
        revenue_series: {
            key: string;
            label: string;
            total: number;
            by_branch: Record<string, number>;
        }[];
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
}
