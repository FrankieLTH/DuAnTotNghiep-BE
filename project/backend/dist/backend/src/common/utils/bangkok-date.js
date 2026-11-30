"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.bangkokDateString = bangkokDateString;
exports.parseBangkokDate = parseBangkokDate;
exports.isBangkokDateOnly = isBangkokDateOnly;
const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;
function bangkokDateString(date) {
    if (!Number.isFinite(date.getTime()))
        return '';
    return new Date(date.getTime() + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
}
function parseBangkokDate(value) {
    return new Date(`${value}T00:00:00+07:00`);
}
function isBangkokDateOnly(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
        return false;
    const date = parseBangkokDate(value);
    return Number.isFinite(date.getTime()) && bangkokDateString(date) === value;
}
//# sourceMappingURL=bangkok-date.js.map