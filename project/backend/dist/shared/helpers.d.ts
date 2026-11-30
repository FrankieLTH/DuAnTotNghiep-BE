import { BookingStatus, BookingType } from './enums';
export declare function calculateAge(dob: string | Date, referenceDate?: string | Date): number;
export declare function isChildUnder10(dob: string | Date, checkInDate: string | Date): boolean;
export declare function isValidStatusTransition(currentStatus: BookingStatus | string, newStatus: BookingStatus | string): boolean;
export declare function maskDocumentNumber(docNumber?: string | null): string;
export declare function calculateAvailableRooms(totalRoomsAvailableWithLock: number, occupiedOrHeldRoomsCount: number): number;
export declare function calculateBookingPrice(basePricePerNight: number, checkIn: string | Date, checkOut: string | Date, _bookingType?: BookingType | string, discountAmount?: number): {
    nights: number;
    rawTotal: number;
    discount: number;
    finalTotal: number;
};
