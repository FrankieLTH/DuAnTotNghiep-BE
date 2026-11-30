"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.suggestRoomTypes = suggestRoomTypes;
function suggestRoomTypes(types, criteria) {
    if (!types || types.length === 0) {
        return [];
    }
    const totalPeople = Math.max(1, (criteria.adults || 1) + (criteria.children || 0));
    const rawRoomsWanted = criteria.roomsWanted !== undefined && criteria.roomsWanted !== null
        ? criteria.roomsWanted
        : 1;
    const n = Math.min(Math.max(1, rawRoomsWanted), totalPeople);
    let capacityGuests = criteria.adults || 1;
    if (typeof criteria.countableGuests === 'number') {
        capacityGuests = criteria.countableGuests;
    }
    else if (criteria.childrenAges && criteria.childrenAges.length > 0) {
        const olderChildren = criteria.childrenAges.filter((age) => age > 15).length;
        capacityGuests = (criteria.adults || 1) + olderChildren;
    }
    capacityGuests = Math.max(1, capacityGuests);
    const evaluated = types.map((room, idx) => {
        const maxGuests = room.maxGuests || 2;
        const availableCount = room.availableCount !== undefined && room.availableCount !== null
            ? room.availableCount
            : 0;
        const waste = maxGuests * n - capacityGuests;
        let fitStatus = 'ok';
        if (availableCount < n) {
            fitStatus = 'sold_out';
        }
        else if (waste < 0) {
            fitStatus = 'not_enough_capacity';
        }
        else {
            fitStatus = 'ok';
        }
        return {
            room,
            originalIndex: idx,
            waste,
            fitStatus,
            isBestFit: false,
            suggestedQty: 0,
        };
    });
    const okCandidates = evaluated.filter((item) => item.fitStatus === 'ok');
    if (okCandidates.length > 0) {
        let best = okCandidates[0];
        for (let i = 1; i < okCandidates.length; i++) {
            const curr = okCandidates[i];
            if (curr.waste < best.waste) {
                best = curr;
            }
            else if (curr.waste === best.waste) {
                if (curr.room.price < best.room.price) {
                    best = curr;
                }
                else if (curr.room.price === best.room.price) {
                    if (curr.originalIndex < best.originalIndex) {
                        best = curr;
                    }
                }
            }
        }
        best.isBestFit = true;
        best.suggestedQty = n;
    }
    evaluated.sort((a, b) => {
        if (a.isBestFit)
            return -1;
        if (b.isBestFit)
            return 1;
        const statusOrder = {
            ok: 0,
            not_enough_capacity: 1,
            sold_out: 2,
        };
        if (statusOrder[a.fitStatus] !== statusOrder[b.fitStatus]) {
            return statusOrder[a.fitStatus] - statusOrder[b.fitStatus];
        }
        if (a.fitStatus === 'ok') {
            if (a.waste !== b.waste)
                return a.waste - b.waste;
            if (a.room.price !== b.room.price)
                return a.room.price - b.room.price;
            return a.originalIndex - b.originalIndex;
        }
        if (a.fitStatus === 'not_enough_capacity') {
            if (a.waste !== b.waste)
                return b.waste - a.waste;
            if (a.room.price !== b.room.price)
                return a.room.price - b.room.price;
            return a.originalIndex - b.originalIndex;
        }
        if (a.room.price !== b.room.price)
            return a.room.price - b.room.price;
        return a.originalIndex - b.originalIndex;
    });
    return evaluated.map((item) => ({
        room: item.room,
        suggestedQty: item.suggestedQty,
        isBestFit: item.isBestFit,
        fitStatus: item.fitStatus,
        waste: item.waste,
        effectiveRooms: n,
        totalGuests: totalPeople,
        capacityGuests,
    }));
}
//# sourceMappingURL=roomSuggestion.js.map