import { DataSource } from 'typeorm';
export interface AuditLogDto {
    actor: string;
    action: string;
    entity_type: string;
    entity_id: string | number;
    old_value?: any;
    new_value?: any;
}
export declare class AuditLogService {
    private readonly dataSource;
    private readonly logger;
    constructor(dataSource: DataSource);
    log(dto: AuditLogDto): Promise<void>;
    queryLogs(filters: {
        actor?: string;
        entity_type?: string;
        action?: string;
        from_date?: string;
        to_date?: string;
        limit?: number;
        offset?: number;
    }): Promise<any>;
}
