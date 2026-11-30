import { BookingStatus, BookingType, VerificationStatus, BookingSource, GuestType, DocType, GuestSlotStatus, ApartmentStatus, RoomStatus, TransactionType, LockStatus, LockType, StaffRole } from '@shared/enums';
export interface SeedPayload {
    branches: Array<{
        id: number;
        name: string;
        address: string;
        hotline: string;
        status: ApartmentStatus;
    }>;
    roomTypes: Array<{
        id: number;
        apartment_id: number;
        name: string;
        base_price: number;
        max_occupancy: number;
        description: string;
        bed_config: string;
        area: number;
        is_active: boolean;
    }>;
    rooms: Array<{
        room_id: number;
        apartment_id: number;
        room_type_id: number;
        room_number: string;
        floor: number;
        room_group_id?: number | null;
        note?: string | null;
        housekeeping: 'clean' | 'dirty';
        status: RoomStatus;
        is_hidden: boolean;
    }>;
    roomGroups: Array<{
        id: number;
        name: string;
        is_active: boolean;
    }>;
    roomFeatures: Array<{
        id: number;
        name: string;
        category: 'view' | 'sunlight' | 'comfort' | 'amenity';
        is_active: boolean;
    }>;
    roomBlocks: Array<{
        id: number;
        room_id: number;
        from_at: string;
        to_at: string | null;
        reason: string;
        created_by: string;
    }>;
    locks: Array<{
        id: number;
        room_id: number;
        cloud_lock_id: string;
        lock_name: string;
        lock_type: LockType;
        lock_status: LockStatus;
        battery_level: number;
        master_pin: string;
    }>;
    roles: Array<{
        role_id: number;
        role_name: StaffRole;
    }>;
    staff: Array<{
        staff_id: number;
        role_id: number;
        apartment_id: number | null;
        full_name: string;
        email: string;
        phone: string;
        password_hash: string;
    }>;
    customers: Array<{
        customer_id: number;
        full_name: string;
        email: string;
        phone: string;
        is_blocked: boolean;
        is_hidden: boolean;
    }>;
    bookings: Array<{
        id: number;
        booking_code: string;
        apartment_id: number;
        customer_id: number;
        voucher_id: number | null;
        adults: number;
        children: number;
        is_booked_for_other: boolean;
        lock_email: string | null;
        booking_type: BookingType;
        booked_start_time: string;
        booked_end_time: string;
        check_in_actual: string | null;
        check_out_actual: string | null;
        booking_status: BookingStatus;
        verification_status: VerificationStatus;
        reviewed_by: number | null;
        reviewed_at: string | null;
        consent_at: string | null;
        stay_reason: string | null;
        source: BookingSource;
        created_by: number | null;
        note: string | null;
        cancel_reason: string | null;
        cancelled_at: string | null;
        cancelled_by: number | null;
        total_price: number;
        discount_amount: number;
        hold_expires_at: string | null;
        room_type_id: number;
        assigned_room_id: number | null;
        pin: string | null;
        guests: Array<{
            guest_type: GuestType;
            is_staying: boolean;
            full_name: string;
            date_of_birth: string | null;
            gender: string | null;
            phone: string | null;
            email: string | null;
            doc_type: DocType | null;
            doc_number: string | null;
            status: GuestSlotStatus;
            doc_deleted_at: string | null;
        }>;
        transactions: Array<{
            type: TransactionType;
            amount: number;
            payment_method: string;
            note?: string;
        }>;
    }>;
}
export declare function generateSeedData(): SeedPayload;
