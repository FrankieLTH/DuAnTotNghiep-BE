import { Repository } from 'typeorm';
import { Apartment, Room, Service } from '../../entities/room.entity';
export declare class RoomsService {
    private apartmentRepository;
    private roomRepository;
    private serviceRepository;
    constructor(apartmentRepository: Repository<Apartment>, roomRepository: Repository<Room>, serviceRepository: Repository<Service>);
    getApartments(): Promise<Apartment[]>;
    getRooms(query: {
        apartment_id?: number;
        min_price?: number;
        max_price?: number;
        status?: string;
    }): Promise<{
        id: number;
        apartment_id: number;
        apartment_name: string;
        address: string;
        room_type_id: number;
        room_type_parent_id: number;
        room_type_parent_name: string;
        room_type_name: string;
        description: string;
        area: number;
        bed_type: string;
        room_number: string;
        status: "inactive" | "available" | "occupied" | "cleaning" | "maintenance";
        base_price: number;
        max_occupancy: number;
        last_maintenance_date: string;
        images: string[];
        amenities: {
            id: number;
            name: string;
            category: string;
        }[];
        features: any[];
        feature_surcharge_per_night: number;
        base_type_price: number;
        effective_price_per_night: number;
    }[]>;
    getRoomById(id: number): Promise<{
        id: number;
        apartment_id: number;
        apartment_name: string;
        address: string;
        room_type_id: number;
        room_type_parent_id: number;
        room_type_parent_name: string;
        room_type_name: string;
        description: string;
        area: number;
        bed_type: string;
        room_number: string;
        status: "inactive" | "available" | "occupied" | "cleaning" | "maintenance";
        base_price: number;
        max_occupancy: number;
        last_maintenance_date: string;
        images: string[];
        amenities: {
            id: number;
            name: string;
            category: string;
        }[];
        features: any[];
        feature_surcharge_per_night: number;
        base_type_price: number;
        effective_price_per_night: number;
    }>;
    getServices(): Promise<Service[]>;
    getAmenities(): Promise<any>;
    private parentOf;
    private amenitiesByType;
    private imagesByType;
    private mergedAmenities;
    private roomPrices;
}
