import { DataSource } from 'typeorm';
import { AuditLogService } from './audit-log.service';
export interface RetentionConfig {
    photoDeleteGraceDaysAfterCheckout: number;
    dataAnonymizeMonthsAfterCheckout: number;
}
export interface RetentionJobLog {
    id: string;
    job_type: 'PHOTO_CLEANUP' | 'ANONYMIZATION';
    executed_at: string;
    records_processed: number;
    status: 'SUCCESS' | 'FAILED';
    details: string;
}
export declare class RetentionJobsService {
    private readonly dataSource;
    private readonly auditLogService;
    private readonly logger;
    private config;
    private jobExecutionLogs;
    constructor(dataSource: DataSource, auditLogService: AuditLogService);
    getConfig(): RetentionConfig;
    updateConfig(newConfig: Partial<RetentionConfig>, actor: string): {
        success: boolean;
        config: RetentionConfig;
    };
    getRetentionDashboardStats(): Promise<{
        stats: {
            deleted_photos_count: number;
            pending_photo_deletions_count: number;
            anonymized_guests_count: number;
            upcoming_anonymization_count: number;
            retention_config: RetentionConfig;
        };
        execution_logs: RetentionJobLog[];
    }>;
    runPhotoCleanupJob(actor?: string): Promise<RetentionJobLog>;
    runAnonymizationJob(actor?: string): Promise<RetentionJobLog>;
    generateSignedDocUrl(guestId: number, imageType: 'front' | 'back', actor: string, rawUrl?: string | null): string;
}
