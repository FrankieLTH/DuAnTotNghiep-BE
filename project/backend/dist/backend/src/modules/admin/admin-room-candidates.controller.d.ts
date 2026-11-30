import { StaffContext } from '../../common/config/permissions.config';
import { AdminRoomCandidatesService } from './admin-room-candidates.service';
export declare class AdminRoomCandidatesController {
    private readonly candidates;
    constructor(candidates: AdminRoomCandidatesService);
    list(bookingId: number, staff: StaffContext, roomTypeId?: string): Promise<{
        booking_id: number;
        room_type_id: number;
        rooms: any;
    }>;
}
