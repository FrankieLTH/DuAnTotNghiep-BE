"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizeRoomNumber = normalizeRoomNumber;
exports.suggestFloor = suggestFloor;
exports.parseRoomNumberInput = parseRoomNumberInput;
exports.generateRoomNumbers = generateRoomNumbers;
exports.buildBatchPlan = buildBatchPlan;
exports.computeRoomDisplayStatus = computeRoomDisplayStatus;
exports.aggregateRoomTypeFeatures = aggregateRoomTypeFeatures;
exports.sortRoomsNatural = sortRoomsNatural;
function normalizeRoomNumber(s) {
    return s.trim().toUpperCase();
}
function suggestFloor(roomNumber) {
    const normalized = normalizeRoomNumber(roomNumber);
    const match = normalized.match(/(\d+)$/);
    if (!match)
        return null;
    const digits = match[1];
    if (digits.length < 2)
        return null;
    if (digits.length >= 3) {
        const floorPart = digits.slice(0, digits.length - 2);
        const floor = parseInt(floorPart, 10);
        return isNaN(floor) ? null : floor;
    }
    return 0;
}
const MAX_RANGE_SIZE = 100;
function parseRoomNumberInput(text, prefix = '') {
    const roomNumbers = [];
    const errors = [];
    const seen = new Set();
    if (!text || !text.trim()) {
        return { roomNumbers: [], errors: [] };
    }
    const tokens = text.split(/[,\n]+/).map(t => t.trim()).filter(t => t.length > 0);
    for (const token of tokens) {
        const rangeMatch = token.match(/^([A-Za-z]*?)(\d+)\s*-\s*([A-Za-z]*?)(\d+)$/);
        if (rangeMatch) {
            const prefixA = rangeMatch[1].toUpperCase();
            const numA = parseInt(rangeMatch[2], 10);
            const prefixB = rangeMatch[3].toUpperCase();
            const numB = parseInt(rangeMatch[4], 10);
            if (prefixA !== prefixB && !(prefixA === '' && prefixB === '')) {
                errors.push(`Token "${token}": tiền tố hai đầu không khớp (${prefixA} vs ${prefixB})`);
                continue;
            }
            if (numA > numB) {
                errors.push(`Token "${token}": số bắt đầu (${numA}) lớn hơn số kết thúc (${numB})`);
                continue;
            }
            const rangeSize = numB - numA + 1;
            if (rangeSize > MAX_RANGE_SIZE) {
                errors.push(`Token "${token}": dải quá lớn (${rangeSize} > ${MAX_RANGE_SIZE})`);
                continue;
            }
            const usedPrefix = prefixA || prefix.toUpperCase();
            const padLength = Math.max(rangeMatch[2].length, rangeMatch[4].length);
            for (let n = numA; n <= numB; n++) {
                const rn = normalizeRoomNumber(usedPrefix + String(n).padStart(padLength, '0'));
                if (!seen.has(rn)) {
                    seen.add(rn);
                    roomNumbers.push(rn);
                }
            }
            continue;
        }
        const singleMatch = token.match(/^([A-Za-z\-]*)(\d+)$/) || token.match(/^(\d+)$/);
        if (singleMatch) {
            const rawPrefix = (singleMatch.length === 3 ? singleMatch[1] : '').toUpperCase();
            const usedPrefix = rawPrefix || prefix.toUpperCase();
            const digits = singleMatch[singleMatch.length - 1];
            const rn = normalizeRoomNumber(usedPrefix + digits);
            if (!seen.has(rn)) {
                seen.add(rn);
                roomNumbers.push(rn);
            }
            continue;
        }
        errors.push(`Token "${token}": cú pháp không hợp lệ (dùng "P101" hoặc "101-110")`);
    }
    return { roomNumbers, errors };
}
function generateRoomNumbers(options) {
    const { prefix, floorFrom, floorTo, perFloor, startIndex = 1, skipNumbers = ['4', '13'], } = options;
    const results = [];
    for (let floor = floorFrom; floor <= floorTo; floor++) {
        let count = 0;
        let index = floor === floorFrom ? startIndex : 1;
        while (count < perFloor && index <= 99) {
            const digits = floor === 0
                ? String(index).padStart(2, '0')
                : `${floor}${String(index).padStart(2, '0')}`;
            const isSkipped = skipNumbers.some(pattern => digits.includes(pattern));
            if (!isSkipped) {
                results.push(normalizeRoomNumber(prefix + digits));
                count++;
            }
            index++;
        }
    }
    return results;
}
function buildBatchPlan(groups, common) {
    const plan = [];
    const duplicatesWithinBatch = [];
    const errors = [];
    const globalSeen = new Map();
    for (const group of groups) {
        const mergedFeatureIds = Array.from(new Set([
            ...(common.commonFeatureIds || []),
            ...(group.featureIds || []),
        ]));
        for (const rawRn of group.roomNumbers) {
            const rn = normalizeRoomNumber(rawRn);
            if (!rn)
                continue;
            if (globalSeen.has(rn)) {
                duplicatesWithinBatch.push(rn);
                errors.push(`Số phòng "${rn}" trùng giữa nhóm "${globalSeen.get(rn)}" và nhóm "${group.label}"`);
                continue;
            }
            globalSeen.set(rn, group.label);
            const floor = suggestFloor(rn);
            plan.push({
                roomNumber: rn,
                floor,
                roomGroupId: group.roomGroupId ?? null,
                roomTypeId: group.roomTypeId,
                featureIds: mergedFeatureIds,
                note: group.note,
                label: group.label,
            });
        }
    }
    return { plan, duplicatesWithinBatch, errors };
}
function computeRoomDisplayStatus(room, activeBlocks, hasCheckedInBooking, now = new Date()) {
    if (room.status === 'maintenance' || room.status === 'inactive')
        return 'Bảo trì';
    if (room.status === 'occupied' || hasCheckedInBooking)
        return 'Đang lưu trú';
    if (room.status === 'cleaning' || room.housekeeping === 'dirty')
        return 'Cần dọn dẹp';
    const isBlocked = activeBlocks.some(block => {
        const from = new Date(block.from_at);
        const to = block.to_at ? new Date(block.to_at) : null;
        return from <= now && (to === null || to > now);
    });
    if (isBlocked)
        return 'Bảo trì';
    return 'Sẵn sàng';
}
function aggregateRoomTypeFeatures(rooms) {
    const activeRooms = rooms.filter(r => !r.is_hidden && !r.deleted_at);
    if (activeRooms.length === 0)
        return [];
    const featureCount = new Map();
    for (const room of activeRooms) {
        for (const fid of room.feature_ids ?? []) {
            featureCount.set(fid, (featureCount.get(fid) ?? 0) + 1);
        }
    }
    const result = [];
    for (const [featureId, count] of featureCount.entries()) {
        result.push({
            featureId,
            scope: count === activeRooms.length ? 'all' : 'some',
        });
    }
    return result;
}
function sortRoomsNatural(rooms) {
    return [...rooms].sort((a, b) => {
        if (a.floor !== b.floor)
            return a.floor - b.floor;
        return a.room_number.localeCompare(b.room_number, undefined, { numeric: true, sensitivity: 'base' });
    });
}
//# sourceMappingURL=rooms.js.map