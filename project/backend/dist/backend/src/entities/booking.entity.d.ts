import { User, Staff, Customer } from './user.entity';
import { Room, Apartment, RoomType } from './room.entity';
import { BookingStatus, BookingType, VerificationStatus, BookingSource, GuestType, DocType, GuestSlotStatus, TransactionType, LockStatus, LockType } from '@shared/enums';
export declare class Lock {
    id: number;
    room_id: number;
    room: Room;
    cloud_lock_id: string;
    lock_name: string;
    lock_type: LockType;
    lock_status: LockStatus;
    battery_level: number;
    master_pin: string;
    last_sync_at: Date;
    deleted_at: Date;
    created_at: Date;
}
export declare class Voucher {
    id: number;
    code: string;
    title: string;
    discount_type: string;
    discount_value: number;
    max_discount_amount: number;
    min_order_value: number;
    usage_limit: number;
    used_count: number;
    start_date: Date;
    end_date: Date;
    is_active: boolean;
}
export declare class Booking {
    id: number;
    booking_code: string;
    apartment_id: number;
    apartment: Apartment;
    customer_id: number;
    customer: Customer;
    user_id: number;
    user: User;
    room_id: number;
    room: Room;
    room_type_id: number;
    room_type: RoomType;
    voucher_id: number;
    voucher: Voucher;
    adults: number;
    children: number;
    guests_list: string;
    is_booked_for_other: boolean;
    lock_email: string;
    booking_type: BookingType;
    stay_type: string;
    booked_start_time: Date;
    start_at: Date;
    booked_end_time: Date;
    end_at: Date;
    check_in_actual: Date;
    check_out_actual: Date;
    booking_status: BookingStatus;
    verification_status: VerificationStatus;
    reviewed_by: number;
    reviewer: Staff;
    reviewed_at: Date;
    consent_at: Date;
    stay_reason: string;
    source: BookingSource;
    created_by: number;
    creator: Staff;
    note: string;
    checkout_data: {
        booker?: {
            full_name: string;
            email: string;
            phone: string;
            is_staying: boolean;
            consent_data_protection: boolean;
        };
        guests?: any[];
        requests?: any[];
        extras?: {
            extra_beds_by_type: Record<string, number>;
            extra_bed_nightly_rate: number;
            extra_bed_total: number;
        };
    };
    cancel_reason: string;
    cancelled_at: Date;
    cancelled_by: number;
    canceller: Staff;
    total_price: number;
    discount_amount: number;
    hold_expires_at: Date;
    is_archived: boolean;
    created_at: Date;
    updated_at: Date;
    guests: BookingGuest[];
    booking_rooms: BookingRoom[];
    transactions: Transaction[];
    lock_pins: LockPin[];
}
export declare class BookingGuest {
    id: number;
    bookings_id: number;
    booking: Booking;
    guest_type: GuestType;
    is_staying: boolean;
    full_name: string;
    date_of_birth: Date;
    gender: string;
    phone: string;
    email: string;
    doc_type: DocType;
    doc_number: string;
    doc_image_front: string;
    doc_image_back: string;
    ocr_confidence: number;
    ocr_raw: string;
    status: GuestSlotStatus;
    doc_deleted_at: Date;
    created_at: Date;
    updated_at: Date;
}
export declare class BookingRoom {
    id: number;
    bookings_id: number;
    booking: Booking;
    room_types_id: number;
    room_type: RoomType;
    room_id: number;
    room: Room;
    adults: number;
    children: number;
    unit_price: number;
    pricing_snapshot: any;
    created_at: Date;
}
export declare class LockPin {
    id: number;
    booking_id: number;
    booking: Booking;
    lock_id: number;
    lock: Lock;
    cloud_pw_id: string;
    pin: string;
    lock_pin_start_time: Date;
    lock_pin_end_time: Date;
    status: string;
    created_at: Date;
}
export declare class Transaction {
    id: number;
    booking_id: number;
    booking: Booking;
    type: TransactionType;
    amount: number;
    payment_method: string;
    transaction_code: string;
    note: string;
    created_by: number;
    creator: Staff;
    created_at: Date;
}
export declare class AuditLog {
    id: number;
    actor: string;
    actor_id: number;
    action: string;
    entity_type: string;
    entity_id: number;
    old_value: string;
    new_value: string;
    created_at: Date;
}
export declare class PaymentMethod {
    id: number;
    method_name: string;
    provider_code: string;
    is_active: boolean;
}
export declare class Payment {
    id: number;
    booking_id: number;
    booking: Booking;
    payment_method_id: number;
    payment_method: PaymentMethod;
    transaction_id: string;
    amount: number;
    payment_status: string;
    paid_at: Date;
    provider_data: {
        order_code: number;
        hold_until: string;
        link_id?: string;
        checkout_url?: string;
        provider_status?: string;
        review_required?: boolean;
        received_amount?: number;
        wallet_reserved?: number;
        origin?: string;
        demo_amount?: number;
        demo_credited?: number;
        real_amount?: number;
    };
    created_at: Date;
}
export declare class Refund {
    id: number;
    payment_id: number;
    booking_id: number;
    refund_amount: number;
    refund_percentage: number;
    status: string;
    reason: string;
    created_at: Date;
}
export declare class AIChatLog {
    id: number;
    customer_id: number;
    session_id: string;
    message: string;
    response: string;
    created_at: Date;
}
