import { LocksService } from './locks.service';
import { CustomerManagementService } from '../customer/customer-management.service';
export declare class LocksController {
    private readonly locksService;
    private readonly customers;
    constructor(locksService: LocksService, customers: CustomerManagementService);
    selfCheckIn(body: {
        booking_id: number;
        guests_list: any[];
    }, req: any): Promise<{
        message: string;
        booking_id: number;
        check_in_actual: Date;
    }>;
    getMyPasscode(booking_id: number, req: any): Promise<{
        room_number: string;
        pin: string;
        valid_from: Date;
        valid_until: Date;
    }[]>;
    earlyCheckOut(body: {
        booking_id: number;
    }, req: any): Promise<{
        message: string;
        booking_id: number;
        room_status: string;
    }>;
    remoteUnlock(body: {
        lock_id: number;
    }): Promise<{
        message: string;
        lock_id: number;
        cloud_lock_id: string;
        status: string;
        timestamp: Date;
    }>;
    handleTTLockWebhook(body: any): Promise<{
        success: boolean;
        message: string;
    }>;
}
