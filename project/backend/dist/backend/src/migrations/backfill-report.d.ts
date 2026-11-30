import { DataSource } from 'typeorm';
export interface BackfillReport {
    totalRoomTypesProcessed: number;
    roomTypesClonedCount: number;
    clonedRoomTypeDetails: Array<{
        originalRoomTypeId: number;
        newRoomTypeId: number;
        roomTypeName: string;
        targetApartmentId: number;
        affectedRoomsCount: number;
        affectedBookingRoomsCount: number;
    }>;
    roomsUpdatedCount: number;
    bookingsApartmentIdUpdatedCount: number;
    executionTimestamp: string;
}
export declare function runBackfillWithReport(dataSource: DataSource): Promise<BackfillReport>;
