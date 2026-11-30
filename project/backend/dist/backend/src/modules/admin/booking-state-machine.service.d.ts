import { DataSource, QueryRunner } from 'typeorm';
import { BookingStatus } from '@shared/index';
import { AuditLogService } from './audit-log.service';
import { RealtimeSyncService } from './realtime-sync.service';
export interface StateTransitionResult {
    bookingId: number;
    oldStatus: BookingStatus;
    newStatus: BookingStatus;
    success: boolean;
}
export declare class BookingStateMachineService {
    private readonly dataSource;
    private readonly auditLogService;
    private readonly realtimeSyncService;
    private readonly logger;
    constructor(dataSource: DataSource, auditLogService: AuditLogService, realtimeSyncService: RealtimeSyncService);
    transitionStatus(bookingId: number, targetStatus: BookingStatus, actor: string, options?: {
        actorId?: number;
        actionReason?: string;
        customData?: Record<string, any>;
        existingQueryRunner?: QueryRunner;
    }): Promise<StateTransitionResult>;
}
