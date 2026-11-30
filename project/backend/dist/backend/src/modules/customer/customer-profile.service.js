"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.toCustomerProfile = toCustomerProfile;
const bangkok_date_1 = require("../../common/utils/bangkok-date");
function dateOnly(value) {
    if (!value)
        return null;
    if (typeof value === 'string')
        return value.slice(0, 10);
    return (0, bangkok_date_1.bangkokDateString)(value) || null;
}
function toCustomerProfile(customer) {
    return {
        id: customer.id,
        full_name: customer.full_name,
        email: customer.email,
        phone: customer.phone || null,
        date_of_birth: dateOnly(customer.date_of_birth),
        id_type: customer.id_type || null,
        id_number: customer.id_number || null,
        has_account: !!customer.account_created_at,
        account_created_at: customer.account_created_at || null,
        email_verified_at: customer.email_verified_at || null,
        wallet_balance: Number(customer.wallet_balance || 0),
        wallet_available: Math.max(0, Number(customer.wallet_balance || 0) - Number(customer.wallet_reserved || 0)),
    };
}
//# sourceMappingURL=customer-profile.service.js.map