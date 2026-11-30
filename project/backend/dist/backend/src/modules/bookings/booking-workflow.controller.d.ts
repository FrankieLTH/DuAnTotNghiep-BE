import { BookingWorkflowService } from './booking-workflow.service';
import { SearchRoomsQueryDto, CreateDraftBookingDto } from '../../common/config/booking.config';
export declare class BookingWorkflowController {
    private readonly workflowService;
    constructor(workflowService: BookingWorkflowService);
    searchRooms(query: SearchRoomsQueryDto): Promise<{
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
    createDraft(body: CreateDraftBookingDto): Promise<{
        booking_id: any;
        booking_status: string;
        hold_expires_at: Date;
        message: string;
    }>;
    submitChildSlot(bookingId: number, guestId: number, body: {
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
    finalizeGuests(bookingId: number): Promise<{
        booking_id: number;
        verification_status: string;
        ready_for_payment: boolean;
    }>;
}
