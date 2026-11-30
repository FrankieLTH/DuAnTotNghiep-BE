"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.formatRoomDigits = formatRoomDigits;
exports.parseRoomNumber = parseRoomNumber;
exports.parseDigitsOnly = parseDigitsOnly;
exports.isTabooNumber = isTabooNumber;
exports.getNextFloorRoomDigits = getNextFloorRoomDigits;
exports.findNextStartDigitsForPrefix = findNextStartDigitsForPrefix;
exports.generateFloorRoomsBatch = generateFloorRoomsBatch;
exports.sortRoomsNatural = sortRoomsNatural;
function formatRoomDigits(floor, indexInFloor) {
    const safeFloor = Math.max(0, floor);
    const safeIndex = Math.min(10, Math.max(1, indexInFloor));
    const indexStr = String(safeIndex).padStart(2, '0');
    return `${safeFloor}${indexStr}`;
}
function parseRoomNumber(fullRoomNumber) {
    const raw = (fullRoomNumber || '').trim();
    const match = raw.match(/^([^\d]*)(\d+)$/);
    if (!match) {
        return {
            prefix: raw,
            digitsStr: '001',
            floor: 0,
            indexInFloor: 1,
        };
    }
    const prefix = match[1];
    const digitsStr = match[2];
    let floor = 0;
    let indexInFloor = 1;
    if (digitsStr.length >= 3) {
        indexInFloor = parseInt(digitsStr.slice(-2), 10);
        floor = parseInt(digitsStr.slice(0, -2), 10);
    }
    else {
        indexInFloor = parseInt(digitsStr, 10);
        floor = 0;
    }
    return {
        prefix,
        digitsStr,
        floor: isNaN(floor) ? 0 : floor,
        indexInFloor: isNaN(indexInFloor) || indexInFloor <= 0 ? 1 : indexInFloor,
    };
}
function parseDigitsOnly(digitsStr) {
    const parsed = parseRoomNumber(`ROOM${digitsStr}`);
    return { floor: parsed.floor, indexInFloor: parsed.indexInFloor };
}
function isTabooNumber(numStr, skip4 = true, skip13 = true) {
    if (skip4 && numStr.includes('4')) {
        return true;
    }
    if (skip13 && (numStr.includes('13') || numStr.endsWith('13'))) {
        return true;
    }
    return false;
}
function getNextFloorRoomDigits(currentDigitsStr, skip4 = true, skip13 = true) {
    let { floor, indexInFloor } = parseDigitsOnly(currentDigitsStr);
    let safety = 0;
    while (safety < 1000) {
        safety++;
        if (indexInFloor < 10) {
            indexInFloor++;
        }
        else {
            floor++;
            indexInFloor = 1;
        }
        const candidateStr = formatRoomDigits(floor, indexInFloor);
        if (!isTabooNumber(candidateStr, skip4, skip13)) {
            return candidateStr;
        }
    }
    return formatRoomDigits(floor, indexInFloor);
}
function findNextStartDigitsForPrefix(existingRoomNumbers, prefix, skip4 = true, skip13 = true) {
    const cleanPrefix = (prefix || '').trim().toLowerCase();
    const matching = existingRoomNumbers
        .map(rn => parseRoomNumber(rn))
        .filter(p => p.prefix.toLowerCase() === cleanPrefix);
    if (matching.length === 0) {
        return { latestRoom: null, nextDigits: '001' };
    }
    matching.sort((a, b) => {
        if (a.floor !== b.floor)
            return b.floor - a.floor;
        return b.indexInFloor - a.indexInFloor;
    });
    const latest = matching[0];
    const nextDigits = getNextFloorRoomDigits(latest.digitsStr, skip4, skip13);
    return {
        latestRoom: `${latest.prefix}${latest.digitsStr}`,
        nextDigits,
    };
}
function generateFloorRoomsBatch(prefix, startDigitsStr, count, skip4 = true, skip13 = true, existingNumbers = []) {
    const cleanPrefix = (prefix || '').trim();
    const existingSet = new Set(existingNumbers.map(n => n.trim().toLowerCase()));
    const result = [];
    let { floor, indexInFloor } = parseDigitsOnly(startDigitsStr);
    let currentDigits = formatRoomDigits(floor, indexInFloor);
    if (isTabooNumber(currentDigits, skip4, skip13)) {
        currentDigits = getNextFloorRoomDigits(currentDigits, skip4, skip13);
    }
    let safety = 0;
    while (result.length < count && safety < 2000) {
        safety++;
        const fullRoomNumber = `${cleanPrefix}${currentDigits}`;
        const isDuplicate = existingSet.has(fullRoomNumber.toLowerCase());
        result.push({
            id: `gen-${fullRoomNumber}-${Date.now()}-${Math.random()}`,
            room_number: fullRoomNumber,
            special_features: '',
            isDuplicate,
        });
        if (result.length < count) {
            currentDigits = getNextFloorRoomDigits(currentDigits, skip4, skip13);
        }
    }
    return result;
}
function sortRoomsNatural(rooms) {
    return [...rooms].sort((a, b) => {
        const pA = parseRoomNumber(a.room_number);
        const pB = parseRoomNumber(b.room_number);
        const prefixCmp = pA.prefix.localeCompare(pB.prefix, 'vi', { sensitivity: 'base' });
        if (prefixCmp !== 0)
            return prefixCmp;
        if (pA.floor !== pB.floor)
            return pA.floor - pB.floor;
        return pA.indexInFloor - pB.indexInFloor;
    });
}
//# sourceMappingURL=roomNumbering.js.map