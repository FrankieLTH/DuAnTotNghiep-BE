import { DataSource } from 'typeorm';
import { SearchRoomsQueryDto, CreateDraftBookingDto } from '../../common/config/booking.config';
import { AvailabilityService } from '../rooms/availability.service';
export declare class BookingWorkflowService {
    private readonly dataSource;
    private readonly availabilityService;
    constructor(dataSource: DataSource, availabilityService: AvailabilityService);
    calculateBookedTimes(bookingType: 'overnight' | 'daily', checkIn: string, checkOut: string): {
        bookedStartTime: string;
        bookedEndTime: string;
    };
    searchAvailableRoomTypes(dto: SearchRoomsQueryDto): Promise<{
        search_meta: {
            booking_type: "overnight" | "daily";
            booked_start_time: string;
            booked_end_time: string;
            adults: number;
            children: number;
            total_guests: number;
        };
        results: {
            room_types_id: number;
            room_type_name: string;
            max_occupancy: number;
            bed_config: string;
            base_price: number;
            apartment_id: number;
            apartment_name: string;
            apartment_address: string;
            available_rooms_count: number;
        }[];
    }>;
    createDraftWithSlots(dto: CreateDraftBookingDto): Promise<{
        booking_id: any;
        booking_status: string;
        hold_expires_at: Date;
        message: string;
    }>;
    calculateAgeAtCheckIn(dateOfBirth: string, checkInDate: string): number;
    submitChildSlot(bookingId: number, guestId: number, data: {
        name: string;
        date_of_birth: string;
    }): Promise<{
        guest_id: number;
        guest_type: string;
        status: string;
        requires_document: boolean;
        message: string;
    } | {
        guest_id: number;
        guest_type: string;
        status: string;
        requires_document: boolean;
        message?: undefined;
    }>;
    finalizeGuestsVerification(bookingId: number): Promise<{
        booking_id: number;
        verification_status: string;
        ready_for_payment: boolean;
    }>;
}
