import { CustomerManagementService } from '../customer/customer-management.service';
import { ReviewCustomerRequestDto } from '../customer/customer.dto';
import { StaffContext } from '../../common/config/permissions.config';
import { AdminBookingService } from './admin-booking.service';
import { RealtimeSyncService } from './realtime-sync.service';
import { AutoRoomAssignmentService } from './auto-room-assignment.service';
import { RetentionJobsService } from './retention-jobs.service';
import { AdminCustomerService, CreateCustomerDto, UpdateCustomerDto } from './admin-customer.service';
import { AdminLockPinService } from './admin-lock-pin.service';
import { AdminCatalogStaffService } from './admin-catalog-staff.service';
import { AuditLogService } from './audit-log.service';
import { AdminBranchService, CreateBranchDto, UpdateBranchDto } from './admin-branch.service';
import { AdminRoomService, CreateRoomTypeDto, UpdateRoomTypeDto, CreateRoomDto, UpdateRoomDto, NewBatchCreateRoomsDto, CreateRoomBlockDto, BulkFeatureDto, BulkGroupDto, CreateRoomGroupDto, CreateRoomFeatureDto } from './admin-room.service';
export declare class AdminController {
    private readonly customerManagement;
    private readonly bookingService;
    private readonly autoAssignService;
    private readonly retentionService;
    private readonly customerService;
    private readonly lockPinService;
    private readonly catalogStaffService;
    private readonly auditLogService;
    private readonly branchService;
    private readonly roomService;
    private readonly realtimeSyncService;
    constructor(customerManagement: CustomerManagementService, bookingService: AdminBookingService, autoAssignService: AutoRoomAssignmentService, retentionService: RetentionJobsService, customerService: AdminCustomerService, lockPinService: AdminLockPinService, catalogStaffService: AdminCatalogStaffService, auditLogService: AuditLogService, branchService: AdminBranchService, roomService: AdminRoomService, realtimeSyncService: RealtimeSyncService);
    customerRequests(staff: StaffContext): Promise<any[]>;
    reviewCustomerRequest(staff: StaffContext, id: number, body: ReviewCustomerRequestDto): Promise<{
        message: string;
    }>;
    getBranches(staff: StaffContext): Promise<any>;
    getBranchById(id: number, staff: StaffContext): Promise<any>;
    createBranch(dto: CreateBranchDto, staff: StaffContext): Promise<{
        success: boolean;
        id: any;
        message: string;
    }>;
    updateBranch(id: number, dto: UpdateBranchDto, staff: StaffContext): Promise<{
        success: boolean;
        message: string;
    }>;
    hideBranch(id: number, staff: StaffContext): Promise<{
        success: boolean;
        message: string;
    }>;
    activateBranch(id: number, staff: StaffContext): Promise<{
        success: boolean;
        message: string;
    }>;
    getRoomTypes(apartmentId?: number, staff?: StaffContext): Promise<any>;
    getRoomTypeById(id: number, staff?: StaffContext): Promise<any>;
    createRoomType(dto: CreateRoomTypeDto, staff: StaffContext): Promise<{
        success: boolean;
        id: any;
        message: string;
    }>;
    updateRoomType(id: number, dto: UpdateRoomTypeDto, staff: StaffContext): Promise<{
        success: boolean;
        message: string;
    }>;
    hideRoomType(id: number, staff: StaffContext): Promise<{
        success: boolean;
        message: string;
    }>;
    deleteRoomType(id: number, staff: StaffContext): Promise<{
        success: boolean;
        message: string;
    }>;
    getAvailableLocks(): Promise<any>;
    getRooms(apartmentId?: number, roomTypeId?: number, status?: 'available' | 'maintenance', isHidden?: string, staff?: StaffContext): Promise<any>;
    getRoomById(id: number, staff: StaffContext): Promise<any>;
    createRoom(dto: CreateRoomDto, staff: StaffContext): Promise<{
        success: boolean;
        room_id: any;
        message: string;
    }>;
    batchCreateRooms(dto: any, dryRun: string, staff: StaffContext): Promise<{
        success: boolean;
        totalPlanned: number;
        errors: {
            group: string;
            roomNumber: string;
            code: string;
            message: string;
        }[];
        plan: import("@shared/rooms").BatchRoomPlan[];
        createdCount?: undefined;
        createdRooms?: undefined;
        message?: undefined;
    } | {
        success: boolean;
        createdCount: number;
        createdRooms: string[];
        message: string;
    }>;
    newBatchCreateRooms(dto: NewBatchCreateRoomsDto, dryRun: string, staff: StaffContext): Promise<{
        success: boolean;
        totalPlanned: number;
        errors: {
            group: string;
            roomNumber: string;
            code: string;
            message: string;
        }[];
        plan: import("@shared/rooms").BatchRoomPlan[];
        createdCount?: undefined;
        createdRooms?: undefined;
        message?: undefined;
    } | {
        success: boolean;
        createdCount: number;
        createdRooms: string[];
        message: string;
        totalPlanned?: undefined;
        errors?: undefined;
        plan?: undefined;
    }>;
    updateRoom(id: number, dto: UpdateRoomDto, staff: StaffContext): Promise<{
        success: boolean;
        message: string;
    }>;
    deleteRoom(id: number, staff: StaffContext): Promise<{
        success: boolean;
        message: string;
    }>;
    updateHousekeeping(id: number, housekeeping: 'clean' | 'dirty', staff: StaffContext): Promise<{
        success: boolean;
        message: string;
    }>;
    updateRoomStatus(id: number, status: 'available' | 'maintenance', _reason: string, staff: StaffContext): Promise<{
        success: boolean;
        message: string;
        warning: any;
    }>;
    hideRoom(id: number, staff: StaffContext): Promise<{
        success: boolean;
        message: string;
    }>;
    unhideRoom(id: number, staff: StaffContext): Promise<{
        success: boolean;
        message: string;
    }>;
    assignLock(id: number, lockId: number | null, staff: StaffContext): Promise<{
        success: boolean;
        message: string;
    }>;
    getRoomGroups(onlyActive?: string): Promise<any>;
    createRoomGroup(dto: CreateRoomGroupDto, staff: StaffContext): Promise<{
        success: boolean;
        id: any;
        message: string;
    }>;
    updateRoomGroup(id: number, name: string, staff: StaffContext): Promise<{
        success: boolean;
        message: string;
    }>;
    toggleRoomGroup(id: number, staff: StaffContext): Promise<{
        success: boolean;
        is_active: boolean;
        message: string;
    }>;
    getRoomFeatures(onlyActive?: string): Promise<any>;
    createRoomFeature(dto: CreateRoomFeatureDto, staff: StaffContext): Promise<{
        success: boolean;
        id: any;
        message: string;
    }>;
    updateRoomFeature(id: number, dto: Partial<CreateRoomFeatureDto>, staff: StaffContext): Promise<{
        success: boolean;
        message: string;
    }>;
    toggleRoomFeature(id: number, staff: StaffContext): Promise<{
        success: boolean;
        is_active: boolean;
        message: string;
    }>;
    getRoomBlocks(id: number, staff: StaffContext): Promise<any>;
    createRoomBlock(id: number, dto: CreateRoomBlockDto, staff: StaffContext): Promise<{
        success: boolean;
        conflict: boolean;
        affected_bookings: any;
        message: string;
        block_id?: undefined;
    } | {
        success: boolean;
        block_id: any;
        message: string;
        conflict?: undefined;
        affected_bookings?: undefined;
    }>;
    deleteRoomBlock(id: number, blockId: number, staff: StaffContext): Promise<{
        success: boolean;
        message: string;
    }>;
    bulkAssignFeatures(dto: BulkFeatureDto, staff: StaffContext): Promise<{
        success: boolean;
        count: any;
        message: string;
    }>;
    bulkAssignGroup(dto: BulkGroupDto, staff: StaffContext): Promise<{
        success: boolean;
        count: number;
        message: string;
    }>;
    getDateCounts(apartmentId?: number): Promise<{
        today: number;
        upcoming: number;
    }>;
    getBookings(tab?: 'pending_payment' | 'confirmed' | 'expired' | 'cancelled', subStatus?: any, apartmentId?: number, bookingType?: any, checkInFrom?: string, checkInTo?: string, roomTypeId?: number, source?: any, isWaitingInfo?: string, search?: string, page?: number, limit?: number, sortBy?: string, sortOrder?: 'ASC' | 'DESC', dateView?: 'all' | 'today' | 'upcoming', dateSub?: any, from?: string, to?: string, staff?: StaffContext): Promise<{
        tab: "pending_payment" | "confirmed" | "expired" | "cancelled";
        total: number;
        page: number;
        limit: number;
        total_pages: number;
        items: any;
    }>;
    getBookingRealtimeAlerts(staff: StaffContext): Promise<{
        new_pending_bookings: any;
        near_expiry_holds: any;
        timestamp: string;
    }>;
    calculateQuote(body: any): Promise<{
        room_type_id: any;
        room_type_name: any;
        base_price: number;
        max_occupancy: any;
        nights: number;
        raw_total: number;
        final_total: number;
        available_rooms: number;
        has_available_room: boolean;
    }>;
    manualHoldBooking(body: any, staff: StaffContext): Promise<{
        booking_id: any;
        booking_code: string;
        hold_expires_at: Date;
        total_price: number;
    }>;
    getBookingDetail(id: number, staff: StaffContext): Promise<any>;
    getGuestDocSignedUrl(id: number, guestId: number, side: 'front' | 'back', staff: StaffContext): Promise<{
        is_deleted: boolean;
        message: string;
        signed_url: any;
        expires_in_seconds?: undefined;
    } | {
        is_deleted: boolean;
        signed_url: string;
        expires_in_seconds: number;
        message?: undefined;
    }>;
    recordCounterPayment(id: number, body: any, staff: StaffContext): Promise<{
        success: boolean;
        booking_id: number;
        status: import("@shared/enums").BookingStatus;
        message: string;
    }>;
    fillGuestInfo(id: number, guests: any[], staff: StaffContext): Promise<{
        success: boolean;
        all_valid: boolean;
        verification_status: string;
    }>;
    editBooking(id: number, body: any, staff: StaffContext): Promise<{
        success: boolean;
        message: string;
    }>;
    editBookingDetails(id: number, body: any, staff: StaffContext): Promise<{
        success: boolean;
        message: string;
    }>;
    changeBookingRoom(id: number, body: any, staff: StaffContext): Promise<{
        success: boolean;
        message: string;
    }>;
    cancelBooking(id: number, reason: string, staff: StaffContext): Promise<{
        success: boolean;
        message: string;
    }>;
    cancelUnpaidBooking(id: number, reason: string, staff: StaffContext): Promise<{
        success: boolean;
        message: string;
    }>;
    extendHoldTime(id: number, staff: StaffContext): Promise<{
        success: boolean;
        booking_id: number;
        hold_expires_at: Date;
        message: string;
    }>;
    checkIn(id: number, staff: StaffContext): Promise<{
        success: boolean;
        booking_id: number;
        check_in_actual: Date;
    }>;
    checkOut(id: number, staff: StaffContext): Promise<{
        success: boolean;
        booking_id: number;
        check_out_actual: Date;
    }>;
    expireOverdueHolds(): Promise<{
        expired_count: number;
    }>;
    streamEvents(apartmentId?: number, customerId?: number, staff?: StaffContext): import("rxjs").Observable<{
        data: import("./realtime-sync.service").DomainEvent;
    }>;
    pollEvents(since?: string, apartmentId?: number, customerId?: number, staff?: StaffContext): import("./realtime-sync.service").DomainEvent[];
    triggerAutoAssign(bookingId: number, req: any): Promise<{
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
    setRoomMaintenance(roomId: number, req: any): Promise<{
        room_id: number;
        status: string;
        affected_count: any;
        results: any[];
    }>;
    getEmergencyAlerts(): Promise<import("./auto-room-assignment.service").EmergencyAlert[]>;
    dismissEmergencyAlert(alertId: string): Promise<{
        success: boolean;
        alertId: string;
    }>;
    getVerificationQueue(): Promise<any>;
    reviewGuestDocument(body: {
        booking_id: number;
        guest_id: number;
        decision: 'passed' | 'rejected';
        notes?: string;
        corrected_data?: {
            name?: string;
            date_of_birth?: string;
            doc_number?: string;
        };
    }, req: any): Promise<{
        success: boolean;
        decision: "passed" | "rejected";
        guest_id: number;
        booking_id: number;
    }>;
    getUnmaskedGuestDoc(guestId: number, req: any): Promise<{
        guest_id: any;
        full_name: any;
        doc_type: any;
        doc_number: any;
    }>;
    getSignedDocUrl(guestId: number, type: 'front' | 'back', rawUrl: string, req: any): Promise<{
        signed_url: string;
    }>;
    getRetentionDashboard(): Promise<{
        stats: {
            deleted_photos_count: number;
            pending_photo_deletions_count: number;
            anonymized_guests_count: number;
            upcoming_anonymization_count: number;
            retention_config: import("./retention-jobs.service").RetentionConfig;
        };
        execution_logs: import("./retention-jobs.service").RetentionJobLog[];
    }>;
    runPhotoCleanupJob(req: any): Promise<import("./retention-jobs.service").RetentionJobLog>;
    runAnonymizationJob(req: any): Promise<import("./retention-jobs.service").RetentionJobLog>;
    getRetentionConfig(): Promise<import("./retention-jobs.service").RetentionConfig>;
    updateRetentionConfig(body: any, req: any): Promise<{
        success: boolean;
        config: import("./retention-jobs.service").RetentionConfig;
    }>;
    getCustomers(search?: string, status?: 'all' | 'active' | 'hidden' | 'blocked', page?: number, limit?: number): Promise<{
        items: any;
        total: number;
        page: number;
        limit: number;
        totalPages: number;
    }>;
    getCustomerById(id: number): Promise<any>;
    createCustomer(dto: CreateCustomerDto, staff: StaffContext): Promise<{
        success: boolean;
        id: any;
        message: string;
    }>;
    updateCustomer(id: number, dto: UpdateCustomerDto, staff: StaffContext): Promise<{
        success: boolean;
        message: string;
    }>;
    toggleHideCustomer(id: number, isHidden: boolean, staff: StaffContext): Promise<{
        success: boolean;
        message: string;
    }>;
    getCustomerHistory(id: number, staff: StaffContext): Promise<{
        customer: any;
        bookings: any;
    }>;
    toggleBlockCustomer(id: number, block: boolean, reason: string, req: any): Promise<{
        success: boolean;
        message: string;
    }>;
    mergeDuplicateAccounts(masterId: number, duplicateId: number, req: any): Promise<{
        success: boolean;
        message: string;
    }>;
    resendActivationInvite(id: number, req: any): Promise<{
        success: boolean;
        message: string;
    }>;
    getLockPins(status?: string, search?: string): Promise<any>;
    issueOrRegeneratePin(bookingId: number, lockId: number, req: any): Promise<{
        success: boolean;
        booking_id: number;
        lock_id: number;
        pin: string;
        status: string;
        email_sent: boolean;
        email: any;
        message: string;
    }>;
    revokePin(bookingId: number, reason: string, req: any): Promise<{
        success: boolean;
        booking_id: number;
        status: string;
        message: string;
    }>;
    resendPinEmail(bookingId: number, req: any): Promise<{
        success: boolean;
        email: any;
        room_number: any;
        message: string;
    }>;
    getCatalogRoomTypes(): Promise<any>;
    saveRoomType(body: any, req: any): Promise<{
        success: boolean;
        id: any;
    }>;
    getPrices(): Promise<any>;
    savePrice(body: any, req: any): Promise<{
        success: boolean;
        id: any;
    }>;
    getExtraFees(): Promise<any>;
    saveExtraFee(body: any, req: any): Promise<{
        success: boolean;
        extra_fee_id: any;
    }>;
    getVouchers(): Promise<any>;
    saveVoucher(body: any, req: any): Promise<{
        success: boolean;
        id: any;
    }>;
    getServices(): Promise<any>;
    saveService(body: any, req: any): Promise<{
        success: boolean;
        services_id: any;
    }>;
    getStaffList(): Promise<any>;
    updateStaff(id: number, body: {
        role_id?: number;
        is_blocked?: boolean;
    }, req: any): Promise<{
        success: boolean;
        message: string;
    }>;
    getAuditLogs(actor?: string, entityType?: string, action?: string, fromDate?: string, toDate?: string, limit?: number, offset?: number): Promise<any>;
}
