export interface SearchCriteria {
    apartmentId?: number;
    checkIn: string;
    checkOut: string;
    stayType: 'overnight' | 'daytime' | 'fullday' | string;
    adults: number;
    children: number;
    rooms: number;
    autoRooms?: boolean;
    voucherCode?: string;
    sort?: 'default' | 'price_asc' | 'price_desc';
}
export interface AvailableRoomType {
    variantKey?: string;
    parentId?: number;
    variantGroup?: string;
    variantLabel?: string;
    roomIds?: number[];
    featurePricePerNight?: number;
    features?: {
        id: number;
        name: string;
        extra_price_per_night: number;
    }[];
    roomTypeId: number;
    roomId?: number;
    apartmentId: number;
    apartmentName?: string;
    name: string;
    maxOccupancy: number;
    basePrice: number;
    availableCount: number;
    area?: number;
    bedConfig?: string;
    image?: string;
}
export interface RoomPlanItem {
    roomIds?: number[];
    features?: {
        id: number;
        name: string;
        extra_price_per_night: number;
    }[];
    featurePricePerNight?: number;
    roomTypeId: number;
    name?: string;
    quantity: number;
    basePrice: number;
    maxOccupancy: number;
    availableCount: number;
    area?: number;
    bedConfig?: string;
    image?: string;
    guests: {
        adults: number;
        children: number;
    }[];
}
export interface Recommendation {
    id: string;
    label: 'best_match' | 'cheapest' | 'most_comfortable' | 'alternative';
    items: RoomPlanItem[];
    totalRooms: number;
    totalCapacity: number;
    totalPrice: number;
    score: number;
    reasons: string[];
    relaxed?: {
        field: 'apartment' | 'date' | 'stayType' | 'rooms';
        note: string;
    };
}
export interface ScoringWeights {
    fit: number;
    price: number;
    bed: number;
    split: number;
}
export interface ScoringConfig {
    weights: ScoringWeights;
    maxPlans: number;
    topN: number;
}
export declare const DEFAULT_SCORING_CONFIG: ScoringConfig;
export declare const STAY_TYPE_FACTORS: Record<string, {
    factor: number;
    checkIn: string;
    checkOut: string;
    name: string;
}>;
export declare function computeStayWindow(checkIn: string, checkOut: string, stayType: string, stayConfig?: Record<string, {
    factor: number;
    checkIn: string;
    checkOut: string;
    name: string;
}>): {
    startAt: string;
    endAt: string;
    nightsOrDays: number;
    priceFactor: number;
    name: string;
};
export declare function isOverlap(startA: string | Date, endA: string | Date, startB: string | Date, endB: string | Date): boolean;
export declare function distributeGuests(totalAdults: number, totalChildren: number, roomsCount: number): {
    adults: number;
    children: number;
}[];
export declare function buildPlans(criteria: SearchCriteria, availableRoomTypes: AvailableRoomType[], config?: ScoringConfig): {
    items: RoomPlanItem[];
    totalRooms: number;
    totalCapacity: number;
    totalPrice: number;
    averageArea: number;
    distinctTypesCount: number;
    hasBedPreferenceMatch: boolean;
}[];
export declare function scorePlans(plans: ReturnType<typeof buildPlans>, criteria: SearchCriteria, config?: ScoringConfig): {
    plan: (typeof plans)[0];
    score: number;
    fitScore: number;
    priceScore: number;
    bedScore: number;
    splitScore: number;
}[];
export declare function buildReasons(plan: ReturnType<typeof buildPlans>[0], criteria: SearchCriteria, stats: {
    avgPrice: number;
    minPrice: number;
}): string[];
export declare function recommend(criteria: SearchCriteria, availableRoomTypes: AvailableRoomType[], config?: ScoringConfig): Recommendation[];
export interface FallbackCandidate {
    criteria: SearchCriteria;
    field: 'apartment' | 'date' | 'stayType' | 'rooms';
    note: string;
}
export declare function generateFallbackCandidates(criteria: SearchCriteria, otherApartments?: {
    id: number;
    name: string;
}[]): FallbackCandidate[];
export declare function recommendWithFallback(criteria: SearchCriteria, roomTypesProvider: (crit: SearchCriteria) => Promise<AvailableRoomType[]> | AvailableRoomType[], otherApartments?: {
    id: number;
    name: string;
}[], config?: ScoringConfig): Promise<Recommendation[]>;
