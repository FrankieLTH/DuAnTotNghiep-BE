"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.REALTIME_EVENTS = exports.STAY_TYPE_CONFIG = exports.REFUND_ELIGIBLE_DAYS_BEFORE_CHECKIN = exports.STAY_DATA_RETENTION_MONTHS = exports.SIGNED_DOC_URL_TTL_SECONDS = exports.EXTRA_BED_PRICE_PER_NIGHT = exports.CHILD_AGE_THRESHOLD = exports.EXTENDED_HOLD_MINUTES = exports.HOLD_EXPIRATION_MINUTES = exports.STANDARD_CHECK_OUT_TIME = exports.STANDARD_CHECK_IN_TIME = void 0;
exports.STANDARD_CHECK_IN_TIME = '14:00';
exports.STANDARD_CHECK_OUT_TIME = '12:00';
exports.HOLD_EXPIRATION_MINUTES = 30;
exports.EXTENDED_HOLD_MINUTES = 15;
exports.CHILD_AGE_THRESHOLD = 10;
exports.EXTRA_BED_PRICE_PER_NIGHT = 100_000;
exports.SIGNED_DOC_URL_TTL_SECONDS = 120;
exports.STAY_DATA_RETENTION_MONTHS = 36;
exports.REFUND_ELIGIBLE_DAYS_BEFORE_CHECKIN = 10;
exports.STAY_TYPE_CONFIG = {
    overnight: {
        label: 'Qua đêm',
        description: '19:00 — 12:00 hôm sau',
        checkInTime: '19:00',
        checkOutTime: '12:00',
        priceMultiplier: 0.7,
    },
    daily: {
        label: 'Trong ngày',
        description: '07:00 — 17:00',
        checkInTime: '07:00',
        checkOutTime: '17:00',
        priceMultiplier: 0.7,
    },
    extended: {
        label: 'Qua ngày',
        description: '14:00 — 12:00 hôm sau',
        checkInTime: '14:00',
        checkOutTime: '12:00',
        priceMultiplier: 1.0,
    },
};
exports.REALTIME_EVENTS = {
    BOOKING_UPDATED: 'booking.updated',
    AVAILABILITY_CHANGED: 'availability.changed',
    CATALOG_CHANGED: 'catalog.changed',
    CUSTOMER_UPDATED: 'customer.updated',
};
//# sourceMappingURL=constants.js.map