"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getVietnamDateString = getVietnamDateString;
exports.getVietnamMidnight = getVietnamMidnight;
exports.matchesDateFilter = matchesDateFilter;
exports.computeDateCounts = computeDateCounts;
function getVietnamDateString(date = new Date()) {
    const d = new Date(date);
    if (isNaN(d.getTime()))
        return '';
    const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    });
    return formatter.format(d);
}
function getVietnamMidnight(date = new Date()) {
    const dateStr = getVietnamDateString(date);
    return new Date(`${dateStr}T00:00:00+07:00`);
}
function matchesDateFilter(booking, view, sub = 'all', customRange, now = new Date()) {
    if (view === 'all')
        return true;
    const rawStart = booking.start_at || booking.booked_start_time;
    const rawEnd = booking.end_at || booking.booked_end_time;
    if (!rawStart || !rawEnd)
        return false;
    const startDateVN = getVietnamDateString(rawStart);
    const endDateVN = getVietnamDateString(rawEnd);
    const todayVN = getVietnamDateString(now);
    const startMs = new Date(rawStart).getTime();
    const endMs = new Date(rawEnd).getTime();
    const nowMs = now.getTime();
    if (view === 'today') {
        const isCheckinToday = startDateVN === todayVN;
        const isCheckoutToday = endDateVN === todayVN;
        const isStayingToday = (startMs <= nowMs && endMs >= nowMs) ||
            (startDateVN <= todayVN && endDateVN >= todayVN) ||
            booking.booking_status === 'checked_in';
        if (sub === 'all') {
            return isCheckinToday || isCheckoutToday || isStayingToday;
        }
        if (sub === 'checkin')
            return isCheckinToday;
        if (sub === 'checkout')
            return isCheckoutToday;
        if (sub === 'staying')
            return isStayingToday;
        return isCheckinToday || isCheckoutToday || isStayingToday;
    }
    if (view === 'upcoming') {
        const isAfterToday = startDateVN > todayVN;
        if (!isAfterToday && startMs <= nowMs) {
            return false;
        }
        const todayDate = new Date(`${todayVN}T00:00:00+07:00`);
        const tomorrowDate = new Date(todayDate.getTime() + 86400000);
        const tomorrowVN = getVietnamDateString(tomorrowDate);
        if (sub === 'all') {
            return isAfterToday;
        }
        if (sub === 'tomorrow') {
            return startDateVN === tomorrowVN;
        }
        if (sub === '7days') {
            const in7DaysDate = new Date(todayDate.getTime() + 7 * 86400000);
            const in7DaysVN = getVietnamDateString(in7DaysDate);
            return startDateVN >= tomorrowVN && startDateVN <= in7DaysVN;
        }
        if (sub === '30days') {
            const in30DaysDate = new Date(todayDate.getTime() + 30 * 86400000);
            const in30DaysVN = getVietnamDateString(in30DaysDate);
            return startDateVN >= tomorrowVN && startDateVN <= in30DaysVN;
        }
        if (sub === 'custom') {
            if (!customRange?.from && !customRange?.to)
                return isAfterToday;
            const fromVN = customRange.from ? getVietnamDateString(customRange.from) : '';
            const toVN = customRange.to ? getVietnamDateString(customRange.to) : '';
            if (fromVN && startDateVN < fromVN)
                return false;
            if (toVN && startDateVN > toVN)
                return false;
            return true;
        }
        return isAfterToday;
    }
    return true;
}
function computeDateCounts(bookings, apartmentId, now = new Date()) {
    let today = 0;
    let upcoming = 0;
    for (const b of bookings) {
        const status = b.booking_status || b.status;
        if (status === 'cancelled' || status === 'expired')
            continue;
        if (apartmentId && apartmentId > 0 && b.apartment_id && b.apartment_id !== apartmentId) {
            continue;
        }
        if (matchesDateFilter(b, 'today', 'all', undefined, now)) {
            today++;
        }
        if (matchesDateFilter(b, 'upcoming', 'all', undefined, now)) {
            upcoming++;
        }
    }
    return { today, upcoming };
}
//# sourceMappingURL=date-filters.js.map