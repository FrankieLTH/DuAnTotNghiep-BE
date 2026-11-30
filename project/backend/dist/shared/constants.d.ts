export declare const STANDARD_CHECK_IN_TIME = "14:00";
export declare const STANDARD_CHECK_OUT_TIME = "12:00";
export declare const HOLD_EXPIRATION_MINUTES = 30;
export declare const EXTENDED_HOLD_MINUTES = 15;
export declare const CHILD_AGE_THRESHOLD = 10;
export declare const EXTRA_BED_PRICE_PER_NIGHT = 100000;
export declare const SIGNED_DOC_URL_TTL_SECONDS = 120;
export declare const STAY_DATA_RETENTION_MONTHS = 36;
export declare const REFUND_ELIGIBLE_DAYS_BEFORE_CHECKIN = 10;
export declare const STAY_TYPE_CONFIG: {
    readonly overnight: {
        readonly label: "Qua đêm";
        readonly description: "19:00 — 12:00 hôm sau";
        readonly checkInTime: "19:00";
        readonly checkOutTime: "12:00";
        readonly priceMultiplier: 0.7;
    };
    readonly daily: {
        readonly label: "Trong ngày";
        readonly description: "07:00 — 17:00";
        readonly checkInTime: "07:00";
        readonly checkOutTime: "17:00";
        readonly priceMultiplier: 0.7;
    };
    readonly extended: {
        readonly label: "Qua ngày";
        readonly description: "14:00 — 12:00 hôm sau";
        readonly checkInTime: "14:00";
        readonly checkOutTime: "12:00";
        readonly priceMultiplier: 1;
    };
};
export type StayType = keyof typeof STAY_TYPE_CONFIG;
export declare const REALTIME_EVENTS: {
    readonly BOOKING_UPDATED: "booking.updated";
    readonly AVAILABILITY_CHANGED: "availability.changed";
    readonly CATALOG_CHANGED: "catalog.changed";
    readonly CUSTOMER_UPDATED: "customer.updated";
};
export type RealtimeEventType = (typeof REALTIME_EVENTS)[keyof typeof REALTIME_EVENTS];
