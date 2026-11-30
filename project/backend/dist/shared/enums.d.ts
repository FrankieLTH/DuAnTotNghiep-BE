export declare enum BookingStatus {
    DRAFT = "draft",
    PENDING_PAYMENT = "pending_payment",
    CONFIRMED = "confirmed",
    CHECKED_IN = "checked_in",
    CHECKED_OUT = "checked_out",
    EXPIRED = "expired",
    CANCELLED = "cancelled"
}
export declare enum BookingType {
    OVERNIGHT = "overnight",
    DAILY = "daily",
    EXTENDED = "extended"
}
export declare enum VerificationStatus {
    PENDING = "pending",
    PASSED = "passed",
    MANUAL_REVIEW = "manual_review",
    REJECTED = "rejected"
}
export declare enum BookingSource {
    ONLINE = "online",
    ADMIN = "admin"
}
export declare enum GuestType {
    PRIMARY = "primary",
    ADDITIONAL = "additional"
}
export declare enum DocType {
    CCCD = "cccd",
    PASSPORT = "passport",
    BIRTH_CERT = "birth_cert"
}
export declare enum GuestSlotStatus {
    EMPTY = "empty",
    UPLOADING = "uploading",
    OCR_DONE = "ocr_done",
    OCR_LOW_CONFIDENCE = "ocr_low_confidence",
    MANUAL_CHILD = "manual_child",
    CONFIRMED = "confirmed"
}
export declare enum ApartmentStatus {
    ACTIVE = "active",
    HIDDEN = "hidden"
}
export declare enum RoomStatus {
    AVAILABLE = "available",
    OCCUPIED = "occupied",
    CLEANING = "cleaning",
    MAINTENANCE = "maintenance"
}
export declare enum TransactionType {
    PAYMENT = "payment",
    REFUND = "refund"
}
export declare enum LockStatus {
    ONLINE = "online",
    OFFLINE = "offline",
    UNKNOWN = "unknown"
}
export declare enum LockType {
    TTLOCK = "ttlock",
    MANUAL = "manual",
    OTHER = "other"
}
export declare enum StaffRole {
    ADMIN = "admin",
    MANAGER = "manager"
}
export declare enum Permission {
    VIEW_BOOKINGS = "view_bookings",
    CREATE_MANUAL_BOOKING = "create_manual_booking",
    EDIT_BOOKING = "edit_booking",
    EXTEND_HOLD = "extend_hold",
    CANCEL_PENDING_BOOKING = "cancel_pending_booking",
    CHECKIN_CHECKOUT = "checkin_checkout",
    RECORD_COUNTER_PAYMENT = "record_counter_payment",
    CANCEL_CONFIRMED_BOOKING = "cancel_confirmed_booking",
    VIEW_DOCUMENT_IMAGE = "view_document_image",
    VIEW_FULL_DOCUMENT_NUMBER = "view_full_document_number",
    MANAGE_BRANCHES = "manage_branches",
    MANAGE_ROOMS = "manage_rooms",
    MANAGE_CUSTOMERS = "manage_customers"
}
export declare const ROLE_PERMISSIONS: Record<StaffRole, Permission[]>;
