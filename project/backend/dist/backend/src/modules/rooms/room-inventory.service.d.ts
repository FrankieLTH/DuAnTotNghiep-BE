import { DataSource, EntityManager } from 'typeorm';
import { Room, RoomType } from '../../entities/room.entity';
export interface AvailableRoomUnit {
    room: Room;
    type: RoomType;
    features: {
        id: number;
        name: string;
        extra_price_per_night: number;
    }[];
    featurePricePerNight: number;
}
export declare class RoomInventoryService {
    private db;
    constructor(db: DataSource);
    available(typeIds: number[], start: Date, end: Date, manager?: EntityManager, excludeBookingId?: number, apartmentId?: number): Promise<AvailableRoomUnit[]>;
    snapshot(unit: AvailableRoomUnit, nights: number, factor: number, extraBed?: boolean): {
        room_id: number;
        room_number: string;
        room_type_id: number;
        base_price_per_night: number;
        stay_price_factor: number;
        base_nightly_price: number;
        features: {
            id: number;
            name: string;
            extra_price_per_night: number;
        }[];
        feature_price_per_night: number;
        extra_bed: boolean;
        extra_bed_price_per_night: number;
        nights: number;
        room_total: number;
        extra_bed_total: number;
    };
}
