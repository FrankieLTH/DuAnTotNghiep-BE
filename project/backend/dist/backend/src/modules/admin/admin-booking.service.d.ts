import { DataSource } from 'typeorm';
import { BookingStatus, BookingType, BookingSource, DocType, StaffRole } from '@shared/index';
import { AuditLogService } from './audit-log.service';
import { AutoRoomAssignmentService } from './auto-room-assignment.service';
import { RealtimeSyncService } from './realtime-sync.service';
import { BookingStateMachineService } from './booking-state-machine.service';
import { PinDeliveryService } from '../locks/pin-delivery.service';
export interface BookingFilterDto {
    tab?: 'pending_payment' | 'confirmed' | 'expired' | 'cancelled';
    sub_status?: BookingStatus;
    apartment_id?: number;
    booking_type?: BookingType;
    check_in_from?: string;
    check_in_to?: string;
    room_type_id?: number;
    source?: BookingSource;
    is_waiting_info?: boolean;
    search?: string;
    page?: number;
    limit?: number;
    sort_by?: string;
    sort_order?: 'ASC' | 'DESC';
    dateView?: 'all' | 'today' | 'upcoming';
    dateSub?: 'all' | 'checkin' | 'checkout' | 'staying' | 'tomorrow' | '7days' | '30days' | 'custom';
    from?: string;
    to?: string;
}
export interface CurrentStaff {
    id: number;
    role: StaffRole;
    apartment_id: number | null;
    full_name: string;
}
export declare class AdminBookingService {
    private readonly dataSource;
    private readonly auditLogService;
    private readonly autoRoomAssignmentService;
    private readonly realtimeSyncService;
    private readonly stateMachineService;
    private readonly pinDelivery;
    private readonly logger;
    private dateCountsCache;
    constructor(dataSource: DataSource, auditLogService: AuditLogService, autoRoomAssignmentService: AutoRoomAssignmentService, realtimeSyncService: RealtimeSyncService, stateMachineService: BookingStateMachineService, pinDelivery: PinDeliveryService);
    private checkPermission;
    private enforceBranchAccess;
    getBookings(filters: BookingFilterDto, staff: CurrentStaff): Promise<{
        tab: "pending_payment" | "confirmed" | "expired" | "cancelled";
        total: number;
        page: number;
        limit: number;
        total_pages: number;
        items: any;
    }>;
    getDateCounts(apartmentId?: number): Promise<{
        today: number;
        upcoming: number;
    }>;
    getBookingDetail(bookingId: number, staff: CurrentStaff): Promise<any>;
    getSignedDocumentUrl(bookingId: number, guestId: number, side: 'front' | 'back', staff: CurrentStaff): Promise<{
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
    calculateQuote(dto: {
        apartment_id: number;
        room_type_id: number;
        check_in: string;
        check_out: string;
        adults: number;
        children: number;
        booking_type?: BookingType;
    }): Promise<{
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
    holdManualBooking(dto: {
        apartment_id: number;
        room_type_id: number;
        check_in: string;
        check_out: string;
        adults: number;
        children: number;
        booking_type: BookingType;
        customer: {
            full_name: string;
            email: string;
            phone: string;
        };
        stay_reason?: string;
        note?: string;
    }, staff: CurrentStaff): Promise<{
        booking_id: any;
        booking_code: string;
        hold_expires_at: Date;
        total_price: number;
    }>;
    recordCounterPayment(bookingId: number, dto: {
        amount: number;
        payment_method: 'counter_cash' | 'counter_bank_transfer';
        note?: string;
    }, staff: CurrentStaff): Promise<{
        success: boolean;
        booking_id: number;
        status: BookingStatus;
        message: string;
    }>;
    fillGuestInfo(bookingId: number, guestsData: Array<{
        id?: number;
        full_name: string;
        date_of_birth?: string;
        phone?: string;
        email?: string;
        doc_type?: DocType;
        doc_number?: string;
    }>, staff: CurrentStaff): Promise<{
        success: boolean;
        all_valid: boolean;
        verification_status: string;
    }>;
    changeBookingRoom(bookingId: number, dto: {
        booking_room_id?: number;
        new_room_id: number;
        reason?: string;
    }, staff: CurrentStaff): Promise<{
        success: boolean;
        message: string;
    }>;
    editBookingDetails(bookingId: number, dto: any, staff: CurrentStaff): Promise<{
        success: boolean;
        message: string;
    }>;
    editBooking(bookingId: number, dto: {
        check_in?: string;
        check_out?: string;
        room_type_id?: number;
        adults?: number;
        children?: number;
        lock_email?: string;
        note?: string;
    }, staff: CurrentStaff): Promise<{
        success: boolean;
        message: string;
    }>;
    cancelBooking(bookingId: number, cancelReason: string, staff: CurrentStaff): Promise<{
        success: boolean;
        message: string;
    }>;
    extendHold(bookingId: number, staff: CurrentStaff): Promise<{
        success: boolean;
        booking_id: number;
        hold_expires_at: Date;
        message: string;
    }>;
    checkIn(bookingId: number, staff: CurrentStaff): Promise<{
        success: boolean;
        booking_id: number;
        check_in_actual: Date;
    }>;
    checkOut(bookingId: number, staff: CurrentStaff): Promise<{
        success: boolean;
        booking_id: number;
        check_out_actual: Date;
    }>;
    expireOverdueHolds(): Promise<{
        expired_count: number;
    }>;
    getRealtimeAlerts(staff: CurrentStaff): Promise<{
        new_pending_bookings: any;
        near_expiry_holds: any;
        timestamp: string;
    }>;
    getVerificationQueue(): Promise<any>;
    reviewGuestDocument(bookingId: number, guestId: number, decision: 'passed' | 'rejected', reviewedBy: string, notes?: string, correctedData?: {
        name?: string;
        date_of_birth?: string;
        doc_number?: string;
    }): Promise<{
        success: boolean;
        decision: "passed" | "rejected";
        guest_id: number;
        booking_id: number;
    }>;
    getUnmaskedGuestDoc(guestId: number, actor: string): Promise<{
        guest_id: any;
        full_name: any;
        doc_type: any;
        doc_number: any;
    }>;
    private countAvailableRooms;
    private savedPriceSummary;
}
