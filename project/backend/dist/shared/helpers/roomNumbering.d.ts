export interface ParsedRoomNumber {
    prefix: string;
    digitsStr: string;
    floor: number;
    indexInFloor: number;
}
export interface GeneratedRoomItem {
    id: string;
    room_number: string;
    special_features: string;
    isDuplicate: boolean;
}
export declare function formatRoomDigits(floor: number, indexInFloor: number): string;
export declare function parseRoomNumber(fullRoomNumber: string): ParsedRoomNumber;
export declare function parseDigitsOnly(digitsStr: string): {
    floor: number;
    indexInFloor: number;
};
export declare function isTabooNumber(numStr: string, skip4?: boolean, skip13?: boolean): boolean;
export declare function getNextFloorRoomDigits(currentDigitsStr: string, skip4?: boolean, skip13?: boolean): string;
export declare function findNextStartDigitsForPrefix(existingRoomNumbers: string[], prefix: string, skip4?: boolean, skip13?: boolean): {
    latestRoom: string | null;
    nextDigits: string;
};
export declare function generateFloorRoomsBatch(prefix: string, startDigitsStr: string, count: number, skip4?: boolean, skip13?: boolean, existingNumbers?: string[]): GeneratedRoomItem[];
export declare function sortRoomsNatural<T extends {
    room_number: string;
}>(rooms: T[]): T[];
