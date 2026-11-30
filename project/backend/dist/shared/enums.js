"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ROLE_PERMISSIONS = exports.Permission = exports.StaffRole = exports.LockType = exports.LockStatus = exports.TransactionType = exports.RoomStatus = exports.ApartmentStatus = exports.GuestSlotStatus = exports.DocType = exports.GuestType = exports.BookingSource = exports.VerificationStatus = exports.BookingType = exports.BookingStatus = void 0;
var BookingStatus;
(function (BookingStatus) {
    BookingStatus["DRAFT"] = "draft";
    BookingStatus["PENDING_PAYMENT"] = "pending_payment";
    BookingStatus["CONFIRMED"] = "confirmed";
    BookingStatus["CHECKED_IN"] = "checked_in";
    BookingStatus["CHECKED_OUT"] = "checked_out";
    BookingStatus["EXPIRED"] = "expired";
    BookingStatus["CANCELLED"] = "cancelled";
})(BookingStatus || (exports.BookingStatus = BookingStatus = {}));
var BookingType;
(function (BookingType) {
    BookingType["OVERNIGHT"] = "overnight";
    BookingType["DAILY"] = "daily";
    BookingType["EXTENDED"] = "extended";
})(BookingType || (exports.BookingType = BookingType = {}));
var VerificationStatus;
(function (VerificationStatus) {
    VerificationStatus["PENDING"] = "pending";
    VerificationStatus["PASSED"] = "passed";
    VerificationStatus["MANUAL_REVIEW"] = "manual_review";
    VerificationStatus["REJECTED"] = "rejected";
})(VerificationStatus || (exports.VerificationStatus = VerificationStatus = {}));
var BookingSource;
(function (BookingSource) {
    BookingSource["ONLINE"] = "online";
    BookingSource["ADMIN"] = "admin";
})(BookingSource || (exports.BookingSource = BookingSource = {}));
var GuestType;
(function (GuestType) {
    GuestType["PRIMARY"] = "primary";
    GuestType["ADDITIONAL"] = "additional";
})(GuestType || (exports.GuestType = GuestType = {}));
var DocType;
(function (DocType) {
    DocType["CCCD"] = "cccd";
    DocType["PASSPORT"] = "passport";
    DocType["BIRTH_CERT"] = "birth_cert";
})(DocType || (exports.DocType = DocType = {}));
var GuestSlotStatus;
(function (GuestSlotStatus) {
    GuestSlotStatus["EMPTY"] = "empty";
    GuestSlotStatus["UPLOADING"] = "uploading";
    GuestSlotStatus["OCR_DONE"] = "ocr_done";
    GuestSlotStatus["OCR_LOW_CONFIDENCE"] = "ocr_low_confidence";
    GuestSlotStatus["MANUAL_CHILD"] = "manual_child";
    GuestSlotStatus["CONFIRMED"] = "confirmed";
})(GuestSlotStatus || (exports.GuestSlotStatus = GuestSlotStatus = {}));
var ApartmentStatus;
(function (ApartmentStatus) {
    ApartmentStatus["ACTIVE"] = "active";
    ApartmentStatus["HIDDEN"] = "hidden";
})(ApartmentStatus || (exports.ApartmentStatus = ApartmentStatus = {}));
var RoomStatus;
(function (RoomStatus) {
    RoomStatus["AVAILABLE"] = "available";
    RoomStatus["OCCUPIED"] = "occupied";
    RoomStatus["CLEANING"] = "cleaning";
    RoomStatus["MAINTENANCE"] = "maintenance";
})(RoomStatus || (exports.RoomStatus = RoomStatus = {}));
var TransactionType;
(function (TransactionType) {
    TransactionType["PAYMENT"] = "payment";
    TransactionType["REFUND"] = "refund";
})(TransactionType || (exports.TransactionType = TransactionType = {}));
var LockStatus;
(function (LockStatus) {
    LockStatus["ONLINE"] = "online";
    LockStatus["OFFLINE"] = "offline";
    LockStatus["UNKNOWN"] = "unknown";
})(LockStatus || (exports.LockStatus = LockStatus = {}));
var LockType;
(function (LockType) {
    LockType["TTLOCK"] = "ttlock";
    LockType["MANUAL"] = "manual";
    LockType["OTHER"] = "other";
})(LockType || (exports.LockType = LockType = {}));
var StaffRole;
(function (StaffRole) {
    StaffRole["ADMIN"] = "admin";
    StaffRole["MANAGER"] = "manager";
})(StaffRole || (exports.StaffRole = StaffRole = {}));
var Permission;
(function (Permission) {
    Permission["VIEW_BOOKINGS"] = "view_bookings";
    Permission["CREATE_MANUAL_BOOKING"] = "create_manual_booking";
    Permission["EDIT_BOOKING"] = "edit_booking";
    Permission["EXTEND_HOLD"] = "extend_hold";
    Permission["CANCEL_PENDING_BOOKING"] = "cancel_pending_booking";
    Permission["CHECKIN_CHECKOUT"] = "checkin_checkout";
    Permission["RECORD_COUNTER_PAYMENT"] = "record_counter_payment";
    Permission["CANCEL_CONFIRMED_BOOKING"] = "cancel_confirmed_booking";
    Permission["VIEW_DOCUMENT_IMAGE"] = "view_document_image";
    Permission["VIEW_FULL_DOCUMENT_NUMBER"] = "view_full_document_number";
    Permission["MANAGE_BRANCHES"] = "manage_branches";
    Permission["MANAGE_ROOMS"] = "manage_rooms";
    Permission["MANAGE_CUSTOMERS"] = "manage_customers";
})(Permission || (exports.Permission = Permission = {}));
exports.ROLE_PERMISSIONS = {
    [StaffRole.ADMIN]: [
        Permission.VIEW_BOOKINGS,
        Permission.CREATE_MANUAL_BOOKING,
        Permission.EDIT_BOOKING,
        Permission.EXTEND_HOLD,
        Permission.CANCEL_PENDING_BOOKING,
        Permission.CHECKIN_CHECKOUT,
        Permission.RECORD_COUNTER_PAYMENT,
        Permission.CANCEL_CONFIRMED_BOOKING,
        Permission.VIEW_DOCUMENT_IMAGE,
        Permission.VIEW_FULL_DOCUMENT_NUMBER,
        Permission.MANAGE_BRANCHES,
        Permission.MANAGE_ROOMS,
        Permission.MANAGE_CUSTOMERS,
    ],
    [StaffRole.MANAGER]: [
        Permission.VIEW_BOOKINGS,
        Permission.CREATE_MANUAL_BOOKING,
        Permission.EDIT_BOOKING,
        Permission.EXTEND_HOLD,
        Permission.CANCEL_PENDING_BOOKING,
        Permission.CHECKIN_CHECKOUT,
        Permission.RECORD_COUNTER_PAYMENT,
        Permission.MANAGE_BRANCHES,
        Permission.MANAGE_ROOMS,
        Permission.MANAGE_CUSTOMERS,
    ],
};
//# sourceMappingURL=enums.js.map