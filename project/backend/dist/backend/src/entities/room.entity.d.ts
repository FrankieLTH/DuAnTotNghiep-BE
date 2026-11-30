export declare class Apartment {
    id: number;
    name: string;
    address: string;
    hotline: string;
    status: 'active' | 'hidden' | 'inactive' | 'under_construction';
    created_at: Date;
    updated_at: Date;
}
export declare class RoomType {
    id: number;
    name: string;
    apartment_id: number;
    apartment: Apartment;
    base_price: number;
    parent_id: number | null;
    parent: RoomType | null;
    max_occupancy: number;
    description: string;
    bed_config: string;
    area: number;
    is_active: boolean;
    created_at: Date;
}
export declare class RoomGroup {
    id: number;
    name: string;
    is_active: boolean;
    created_at: Date;
}
export declare class RoomFeature {
    id: number;
    name: string;
    category: 'view' | 'sunlight' | 'comfort' | 'amenity';
    is_active: boolean;
    created_at: Date;
}
export declare class RoomBlock {
    id: number;
    room_id: number;
    room: any;
    from_at: Date;
    to_at: Date | null;
    reason: string;
    created_by: string;
    created_at: Date;
}
export declare class Room {
    id: number;
    get room_id(): number;
    set room_id(value: number);
    apartment_id: number;
    apartment: Apartment;
    room_type_id: number;
    room_type: RoomType;
    room_number: string;
    floor: number;
    room_group_id?: number | null;
    room_group?: RoomGroup | null;
    note?: string | null;
    housekeeping: 'clean' | 'dirty';
    deleted_at?: Date | null;
    status: 'available' | 'occupied' | 'cleaning' | 'maintenance' | 'inactive';
    special_features?: string | null;
    get room_group_name(): string | undefined;
    get blocked_periods(): any[];
    last_maintenance_date: string;
    is_hidden: boolean;
    created_at: Date;
    updated_at: Date;
    images: RoomImage[];
    amenities: Amenity[];
    features: RoomFeature[];
    room_blocks: RoomBlock[];
}
export declare class Amenity {
    id: number;
    name: string;
    category: string;
}
export declare class RoomImage {
    id: number;
    room_id: number;
    room: any;
    room_types_id: number;
    image_url: string;
    created_at: Date;
}
export declare class Service {
    id: number;
    name: string;
    description: string;
    price: number;
    is_compensation: boolean;
    is_active: boolean;
}
export declare class StayTypeConfig {
    stay_type: string;
    name: string;
    start_time: string;
    end_time: string;
    price_factor: number;
}
