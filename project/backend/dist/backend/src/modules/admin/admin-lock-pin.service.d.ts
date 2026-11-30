import { DataSource } from 'typeorm';
import { AuditLogService } from './audit-log.service';
import { PinDeliveryService } from '../locks/pin-delivery.service';
export declare class AdminLockPinService {
    private readonly dataSource;
    private readonly auditLogService;
    private readonly pinDelivery;
    private readonly logger;
    constructor(dataSource: DataSource, auditLogService: AuditLogService, pinDelivery: PinDeliveryService);
    getLockPins(filter?: {
        status?: string;
        search?: string;
    }): Promise<any>;
    issueOrRegeneratePin(bookingId: number, lockId: number, actor: string): Promise<{
        success: boolean;
        booking_id: number;
        lock_id: number;
        pin: string;
        status: string;
        email_sent: boolean;
        email: any;
        message: string;
    }>;
    revokePin(bookingId: number, reason: string, actor: string): Promise<{
        success: boolean;
        booking_id: number;
        status: string;
        message: string;
    }>;
    resendPinEmail(bookingId: number, actor: string): Promise<{
        success: boolean;
        email: any;
        room_number: any;
        message: string;
    }>;
}
