import { DataSource } from 'typeorm';
import { AuditLogService } from './audit-log.service';
import { StaffContext } from '../../common/config/permissions.config';
export interface CreateCustomerDto {
    full_name: string;
    email: string;
    phone?: string;
}
export interface UpdateCustomerDto {
    full_name?: string;
    email?: string;
    phone?: string;
    date_of_birth?: string | null;
    id_type?: 'cccd' | 'passport' | null;
    id_number?: string | null;
}
export declare class AdminCustomerService {
    private readonly dataSource;
    private readonly auditLogService;
    private readonly logger;
    constructor(dataSource: DataSource, auditLogService: AuditLogService);
    getCustomers(query: {
        search?: string;
        type?: string;
        status?: 'all' | 'active' | 'hidden' | 'blocked';
        page?: number;
        limit?: number;
    }): Promise<{
        items: any;
        total: number;
        page: number;
        limit: number;
        totalPages: number;
    }>;
    getCustomerById(customerId: number): Promise<any>;
    createCustomer(dto: CreateCustomerDto, actor: string): Promise<{
        success: boolean;
        id: any;
        message: string;
    }>;
    updateCustomer(customerId: number, dto: UpdateCustomerDto, actor: string): Promise<{
        success: boolean;
        message: string;
    }>;
    toggleHideCustomer(customerId: number, isHidden: boolean, actor: string): Promise<{
        success: boolean;
        message: string;
    }>;
    toggleBlockCustomer(customerId: number, isBlocked: boolean, reason: string, actor: string): Promise<{
        success: boolean;
        message: string;
    }>;
    getCustomerBookingHistory(customerId: number, staff: StaffContext): Promise<{
        customer: any;
        bookings: any;
    }>;
    mergeDuplicateAccounts(masterId: number, duplicateId: number, actor: string): Promise<{
        success: boolean;
        message: string;
    }>;
    resendActivationInvite(customerId: number, actor: string): Promise<{
        success: boolean;
        message: string;
    }>;
}
