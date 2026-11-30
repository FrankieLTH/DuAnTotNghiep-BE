export type FitStatus = 'ok' | 'not_enough_capacity' | 'sold_out';
export interface RoomTypeSuggestionInput {
    id: number;
    name: string;
    maxGuests: number;
    price: number;
    availableCount: number;
    [key: string]: any;
}
export interface SuggestionCriteria {
    adults: number;
    children: number;
    roomsWanted: number;
    childrenAges?: number[];
    countableGuests?: number;
}
export interface SuggestedRoomType<T extends RoomTypeSuggestionInput = RoomTypeSuggestionInput> {
    room: T;
    suggestedQty: number;
    isBestFit: boolean;
    fitStatus: FitStatus;
    waste: number;
    effectiveRooms: number;
    totalGuests: number;
    capacityGuests: number;
}
export declare function suggestRoomTypes<T extends RoomTypeSuggestionInput>(types: T[], criteria: SuggestionCriteria): SuggestedRoomType<T>[];
