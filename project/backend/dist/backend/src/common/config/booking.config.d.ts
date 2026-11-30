export declare const BOOKING_TIME_CONFIG: {
    overnight: {
        checkInHour: number;
        checkOutHour: number;
        minNights: number;
        maxNights: number;
    };
    daily: {
        checkInHour: number;
        checkOutHour: number;
        minNights: number;
    };
    holdExpiresMinutes: number;
    childAgeLimit: number;
};
export interface SearchRoomsQueryDto {
    apartment_id?: number;
    booking_type: 'overnight' | 'daily';
    check_in_date: string;
    check_out_date: string;
    adults: number;
    children: number;
    children_ages?: number[];
}
export interface SelectedRoomItemDto {
    room_types_id: number;
    quantity: number;
}
export interface CreateDraftBookingDto {
    customer_id?: number;
    room_types_id?: number;
    selected_rooms?: SelectedRoomItemDto[];
    booking_type: 'overnight' | 'daily';
    check_in_date: string;
    check_out_date: string;
    adults: number;
    children: number;
    children_ages?: number[];
    booker: {
        full_name: string;
        email: string;
        phone: string;
        is_booked_for_other: boolean;
        lock_email?: string;
        consent_at: boolean;
    };
}
