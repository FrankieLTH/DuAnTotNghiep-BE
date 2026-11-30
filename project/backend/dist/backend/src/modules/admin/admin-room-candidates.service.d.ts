import { DataSource } from 'typeorm';
import { StaffContext } from '../../common/config/permissions.config';
export type RoomCandidateReason = 'available' | 'maintenance' | 'inactive' | 'dirty' | 'blocked' | 'occupied' | 'hidden';
export declare class AdminRoomCandidatesService {
    private readonly dataSource;
    constructor(dataSource: DataSource);
    getCandidates(bookingId: number, staff: StaffContext, requestedRoomTypeId?: number): Promise<{
        booking_id: number;
        room_type_id: number;
        rooms: any;
    }>;
    private resolveReason;
    private reasonLabel;
}
