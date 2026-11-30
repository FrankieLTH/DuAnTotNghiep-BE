export type DateView = 'all' | 'today' | 'upcoming';
export type DateSub = 'all' | 'checkin' | 'checkout' | 'staying' | 'tomorrow' | '7days' | '30days' | 'custom';
export declare function getVietnamDateString(date?: Date | string | number): string;
export declare function getVietnamMidnight(date?: Date | string | number): Date;
export declare function matchesDateFilter(booking: {
    booked_start_time?: string;
    booked_end_time?: string;
    start_at?: string;
    end_at?: string;
    booking_status?: string;
    apartment_id?: number;
}, view: DateView, sub?: DateSub, customRange?: {
    from?: string;
    to?: string;
}, now?: Date): boolean;
export declare function computeDateCounts(bookings: any[], apartmentId?: number, now?: Date): {
    today: number;
    upcoming: number;
};
