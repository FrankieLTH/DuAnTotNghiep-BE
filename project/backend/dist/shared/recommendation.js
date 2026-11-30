"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STAY_TYPE_FACTORS = exports.DEFAULT_SCORING_CONFIG = void 0;
exports.computeStayWindow = computeStayWindow;
exports.isOverlap = isOverlap;
exports.distributeGuests = distributeGuests;
exports.buildPlans = buildPlans;
exports.scorePlans = scorePlans;
exports.buildReasons = buildReasons;
exports.recommend = recommend;
exports.generateFallbackCandidates = generateFallbackCandidates;
exports.recommendWithFallback = recommendWithFallback;
exports.DEFAULT_SCORING_CONFIG = {
    weights: {
        fit: 35,
        price: 35,
        bed: 15,
        split: 15,
    },
    maxPlans: 20,
    topN: 3,
};
exports.STAY_TYPE_FACTORS = {
    overnight: { factor: 0.7, checkIn: '19:00', checkOut: '12:00', name: 'Qua đêm' },
    daytime: { factor: 0.7, checkIn: '07:00', checkOut: '17:00', name: 'Trong ngày' },
    daily: { factor: 0.7, checkIn: '07:00', checkOut: '17:00', name: 'Trong ngày' },
    fullday: { factor: 1.0, checkIn: '14:00', checkOut: '12:00', name: 'Qua ngày' },
    extended: { factor: 1.0, checkIn: '14:00', checkOut: '12:00', name: 'Qua ngày' },
};
function computeStayWindow(checkIn, checkOut, stayType, stayConfig = exports.STAY_TYPE_FACTORS) {
    const normType = (stayType || 'overnight').toLowerCase();
    const cfg = stayConfig[normType] || exports.STAY_TYPE_FACTORS.overnight;
    const inDate = checkIn ? checkIn.split('T')[0] : new Date().toISOString().split('T')[0];
    let outDate = checkOut ? checkOut.split('T')[0] : inDate;
    let nightsOrDays = 1;
    const startAt = `${inDate}T${cfg.checkIn}:00`;
    if (normType === 'daytime' || normType === 'daily') {
        const endAt = `${inDate}T${cfg.checkOut}:00`;
        return {
            startAt,
            endAt,
            nightsOrDays: 1,
            priceFactor: cfg.factor,
            name: cfg.name,
        };
    }
    const sDate = new Date(inDate);
    const eDate = new Date(outDate);
    const diffDays = Math.max(1, Math.ceil((eDate.getTime() - sDate.getTime()) / (1000 * 60 * 60 * 24)));
    nightsOrDays = diffDays;
    if (outDate <= inDate) {
        const nextDay = new Date(sDate.getTime() + 86400000);
        outDate = nextDay.toISOString().split('T')[0];
        nightsOrDays = 1;
    }
    const endAt = `${outDate}T${cfg.checkOut}:00`;
    return {
        startAt,
        endAt,
        nightsOrDays,
        priceFactor: cfg.factor,
        name: cfg.name,
    };
}
function isOverlap(startA, endA, startB, endB) {
    const sA = new Date(startA).getTime();
    const eA = new Date(endA).getTime();
    const sB = new Date(startB).getTime();
    const eB = new Date(endB).getTime();
    return sA < eB && eA > sB;
}
function distributeGuests(totalAdults, totalChildren, roomsCount) {
    if (roomsCount <= 0)
        return [];
    const rooms = [];
    const baseAdults = Math.floor(totalAdults / roomsCount);
    let remAdults = totalAdults % roomsCount;
    const baseChildren = Math.floor(totalChildren / roomsCount);
    let remChildren = totalChildren % roomsCount;
    for (let i = 0; i < roomsCount; i++) {
        const rAdults = baseAdults + (remAdults > 0 ? 1 : 0);
        if (remAdults > 0)
            remAdults--;
        const rChildren = baseChildren + (remChildren > 0 ? 1 : 0);
        if (remChildren > 0)
            remChildren--;
        rooms.push({
            adults: Math.max(1, rAdults),
            children: rChildren,
        });
    }
    return rooms;
}
function buildPlans(criteria, availableRoomTypes, config = exports.DEFAULT_SCORING_CONFIG) {
    const { adults, rooms, stayType, checkIn, checkOut } = criteria;
    if (!availableRoomTypes || availableRoomTypes.length === 0 || rooms < 1 || adults < rooms) {
        return [];
    }
    const stayWindow = computeStayWindow(checkIn, checkOut, stayType);
    const factor = stayWindow.priceFactor;
    const nights = stayWindow.nightsOrDays;
    const validTypes = availableRoomTypes.filter((rt) => rt.availableCount > 0);
    if (validTypes.length === 0)
        return [];
    const rawPlans = [];
    if (rooms === 1) {
        for (const rt of validTypes) {
            if (rt.maxOccupancy >= adults) {
                const guestAllocation = distributeGuests(adults, criteria.children, 1);
                const totalPrice = (Math.round(rt.basePrice * factor) + (rt.featurePricePerNight || 0)) * nights;
                const bedText = (rt.bedConfig || '').toLowerCase();
                const prefersDouble = criteria.children > 0 || adults % 2 === 0;
                const isDouble = bedText.includes('đôi') || bedText.includes('queen') || bedText.includes('king') || bedText.includes('double');
                const hasBedMatch = prefersDouble ? isDouble : !isDouble;
                rawPlans.push({
                    items: [
                        {
                            roomTypeId: rt.roomTypeId,
                            roomIds: rt.roomIds?.slice(0, 1),
                            features: rt.features,
                            featurePricePerNight: rt.featurePricePerNight,
                            name: rt.name,
                            quantity: 1,
                            basePrice: rt.basePrice,
                            maxOccupancy: rt.maxOccupancy,
                            availableCount: rt.availableCount,
                            area: rt.area,
                            bedConfig: rt.bedConfig,
                            image: rt.image,
                            guests: guestAllocation,
                        },
                    ],
                    totalRooms: 1,
                    totalCapacity: rt.maxOccupancy,
                    totalPrice,
                    averageArea: rt.area || 28,
                    distinctTypesCount: 1,
                    hasBedPreferenceMatch: hasBedMatch,
                });
                if (rawPlans.length >= config.maxPlans)
                    break;
            }
        }
        return rawPlans;
    }
    function findCombinations(typeIndex, currentRooms, currentPlan) {
        if (rawPlans.length >= config.maxPlans)
            return;
        if (currentRooms === rooms) {
            const totalCapacity = currentPlan.reduce((sum, item) => sum + item.type.maxOccupancy * item.qty, 0);
            if (totalCapacity < adults)
                return;
            const allGuestSlots = distributeGuests(adults, criteria.children, rooms);
            let slotIdx = 0;
            let totalPrice = 0;
            let totalArea = 0;
            let totalRoomsCount = 0;
            let bedMatches = 0;
            const planItems = [];
            for (const item of currentPlan) {
                const itemSlots = allGuestSlots.slice(slotIdx, slotIdx + item.qty);
                slotIdx += item.qty;
                totalPrice += (Math.round(item.type.basePrice * factor) + (item.type.featurePricePerNight || 0)) * nights * item.qty;
                totalArea += (item.type.area || 28) * item.qty;
                totalRoomsCount += item.qty;
                const bedText = (item.type.bedConfig || '').toLowerCase();
                const prefersDouble = criteria.children > 0 || adults % 2 === 0;
                const isDouble = bedText.includes('đôi') || bedText.includes('queen') || bedText.includes('king') || bedText.includes('double');
                if (prefersDouble ? isDouble : !isDouble) {
                    bedMatches += item.qty;
                }
                planItems.push({
                    roomTypeId: item.type.roomTypeId,
                    roomIds: item.type.roomIds?.slice(0, item.qty),
                    features: item.type.features,
                    featurePricePerNight: item.type.featurePricePerNight,
                    name: item.type.name,
                    quantity: item.qty,
                    basePrice: item.type.basePrice,
                    maxOccupancy: item.type.maxOccupancy,
                    availableCount: item.type.availableCount,
                    area: item.type.area,
                    bedConfig: item.type.bedConfig,
                    image: item.type.image,
                    guests: itemSlots,
                });
            }
            rawPlans.push({
                items: planItems,
                totalRooms: totalRoomsCount,
                totalCapacity,
                totalPrice,
                averageArea: Math.round(totalArea / totalRoomsCount),
                distinctTypesCount: currentPlan.length,
                hasBedPreferenceMatch: bedMatches >= Math.ceil(totalRoomsCount / 2),
            });
            return;
        }
        if (typeIndex >= validTypes.length)
            return;
        const rt = validTypes[typeIndex];
        const maxQtyForType = Math.min(rooms - currentRooms, rt.availableCount);
        for (let qty = maxQtyForType; qty >= 0; qty--) {
            if (qty > 0) {
                currentPlan.push({ type: rt, qty });
            }
            findCombinations(typeIndex + 1, currentRooms + qty, currentPlan);
            if (qty > 0) {
                currentPlan.pop();
            }
        }
    }
    findCombinations(0, 0, []);
    return rawPlans;
}
function scorePlans(plans, criteria, config = exports.DEFAULT_SCORING_CONFIG) {
    if (!plans || plans.length === 0)
        return [];
    const { fit: wFit, price: wPrice, bed: wBed, split: wSplit } = config.weights;
    const prices = plans.map((p) => p.totalPrice);
    const minPrice = Math.min(...prices);
    const maxPrice = Math.max(...prices);
    return plans.map((plan) => {
        const surplus = plan.totalCapacity - criteria.adults;
        let fitScore = 0;
        if (surplus === 0 || surplus === 1) {
            fitScore = wFit;
        }
        else if (surplus > 1 && plan.totalCapacity > 0) {
            const penaltyRatio = surplus / plan.totalCapacity;
            fitScore = Math.max(0, wFit * (1 - penaltyRatio));
        }
        let priceScore = wPrice;
        if (maxPrice > minPrice) {
            const ratio = (plan.totalPrice - minPrice) / (maxPrice - minPrice);
            priceScore = Math.max(0, wPrice * (1 - ratio));
        }
        const bedScore = plan.hasBedPreferenceMatch ? wBed : Math.round(wBed * 0.4);
        let splitScore = wSplit;
        if (plan.distinctTypesCount > 1) {
            splitScore = Math.max(0, Math.round(wSplit / plan.distinctTypesCount));
        }
        const totalScore = Math.round((fitScore + priceScore + bedScore + splitScore) * 10) / 10;
        return {
            plan,
            score: totalScore,
            fitScore,
            priceScore,
            bedScore,
            splitScore,
        };
    });
}
function buildReasons(plan, criteria, stats) {
    const reasons = [];
    const surplus = plan.totalCapacity - criteria.adults;
    if (surplus === 0) {
        reasons.push(`Vừa vặn tối ưu cho đoàn ${criteria.adults} khách`);
    }
    else if (surplus === 1) {
        reasons.push(`Dư 1 chỗ rộng rãi cho ${criteria.adults} khách`);
    }
    else if (surplus <= 3) {
        reasons.push(`Sức chứa tối đa ${plan.totalCapacity} khách thoải mái`);
    }
    if (stats.avgPrice > 0 && plan.totalPrice < stats.avgPrice) {
        const pct = Math.round(((stats.avgPrice - plan.totalPrice) / stats.avgPrice) * 100);
        if (pct >= 5) {
            reasons.push(`Tiết kiệm ${pct}% so với giá trung bình các phòng`);
        }
    }
    else if (plan.totalPrice === stats.minPrice) {
        reasons.push('Lựa chọn tiết kiệm chi phí nhất');
    }
    const scarceItems = plan.items.filter((it) => it.availableCount <= 2);
    if (scarceItems.length > 0) {
        const minCount = Math.min(...scarceItems.map((it) => it.availableCount));
        reasons.push(`Chỉ còn ${minCount} phòng loại này`);
    }
    if (plan.averageArea && plan.averageArea >= 35) {
        reasons.push(`Không gian rộng rãi ${plan.averageArea}m²`);
    }
    if (plan.distinctTypesCount === 1 && plan.totalRooms > 1) {
        reasons.push(`${plan.totalRooms} phòng cùng một hạng giúp ở gần nhau`);
    }
    if (reasons.length === 0) {
        reasons.push('Phù hợp tiêu chí tìm kiếm của bạn');
    }
    return reasons.slice(0, 3);
}
function recommend(criteria, availableRoomTypes, config = exports.DEFAULT_SCORING_CONFIG) {
    const plans = buildPlans(criteria, availableRoomTypes, config);
    if (plans.length === 0) {
        return [];
    }
    const scored = scorePlans(plans, criteria, config);
    scored.sort((a, b) => b.score - a.score);
    const prices = plans.map((p) => p.totalPrice);
    const minPrice = Math.min(...prices);
    const avgPrice = Math.round(prices.reduce((s, p) => s + p, 0) / prices.length);
    const stats = { minPrice, avgPrice };
    const results = [];
    const usedPlanKeys = new Set();
    function getPlanKey(p) {
        return p.items
            .map((it) => `${it.roomTypeId}x${it.quantity}`)
            .sort()
            .join('|');
    }
    const best = scored[0];
    const bestKey = getPlanKey(best.plan);
    usedPlanKeys.add(bestKey);
    results.push({
        id: `rec_best_${Date.now()}_0`,
        label: 'best_match',
        items: best.plan.items,
        totalRooms: best.plan.totalRooms,
        totalCapacity: best.plan.totalCapacity,
        totalPrice: best.plan.totalPrice,
        score: best.score,
        reasons: buildReasons(best.plan, criteria, stats),
    });
    const cheapestCandidate = [...scored].sort((a, b) => a.plan.totalPrice - b.plan.totalPrice);
    for (const c of cheapestCandidate) {
        const key = getPlanKey(c.plan);
        if (!usedPlanKeys.has(key)) {
            usedPlanKeys.add(key);
            results.push({
                id: `rec_cheap_${Date.now()}_1`,
                label: 'cheapest',
                items: c.plan.items,
                totalRooms: c.plan.totalRooms,
                totalCapacity: c.plan.totalCapacity,
                totalPrice: c.plan.totalPrice,
                score: c.score,
                reasons: buildReasons(c.plan, criteria, stats),
            });
            break;
        }
    }
    const comfortableCandidate = [...scored].sort((a, b) => {
        const surplusA = a.plan.totalCapacity - criteria.adults;
        const surplusB = b.plan.totalCapacity - criteria.adults;
        if (surplusB !== surplusA)
            return surplusB - surplusA;
        return b.plan.averageArea - a.plan.averageArea;
    });
    for (const c of comfortableCandidate) {
        const key = getPlanKey(c.plan);
        if (!usedPlanKeys.has(key)) {
            usedPlanKeys.add(key);
            results.push({
                id: `rec_comf_${Date.now()}_2`,
                label: 'most_comfortable',
                items: c.plan.items,
                totalRooms: c.plan.totalRooms,
                totalCapacity: c.plan.totalCapacity,
                totalPrice: c.plan.totalPrice,
                score: c.score,
                reasons: buildReasons(c.plan, criteria, stats),
            });
            break;
        }
    }
    for (const s of scored) {
        if (results.length >= config.topN)
            break;
        const key = getPlanKey(s.plan);
        if (!usedPlanKeys.has(key)) {
            usedPlanKeys.add(key);
            results.push({
                id: `rec_alt_${Date.now()}_${results.length}`,
                label: 'best_match',
                items: s.plan.items,
                totalRooms: s.plan.totalRooms,
                totalCapacity: s.plan.totalCapacity,
                totalPrice: s.plan.totalPrice,
                score: s.score,
                reasons: buildReasons(s.plan, criteria, stats),
            });
        }
    }
    return results.slice(0, config.topN);
}
function generateFallbackCandidates(criteria, otherApartments = []) {
    const candidates = [];
    for (const apt of otherApartments) {
        if (!criteria.apartmentId || apt.id !== criteria.apartmentId) {
            candidates.push({
                criteria: { ...criteria, apartmentId: apt.id },
                field: 'apartment',
                note: `Đổi sang cơ sở ${apt.name}`,
            });
        }
    }
    const sDate = new Date(criteria.checkIn);
    const eDate = new Date(criteria.checkOut);
    const diffTime = Math.max(86400000, eDate.getTime() - sDate.getTime());
    const shifts = [+1, -1, +2, -2];
    for (const dayShift of shifts) {
        const newIn = new Date(sDate.getTime() + dayShift * 86400000);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        if (newIn.getTime() >= today.getTime()) {
            const newOut = new Date(newIn.getTime() + diffTime);
            const inStr = newIn.toISOString().split('T')[0];
            const outStr = newOut.toISOString().split('T')[0];
            const sign = dayShift > 0 ? `+${dayShift}` : `${dayShift}`;
            candidates.push({
                criteria: { ...criteria, checkIn: inStr, checkOut: outStr },
                field: 'date',
                note: `Đổi ngày (${sign} ngày: ${inStr} → ${outStr})`,
            });
        }
    }
    const allStayTypes = ['overnight', 'fullday', 'daytime'];
    for (const st of allStayTypes) {
        if (st !== criteria.stayType) {
            const label = exports.STAY_TYPE_FACTORS[st]?.name || st;
            candidates.push({
                criteria: { ...criteria, stayType: st },
                field: 'stayType',
                note: `Đổi sang gói ${label}`,
            });
        }
    }
    if (criteria.rooms < criteria.adults) {
        const extraRooms = Math.min(criteria.rooms + 1, criteria.adults);
        candidates.push({
            criteria: { ...criteria, rooms: extraRooms },
            field: 'rooms',
            note: `Tách thành ${extraRooms} phòng`,
        });
    }
    return candidates;
}
async function recommendWithFallback(criteria, roomTypesProvider, otherApartments = [], config = exports.DEFAULT_SCORING_CONFIG) {
    const currentRooms = await roomTypesProvider(criteria);
    const initialRecs = recommend(criteria, currentRooms, config);
    if (initialRecs.length > 0) {
        return initialRecs;
    }
    const candidates = generateFallbackCandidates(criteria, otherApartments);
    for (const cand of candidates) {
        const candRooms = await roomTypesProvider(cand.criteria);
        const candRecs = recommend(cand.criteria, candRooms, config);
        if (candRecs.length > 0) {
            return candRecs.map((rec) => ({
                ...rec,
                label: 'alternative',
                relaxed: {
                    field: cand.field,
                    note: cand.note,
                },
            }));
        }
    }
    return [];
}
//# sourceMappingURL=recommendation.js.map