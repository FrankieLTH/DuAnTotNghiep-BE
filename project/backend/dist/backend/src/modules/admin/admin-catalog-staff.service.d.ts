import { DataSource } from 'typeorm';
import { AuditLogService } from './audit-log.service';
import { StaffRole } from '../../common/config/permissions.config';
export declare class AdminCatalogStaffService {
    private readonly dataSource;
    private readonly auditLogService;
    private readonly logger;
    constructor(dataSource: DataSource, auditLogService: AuditLogService);
    getRoomTypes(): Promise<any>;
    saveRoomType(data: any, actor: string): Promise<{
        success: boolean;
        id: any;
    }>;
    getPrices(): Promise<any>;
    savePrice(data: any, actor: string): Promise<{
        success: boolean;
        id: any;
    }>;
    getExtraFees(): Promise<any>;
    saveExtraFee(data: any, actor: string): Promise<{
        success: boolean;
        extra_fee_id: any;
    }>;
    getVouchers(): Promise<any>;
    saveVoucher(data: any, actor: string): Promise<{
        success: boolean;
        id: any;
    }>;
    getServices(): Promise<any>;
    saveService(data: any, actor: string): Promise<{
        success: boolean;
        services_id: any;
    }>;
    getStaffList(): Promise<any>;
    private generateTemporaryPassword;
    private normalizeStaffRole;
    createStaff(data: any, actor: string): Promise<{
        success: boolean;
        staff_id: any;
        temporary_password: string;
    }>;
    updateStaffProfile(staffId: number, data: any, actor: string): Promise<{
        success: boolean;
        staff_id: number;
    }>;
    resetStaffPassword(staffId: number, actor: string): Promise<{
        success: boolean;
        staff_id: number;
        temporary_password: string;
    }>;
    updateStaffRoleOrBlock(staffId: number, data: {
        role_id?: number;
        is_blocked?: boolean;
    }, callerRole: StaffRole, actor: string): Promise<{
        success: boolean;
        message: string;
    }>;
}
