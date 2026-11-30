export declare const STAY_TYPE_FACTORS: Record<string, {
    factor: number;
    checkIn: string;
    checkOut: string;
    name: string;
}>;
export declare function calculateNights(checkIn: string, checkOut: string): number;
export declare function calculateRoomPrice(basePrice: number, stayType: string, checkIn: string, checkOut: string): {
    unitPrice: number;
    nights: number;
    priceFactor: number;
};
export interface VoucherRule {
    code: string;
    discount_type: 'percentage' | 'fixed_amount';
    discount_value: number;
    max_discount_amount?: number;
    min_order_value?: number;
}
export declare function calculateVoucherDiscount(orderSubtotal: number, voucher?: VoucherRule | null): number;
export interface SearchCriteria {
    apartmentId?: number;
    checkIn: string;
    checkOut: string;
    stayType: string;
    adults: number;
    children: number;
    rooms: number;
    voucherCode?: string;
    sort?: 'default' | 'price_asc' | 'price_desc';
}
export interface AvailableRoomType {
    variantKey?: string;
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
    specialFeatures?: string;
}
export interface BasketGuestSlot {
    adults: number;
    children: number;
}
export interface BasketItem {
    variantKey?: string;
    roomIds?: number[];
    featurePricePerNight?: number;
    features?: {
        id: number;
        name: string;
        extra_price_per_night: number;
    }[];
    roomTypeId: number;
    roomId?: number;
    maxOccupancy?: number;
    roomTypeName: string;
    quantity: number;
    area?: number;
    bedConfig?: string;
    image?: string;
    basePrice: number;
    unitPrice: number;
    specialFeatures?: string;
    hasExtraMattress?: boolean;
    extraMattressFee?: number;
    guests: BasketGuestSlot[];
}
export interface Basket {
    id: string;
    apartmentId?: number;
    apartmentName?: string;
    items: BasketItem[];
    totalRooms: number;
    totalCapacity: number;
    spare: number;
    nightlyPrice: number;
    totalPrice: number;
    extraMattressTotal?: number;
    discountAmount?: number;
    tags: ('exact_fit' | 'cheapest' | 'best_value')[];
    reasons: string[];
    relaxed?: {
        field: 'apartment' | 'date' | 'stayType' | 'rooms' | 'spare';
        note: string;
    };
}
export interface BasketConfig {
    maxSpare: number;
    maxBaskets: number;
    maxCombos: number;
}
export declare const DEFAULT_BASKET_CONFIG: BasketConfig;
export interface BookingRoomItem {
    id?: number;
    booking_id?: number;
    room_types_id: number;
    room_id?: number | null;
    adults: number;
    children: number;
    unit_price: number;
}
export type BookingItem = BookingRoomItem;
export declare function generateCombos(types: AvailableRoomType[], n: number, cfg?: BasketConfig): AvailableRoomType[][];
export declare function distributeGuests(combo: AvailableRoomType[], adults: number, children: number): BasketGuestSlot[] | null;
export declare function buildReasons(combo: AvailableRoomType[], slots: BasketGuestSlot[], spare: number, adults: number): string[];
export declare function buildBaskets(criteria: SearchCriteria, availability: AvailableRoomType[], cfg?: BasketConfig, voucher?: VoucherRule | null): Basket[];
export declare function fallbackBaskets(criteria: SearchCriteria, availability: AvailableRoomType[], cfg?: BasketConfig, voucher?: VoucherRule | null): Basket[];
