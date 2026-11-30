"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isStayBookableNow = isStayBookableNow;
const bangkok_date_1 = require("../../common/utils/bangkok-date");
function isStayBookableNow(start, end, now = new Date()) {
    if (![start, end, now].every(d => Number.isFinite(d.getTime())) || end <= start || end <= now)
        return false;
    const localDate = (date) => (0, bangkok_date_1.bangkokDateString)(date);
    return localDate(start) >= localDate(now);
}
//# sourceMappingURL=customer-stay-window.js.map