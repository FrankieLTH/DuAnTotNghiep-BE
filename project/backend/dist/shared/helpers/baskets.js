"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_BASKET_CONFIG = exports.STAY_TYPE_FACTORS = void 0;
exports.calculateNights = calculateNights;
exports.calculateRoomPrice = calculateRoomPrice;
exports.calculateVoucherDiscount = calculateVoucherDiscount;
exports.generateCombos = generateCombos;
exports.distributeGuests = distributeGuests;
exports.buildReasons = buildReasons;
exports.buildBaskets = buildBaskets;
exports.fallbackBaskets = fallbackBaskets;
exports.STAY_TYPE_FACTORS = {
    overnight: { factor: 0.7, checkIn: '19:00', checkOut: '12:00', name: 'Qua đêm' },
    daytime: { factor: 0.7, checkIn: '07:00', checkOut: '17:00', name: 'Trong ngày' },
    fullday: { factor: 1.0, checkIn: '14:00', checkOut: '12:00', name: 'Qua ngày' },
};
function calculateNights(checkIn, checkOut) {
    if (!checkIn || !checkOut)
        return 1;
    const d1 = new Date(checkIn);
    const d2 = new Date(checkOut);
    const diffTime = d2.getTime() - d1.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return Math.max(1, isNaN(diffDays) ? 1 : diffDays);
}
function calculateRoomPrice(basePrice, stayType = 'fullday', checkIn, checkOut) {
    const normType = stayType?.toLowerCase() || 'fullday';
    const cfg = exports.STAY_TYPE_FACTORS[normType] || exports.STAY_TYPE_FACTORS.fullday;
    const nights = normType === 'daytime' ? 1 : calculateNights(checkIn, checkOut);
    const priceFactor = cfg.factor;
    const unitPrice = Math.round(basePrice * priceFactor) * nights;
    return { unitPrice, nights, priceFactor };
}
function calculateVoucherDiscount(orderSubtotal, voucher) {
    if (!voucher || orderSubtotal <= 0)
        return 0;
    if (voucher.min_order_value && orderSubtotal < voucher.min_order_value)
        return 0;
    let discount = 0;
    if (voucher.discount_type === 'percentage') {
        discount = (orderSubtotal * voucher.discount_value) / 100;
        if (voucher.max_discount_amount && voucher.max_discount_amount > 0) {
            discount = Math.min(discount, voucher.max_discount_amount);
        }
    }
    else {
        discount = voucher.discount_value;
    }
    return Math.min(orderSubtotal, Math.round(discount));
}
exports.DEFAULT_BASKET_CONFIG = {
    maxSpare: 3,
    maxBaskets: 8,
    maxCombos: 200,
};
function generateCombos(types, n, cfg = exports.DEFAULT_BASKET_CONFIG) {
    const combos = [];
    if (types.length === 0 || n <= 0)
        return combos;
    function recurse(startIdx, current) {
        if (combos.length >= cfg.maxCombos)
            return;
        if (current.length === n) {
            combos.push([...current]);
            return;
        }
        for (let i = startIdx; i < types.length; i++) {
            if (current.length && current[0].apartmentId !== types[i].apartmentId)
                continue;
            current.push(types[i]);
            recurse(i, current);
            current.pop();
        }
    }
    recurse(0, []);
    return combos;
}
function distributeGuests(combo, adults, children) {
    const n = combo.length;
    if (adults < n)
        return null;
    const slots = combo.map(() => ({ adults: 1, children: 0 }));
    let remainingAdults = adults - n;
    while (remainingAdults > 0) {
        let bestIdx = -1;
        let maxRemainingCapacity = -1;
        for (let i = 0; i < n; i++) {
            const roomCapacity = combo[i].maxOccupancy;
            const current = slots[i].adults;
            const remainingSpace = roomCapacity - current;
            if (remainingSpace > 0 && remainingSpace > maxRemainingCapacity) {
                maxRemainingCapacity = remainingSpace;
                bestIdx = i;
            }
        }
        if (bestIdx === -1) {
            return null;
        }
        slots[bestIdx].adults += 1;
        remainingAdults -= 1;
    }
    let remainingChildren = children;
    let childIdx = 0;
    while (remainingChildren > 0) {
        slots[childIdx % n].children += 1;
        remainingChildren -= 1;
        childIdx += 1;
    }
    return slots;
}
function buildReasons(combo, slots, spare, adults) {
    const reasons = [];
    if (spare === 0) {
        reasons.push(`Vừa đủ chuẩn cho ${adults} người lớn (0 chỗ thừa)`);
    }
    else {
        reasons.push(`Dư ${spare} chỗ nghỉ thoải mái cho đoàn`);
    }
    for (const rt of combo) {
        if (rt.availableCount > 0 && rt.availableCount <= 2) {
            const reason = `Chỉ còn ${rt.availableCount} phòng ${rt.name}`;
            if (!reasons.includes(reason))
                reasons.push(reason);
        }
    }
    const hasKing = combo.some((rt) => rt.bedConfig?.toLowerCase().includes('king') || rt.bedConfig?.includes('1m8'));
    if (hasKing && !reasons.includes('Có phòng giường King 1m8 rộng rãi')) {
        reasons.push('Có phòng giường King 1m8 rộng rãi');
    }
    const hasSpecial = combo.some((rt) => rt.specialFeatures && rt.specialFeatures.trim().length > 0);
    if (hasSpecial) {
        const feat = combo.find((rt) => rt.specialFeatures)?.specialFeatures;
        if (feat)
            reasons.push(`Đặc điểm nổi bật: ${feat}`);
    }
    return reasons.slice(0, 3);
}
function buildBaskets(criteria, availability, cfg = exports.DEFAULT_BASKET_CONFIG, voucher) {
    const n = criteria.rooms || 1;
    const adults = criteria.adults || 1;
    const children = criteria.children || 0;
    if (n > adults || n <= 0 || adults <= 0)
        return [];
    const validTypes = availability.filter((rt) => rt.availableCount >= 1);
    if (validTypes.length === 0)
        return [];
    const rawCombos = generateCombos(validTypes, n, cfg);
    const validCombosWithSlots = [];
    for (const combo of rawCombos) {
        const countMap = new Map();
        for (const rt of combo) {
            const key = rt.variantKey || String(rt.roomTypeId);
            countMap.set(key, (countMap.get(key) || 0) + 1);
        }
        let isCountOk = true;
        for (const [rtId, count] of countMap.entries()) {
            const rt = validTypes.find((t) => (t.variantKey || String(t.roomTypeId)) === rtId);
            if (!rt || count > rt.availableCount) {
                isCountOk = false;
                break;
            }
        }
        if (!isCountOk)
            continue;
        const totalCapacity = combo.reduce((sum, rt) => sum + rt.maxOccupancy, 0);
        if (totalCapacity < adults)
            continue;
        const spare = totalCapacity - adults;
        if (spare < 0 || spare > cfg.maxSpare)
            continue;
        const slots = distributeGuests(combo, adults, children);
        if (!slots)
            continue;
        validCombosWithSlots.push({
            combo,
            slots,
            spare,
            totalCapacity,
        });
    }
    if (validCombosWithSlots.length === 0)
        return [];
    const baskets = [];
    const nights = calculateNights(criteria.checkIn, criteria.checkOut);
    let basketCounter = 1;
    for (const item of validCombosWithSlots) {
        const { combo, slots, spare, totalCapacity } = item;
        const groupMap = new Map();
        for (let i = 0; i < combo.length; i++) {
            const rt = combo[i];
            const slot = slots[i];
            const key = rt.variantKey || String(rt.roomTypeId);
            if (!groupMap.has(key)) {
                groupMap.set(key, { rt, qty: 1, guests: [slot] });
            }
            else {
                const existing = groupMap.get(key);
                existing.qty += 1;
                existing.guests.push(slot);
            }
        }
        let subtotalPrice = 0;
        const basketItems = [];
        for (const group of groupMap.values()) {
            const { unitPrice: typePrice, nights: stayNights } = calculateRoomPrice(group.rt.basePrice, criteria.stayType, criteria.checkIn, criteria.checkOut);
            const unitPrice = typePrice + Number(group.rt.featurePricePerNight || 0) * stayNights;
            const totalItemPrice = unitPrice * group.qty;
            subtotalPrice += totalItemPrice;
            basketItems.push({
                roomTypeId: group.rt.roomTypeId,
                variantKey: group.rt.variantKey, roomIds: group.rt.roomIds?.slice(0, group.qty), featurePricePerNight: group.rt.featurePricePerNight || 0, features: group.rt.features || [],
                roomId: group.rt.roomId,
                maxOccupancy: group.rt.maxOccupancy,
                roomTypeName: group.rt.name,
                quantity: group.qty,
                area: group.rt.area,
                bedConfig: group.rt.bedConfig,
                image: group.rt.image,
                basePrice: group.rt.basePrice,
                unitPrice,
                specialFeatures: group.rt.specialFeatures,
                guests: group.guests,
            });
        }
        const discount = calculateVoucherDiscount(subtotalPrice, voucher);
        const finalTotalPrice = Math.max(0, subtotalPrice - discount);
        const nightlyPrice = Math.round(finalTotalPrice / nights);
        const reasons = buildReasons(combo, slots, spare, adults);
        baskets.push({
            id: `basket_${basketCounter++}`,
            apartmentId: combo[0]?.apartmentId,
            apartmentName: combo[0]?.apartmentName,
            items: basketItems,
            totalRooms: n,
            totalCapacity,
            spare,
            nightlyPrice,
            totalPrice: finalTotalPrice,
            discountAmount: discount > 0 ? discount : undefined,
            tags: [],
            reasons,
        });
    }
    const uniqueBaskets = [];
    const seenCombos = new Set();
    for (const b of baskets) {
        const signature = b.items
            .map((it) => `${it.variantKey || it.roomTypeId}x${it.quantity}`)
            .sort()
            .join('|');
        if (!seenCombos.has(signature)) {
            seenCombos.add(signature);
            uniqueBaskets.push(b);
        }
    }
    if (criteria.sort === 'price_asc') {
        uniqueBaskets.sort((a, b) => a.totalPrice - b.totalPrice);
    }
    else if (criteria.sort === 'price_desc') {
        uniqueBaskets.sort((a, b) => b.totalPrice - a.totalPrice);
    }
    else {
        uniqueBaskets.sort((a, b) => {
            if (a.spare !== b.spare)
                return a.spare - b.spare;
            return a.totalPrice - b.totalPrice;
        });
    }
    const finalBaskets = uniqueBaskets.slice(0, cfg.maxBaskets);
    if (finalBaskets.length > 0) {
        for (const b of finalBaskets) {
            if (b.spare === 0)
                b.tags.push('exact_fit');
        }
        let minPriceBasket = finalBaskets[0];
        for (const b of finalBaskets) {
            if (b.totalPrice < minPriceBasket.totalPrice) {
                minPriceBasket = b;
            }
        }
        if (!minPriceBasket.tags.includes('cheapest')) {
            minPriceBasket.tags.push('cheapest');
        }
    }
    return finalBaskets;
}
function fallbackBaskets(criteria, availability, cfg = exports.DEFAULT_BASKET_CONFIG, voucher) {
    const relaxedCfg = { ...cfg, maxSpare: 6, maxBaskets: 3 };
    const resSpare = buildBaskets(criteria, availability, relaxedCfg, voucher);
    if (resSpare.length > 0) {
        return resSpare.map((b) => ({
            ...b,
            relaxed: {
                field: 'spare',
                note: `Đề xuất không gian rộng hơn (Dư ${b.spare} chỗ nghỉ)`,
            },
        }));
    }
    if (criteria.adults >= (criteria.rooms || 1) + 1) {
        const resRooms = buildBaskets({ ...criteria, rooms: (criteria.rooms || 1) + 1 }, availability, cfg, voucher);
        if (resRooms.length > 0) {
            return resRooms.slice(0, 3).map((b) => ({
                ...b,
                relaxed: {
                    field: 'rooms',
                    note: `Đề xuất tách thêm thành ${criteria.rooms + 1} phòng để nghỉ ngơi thoải mái hơn`,
                },
            }));
        }
    }
    if (criteria.stayType !== 'fullday') {
        const resStayType = buildBaskets({ ...criteria, stayType: 'fullday' }, availability, cfg, voucher);
        if (resStayType.length > 0) {
            return resStayType.slice(0, 3).map((b) => ({
                ...b,
                relaxed: {
                    field: 'stayType',
                    note: 'Đề xuất chuyển sang gói lưu trú Qua ngày (14:00 → 12:00)',
                },
            }));
        }
    }
    return [];
}
//# sourceMappingURL=baskets.js.map