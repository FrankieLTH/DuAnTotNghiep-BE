import { DataSource } from 'typeorm';
import { AuditLogService } from './audit-log.service';
import { StaffContext } from '../../common/config/permissions.config';
export interface CreateBranchDto {
    name: string;
    address: string;
    hotline: string;
    status?: 'active' | 'hidden';
}
export interface UpdateBranchDto {
    name?: string;
    address?: string;
    hotline?: string;
    status?: 'active' | 'hidden';
}
export declare class AdminBranchService {
    private readonly dataSource;
    private readonly auditLogService;
    private readonly logger;
    private readonly vnPhoneRegex;
    constructor(dataSource: DataSource, auditLogService: AuditLogService);
    getBranches(staff: StaffContext): Promise<any>;
    getBranchById(id: number, staff: StaffContext): Promise<any>;
    createBranch(dto: CreateBranchDto, actor: string): Promise<{
        success: boolean;
        id: any;
        message: string;
    }>;
    updateBranch(id: number, dto: UpdateBranchDto, actor: string): Promise<{
        success: boolean;
        message: string;
    }>;
    hideBranch(id: number, actor: string): Promise<{
        success: boolean;
        message: string;
    }>;
    activateBranch(id: number, actor: string): Promise<{
        success: boolean;
        message: string;
    }>;
}
