import { DataSource } from 'typeorm';
import { AuditLogService } from './audit-log.service';
import { StaffContext } from '../../common/config/permissions.config';
export interface CreateRoomTypeDto {
    name: string;
    apartment_id: number;
    base_price: number;
    max_occupancy: number;
    description?: string;
    bed_config?: string;
    area?: number;
    is_active?: boolean;
    image_urls?: string[];
    amenity_ids?: number[];
}
export interface UpdateRoomTypeDto {
    name?: string;
    base_price?: number;
    max_occupancy?: number;
    description?: string;
    bed_config?: string;
    area?: number;
    is_active?: boolean;
    image_urls?: string[];
    amenity_ids?: number[];
}
export interface CreateRoomDto {
    apartment_id: number;
    room_type_id: number;
    room_number: string;
    floor?: number;
    room_group_id?: number | null;
    note?: string;
    status?: 'available' | 'maintenance';
    initial_block_reason?: string;
    lock_id?: number | null;
    special_features?: string;
    feature_ids?: number[];
}
export interface UpdateRoomDto {
    apartment_id?: number;
    room_type_id?: number;
    room_number?: string;
    floor?: number;
    room_group_id?: number | null;
    note?: string;
    housekeeping?: 'clean' | 'dirty';
    status?: 'available' | 'maintenance';
    lock_id?: number | null;
    special_features?: string;
    feature_ids?: number[];
}
export interface BatchGroupItem {
    label: string;
    roomGroupId?: number | null;
    roomTypeId: number;
    featureIds?: number[];
    note?: string;
    roomNumbers: string[];
}
export interface BatchCreateRoomItem {
    room_number: string;
    special_features?: string;
    status?: 'available' | 'maintenance';
}
export interface BatchCreateRoomsDto {
    apartment_id: number;
    room_type_id: number;
    rooms: BatchCreateRoomItem[];
}
export interface NewBatchCreateRoomsDto {
    apartment_id: number;
    default_status?: 'available' | 'maintenance';
    common_feature_ids?: number[];
    groups: BatchGroupItem[];
    dry_run?: boolean;
}
export interface CreateRoomBlockDto {
    from_at: string;
    to_at?: string | null;
    reason: string;
    confirm?: boolean;
}
export interface BulkFeatureDto {
    room_ids: number[];
    add_feature_ids?: number[];
    remove_feature_ids?: number[];
}
export interface BulkGroupDto {
    room_ids: number[];
    room_group_id: number | null;
}
export interface CreateRoomGroupDto {
    name: string;
}
export interface CreateRoomFeatureDto {
    name: string;
    category: 'view' | 'sunlight' | 'comfort' | 'amenity';
}
export declare class AdminRoomService {
    private readonly dataSource;
    private readonly auditLogService;
    private readonly logger;
    constructor(dataSource: DataSource, auditLogService: AuditLogService);
    getRoomTypes(apartmentId?: number, staff?: StaffContext): Promise<any>;
    getRoomTypeById(id: number, staff?: StaffContext): Promise<any>;
    createRoomType(dto: CreateRoomTypeDto, actor: string): Promise<{
        success: boolean;
        id: any;
        message: string;
    }>;
    updateRoomType(id: number, dto: UpdateRoomTypeDto, actor: string): Promise<{
        success: boolean;
        message: string;
    }>;
    hideRoomType(id: number, actor: string): Promise<{
        success: boolean;
        message: string;
    }>;
    deleteRoomType(id: number, actor: string): Promise<{
        success: boolean;
        message: string;
    }>;
    getRooms(filter: {
        apartment_id?: number;
        room_type_id?: number;
        status?: string;
        is_hidden?: boolean;
    }, staff: StaffContext): Promise<any>;
    getRoomById(roomId: number, staff: StaffContext): Promise<any>;
    createRoom(dto: CreateRoomDto, actor: string): Promise<{
        success: boolean;
        room_id: any;
        message: string;
    }>;
    batchCreateRooms(dto: BatchCreateRoomsDto, actor: string): Promise<{
        success: boolean;
        createdCount: number;
        createdRooms: string[];
        message: string;
    }>;
    updateRoom(roomId: number, dto: UpdateRoomDto, actor: string): Promise<{
        success: boolean;
        message: string;
    }>;
    updateHousekeeping(roomId: number, housekeeping: 'clean' | 'dirty', staff: StaffContext): Promise<{
        success: boolean;
        message: string;
    }>;
    softDeleteRoom(roomId: number, actor: string): Promise<{
        success: boolean;
        message: string;
    }>;
    updateRoomStatus(roomId: number, status: 'available' | 'occupied' | 'cleaning' | 'maintenance', actor: string, staff: StaffContext): Promise<{
        success: boolean;
        message: string;
        warning: any;
    }>;
    hideRoom(roomId: number, actor: string): Promise<{
        success: boolean;
        message: string;
    }>;
    unhideRoom(roomId: number, actor: string): Promise<{
        success: boolean;
        message: string;
    }>;
    getAvailableLocks(): Promise<any>;
    assignLock(roomId: number, lockId: number | null, actor: string): Promise<{
        success: boolean;
        message: string;
    }>;
    getRoomGroups(onlyActive?: boolean): Promise<any>;
    createRoomGroup(dto: CreateRoomGroupDto, actor: string): Promise<{
        success: boolean;
        id: any;
        message: string;
    }>;
    updateRoomGroup(id: number, name: string, actor: string): Promise<{
        success: boolean;
        message: string;
    }>;
    toggleRoomGroup(id: number, actor: string): Promise<{
        success: boolean;
        is_active: boolean;
        message: string;
    }>;
    getRoomFeatures(onlyActive?: boolean): Promise<any>;
    createRoomFeature(dto: CreateRoomFeatureDto, actor: string): Promise<{
        success: boolean;
        id: any;
        message: string;
    }>;
    updateRoomFeature(id: number, dto: Partial<CreateRoomFeatureDto>, actor: string): Promise<{
        success: boolean;
        message: string;
    }>;
    toggleRoomFeature(id: number, actor: string): Promise<{
        success: boolean;
        is_active: boolean;
        message: string;
    }>;
    getRoomBlocks(roomId: number): Promise<any>;
    createRoomBlock(roomId: number, dto: CreateRoomBlockDto, actor: string): Promise<{
        success: boolean;
        conflict: boolean;
        affected_bookings: any;
        message: string;
        block_id?: undefined;
    } | {
        success: boolean;
        block_id: any;
        message: string;
        conflict?: undefined;
        affected_bookings?: undefined;
    }>;
    deleteRoomBlock(roomId: number, blockId: number, actor: string): Promise<{
        success: boolean;
        message: string;
    }>;
    bulkAssignFeatures(dto: BulkFeatureDto, actor: string): Promise<{
        success: boolean;
        count: any;
        message: string;
    }>;
    bulkAssignGroup(dto: BulkGroupDto, actor: string): Promise<{
        success: boolean;
        count: number;
        message: string;
    }>;
    newBatchCreateRooms(dto: NewBatchCreateRoomsDto, actor: string): Promise<{
        success: boolean;
        totalPlanned: number;
        errors: {
            group: string;
            roomNumber: string;
            code: string;
            message: string;
        }[];
        plan: import("@shared/rooms").BatchRoomPlan[];
        createdCount?: undefined;
        createdRooms?: undefined;
        message?: undefined;
    } | {
        success: boolean;
        createdCount: number;
        createdRooms: string[];
        message: string;
        totalPlanned?: undefined;
        errors?: undefined;
        plan?: undefined;
    }>;
}
