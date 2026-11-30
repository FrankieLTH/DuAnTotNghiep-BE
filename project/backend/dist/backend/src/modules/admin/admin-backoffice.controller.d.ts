import { StaffContext } from '../../common/config/permissions.config';
import { AdminCatalogStaffService } from './admin-catalog-staff.service';
export declare class AdminBackofficeController {
    private readonly catalogStaffService;
    constructor(catalogStaffService: AdminCatalogStaffService);
    createStaff(body: any, staff: StaffContext): Promise<{
        success: boolean;
        staff_id: any;
        temporary_password: string;
    }>;
    updateStaffProfile(id: number, body: any, staff: StaffContext): Promise<{
        success: boolean;
        staff_id: number;
    }>;
    resetStaffPassword(id: number, staff: StaffContext): Promise<{
        success: boolean;
        staff_id: number;
        temporary_password: string;
    }>;
}
