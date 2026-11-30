export interface RoomBlock {
    id: number;
    room_id: number;
    from_at: Date | string;
    to_at: Date | string | null;
    reason: string;
}
export type RoomDisplayStatus = 'Bảo trì' | 'Đang lưu trú' | 'Cần dọn dẹp' | 'Sẵn sàng';
export interface ParsedRoomNumberToken {
    type: 'single' | 'range';
    roomNumbers: string[];
    error?: string;
}
export interface ParseRoomNumberResult {
    roomNumbers: string[];
    errors: string[];
}
export interface GenerateRoomNumbersOptions {
    prefix: string;
    floorFrom: number;
    floorTo: number;
    perFloor: number;
    startIndex?: number;
    skipNumbers?: string[];
}
export interface BatchRoomGroup {
    label: string;
    roomGroupId?: number | string | null;
    roomTypeId: number;
    featureIds: number[];
    note?: string;
    roomNumbers: string[];
}
export interface BatchCommonConfig {
    prefix?: string;
    defaultStatus?: 'available' | 'maintenance';
    commonFeatureIds: number[];
}
export interface BatchRoomPlan {
    roomNumber: string;
    floor: number | null;
    roomGroupId?: number | string | null;
    roomTypeId: number;
    featureIds: number[];
    note?: string;
    label: string;
}
export interface BatchPlanResult {
    plan: BatchRoomPlan[];
    duplicatesWithinBatch: string[];
    errors: string[];
}
export interface AggregatedFeature {
    featureId: number;
    scope: 'all' | 'some';
}
export declare function normalizeRoomNumber(s: string): string;
export declare function suggestFloor(roomNumber: string): number | null;
export declare function parseRoomNumberInput(text: string, prefix?: string): ParseRoomNumberResult;
export declare function generateRoomNumbers(options: GenerateRoomNumbersOptions): string[];
export declare function buildBatchPlan(groups: BatchRoomGroup[], common: BatchCommonConfig): BatchPlanResult;
export declare function computeRoomDisplayStatus(room: {
    housekeeping: 'clean' | 'dirty';
    status?: string | null;
}, activeBlocks: RoomBlock[], hasCheckedInBooking: boolean, now?: Date): RoomDisplayStatus;
export declare function aggregateRoomTypeFeatures(rooms: Array<{
    feature_ids?: number[];
    is_hidden: boolean;
    deleted_at?: Date | string | null;
}>): AggregatedFeature[];
export declare function sortRoomsNatural<T extends {
    floor: number;
    room_number: string;
}>(rooms: T[]): T[];
