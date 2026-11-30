export declare class RequestOtpDto {
    email: string;
    purpose: 'lookup' | 'booking' | 'account';
}
export declare class ActivateAccountDto {
    booking_id: number;
}
export declare class UpdateCustomerProfileDto {
    full_name: string;
    phone: string;
    date_of_birth?: string | null;
    id_type?: 'cccd' | 'passport' | null;
    id_number?: string | null;
}
export declare class CustomerBookingRequestDto {
    type: 'cancel' | 'refund' | 'extend' | 'change_room';
    reason: string;
    requested_end_date?: string;
    requested_room_type_id?: number;
}
export declare class ReviewCustomerRequestDto {
    status: 'reviewing' | 'approved' | 'resolved' | 'rejected';
    staff_reply: string;
}
export declare class VerifyOtpDto extends RequestOtpDto {
    code: string;
}
export declare class CustomerBookingQuery {
    status?: string;
    page: number;
}
export declare class GuestRoomSelectionDto {
    room_ids?: number[];
    room_type_id: number;
    quantity: number;
    extra_beds?: number;
}
export declare class GuestBookingDto {
    email: string;
    full_name: string;
    phone?: string;
    is_staying?: boolean;
    room_type_id?: number;
    num_rooms?: number;
    selected_rooms?: GuestRoomSelectionDto[];
    stay_type?: string;
    adults: number;
    children: number;
    check_in_date: string;
    check_out_date: string;
}
export declare class CheckoutGuestDto {
    full_name: string;
    date_of_birth: string;
    guest_type: 'adult' | 'child';
    is_booker: boolean;
    is_foreigner?: boolean;
    id_type: 'cccd' | 'passport';
    id_number?: string;
}
export declare class CompleteCheckoutDto {
    guests: CheckoutGuestDto[];
}
export declare class CheckoutBookerDto {
    full_name: string;
    phone: string;
    is_staying: boolean;
}
export declare class CheckoutGuestDraftDto {
    full_name: string;
    date_of_birth: string;
    guest_type: 'adult' | 'child';
    is_booker: boolean;
    is_foreigner: boolean;
    id_type: 'cccd' | 'passport';
    id_number: string;
    slot_status: string;
}
export declare class SaveGuestDraftDto {
    guests: CheckoutGuestDraftDto[];
}
export declare class VoucherPreviewDto {
    code: string;
    order_value: number;
}
export declare class ApplyVoucherDto {
    code: string;
}
