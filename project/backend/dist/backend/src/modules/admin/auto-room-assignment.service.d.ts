import { DataSource } from 'typeorm';
import { AuditLogService } from './audit-log.service';
export interface EmergencyAlert {
    id: string;
    booking_id: number;
    booking_code?: string;
    room_types_id: number;
    room_type_name?: string;
    previous_room_id: number;
    reason: string;
    created_at: string;
    severity: 'URGENT' | 'HIGH';
}
export declare class AutoRoomAssignmentService {
    private readonly dataSource;
    private readonly auditLogService;
    private readonly logger;
    private emergencyAlerts;
    constructor(dataSource: DataSource, auditLogService: AuditLogService);
    assignRoomsOnPaymentSuccess(bookingId: number, actor?: string): Promise<{
        message: string;
        booking_id: number;
        success?: undefined;
        status?: undefined;
        assigned_rooms?: undefined;
    } | {
        success: boolean;
        booking_id: number;
        status: string;
        assigned_rooms: {
            booking_room_id: number;
            room_types_id: number;
            room_id: number;
            room_number: string;
        }[];
        message?: undefined;
    }>;
    handleRoomMaintenance(roomId: number, actor?: string): Promise<{
        room_id: number;
        status: string;
        affected_count: any;
        results: any[];
    }>;
    getEmergencyAlerts(): EmergencyAlert[];
    dismissAlert(alertId: string): {
        success: boolean;
        alertId: string;
    };
}
