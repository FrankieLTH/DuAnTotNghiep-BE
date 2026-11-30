"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.calculateAge = calculateAge;
exports.isChildUnder10 = isChildUnder10;
exports.isValidStatusTransition = isValidStatusTransition;
exports.maskDocumentNumber = maskDocumentNumber;
exports.calculateAvailableRooms = calculateAvailableRooms;
exports.calculateBookingPrice = calculateBookingPrice;
const enums_1 = require("./enums");
const constants_1 = require("./constants");
function calculateAge(dob, referenceDate = new Date()) {
    const birth = new Date(dob);
    const ref = new Date(referenceDate);
    if (isNaN(birth.getTime()) || isNaN(ref.getTime())) {
        return 0;
    }
    let age = ref.getFullYear() - birth.getFullYear();
    const monthDiff = ref.getMonth() - birth.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && ref.getDate() < birth.getDate())) {
        age--;
    }
    return Math.max(0, age);
}
function isChildUnder10(dob, checkInDate) {
    return calculateAge(dob, checkInDate) < constants_1.CHILD_AGE_THRESHOLD;
}
function isValidStatusTransition(currentStatus, newStatus) {
    if (currentStatus === newStatus) {
        return true;
    }
    const validTransitions = {
        [enums_1.BookingStatus.DRAFT]: [enums_1.BookingStatus.PENDING_PAYMENT, enums_1.BookingStatus.EXPIRED],
        [enums_1.BookingStatus.PENDING_PAYMENT]: [enums_1.BookingStatus.CONFIRMED, enums_1.BookingStatus.EXPIRED, enums_1.BookingStatus.CANCELLED],
        [enums_1.BookingStatus.CONFIRMED]: [enums_1.BookingStatus.CHECKED_IN, enums_1.BookingStatus.CANCELLED],
        [enums_1.BookingStatus.CHECKED_IN]: [enums_1.BookingStatus.CHECKED_OUT],
        [enums_1.BookingStatus.CHECKED_OUT]: [],
        [enums_1.BookingStatus.EXPIRED]: [],
        [enums_1.BookingStatus.CANCELLED]: [],
    };
    const allowed = validTransitions[currentStatus] || [];
    return allowed.includes(newStatus);
}
function maskDocumentNumber(docNumber) {
    if (!docNumber || typeof docNumber !== 'string') {
        return 'Chưa cung cấp';
    }
    const trimmed = docNumber.trim();
    if (trimmed.length < 7) {
        return '****';
    }
    const firstFour = trimmed.slice(0, 4);
    const lastThree = trimmed.slice(-3);
    return `${firstFour}****${lastThree}`;
}
function calculateAvailableRooms(totalRoomsAvailableWithLock, occupiedOrHeldRoomsCount) {
    return Math.max(0, totalRoomsAvailableWithLock - occupiedOrHeldRoomsCount);
}
function calculateBookingPrice(basePricePerNight, checkIn, checkOut, _bookingType = enums_1.BookingType.OVERNIGHT, discountAmount = 0) {
    const start = new Date(checkIn);
    const end = new Date(checkOut);
    const diffTime = Math.abs(end.getTime() - start.getTime());
    const nights = Math.max(1, Math.ceil(diffTime / (1000 * 60 * 60 * 24)));
    const rawTotal = basePricePerNight * nights;
    const safeDiscount = Math.min(rawTotal, Math.max(0, discountAmount || 0));
    const finalTotal = rawTotal - safeDiscount;
    return {
        nights,
        rawTotal,
        discount: safeDiscount,
        finalTotal,
    };
}
//# sourceMappingURL=helpers.js.map