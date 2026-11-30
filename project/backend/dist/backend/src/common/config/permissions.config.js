"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ROLE_PERMISSIONS = exports.Permission = void 0;
exports.hasPermission = hasPermission;
exports.maskDocNumber = maskDocNumber;
var Permission;
(function (Permission) {
    Permission["BRANCHES_VIEW"] = "branches:view";
    Permission["BRANCHES_MANAGE"] = "branches:manage";
    Permission["ROOM_TYPES_VIEW"] = "room_types:view";
    Permission["ROOM_TYPES_MANAGE"] = "room_types:manage";
    Permission["ROOMS_VIEW"] = "rooms:view";
    Permission["ROOMS_MANAGE"] = "rooms:manage";
    Permission["ROOMS_STATUS_UPDATE"] = "rooms:status_update";
    Permission["CUSTOMERS_VIEW"] = "customers:view";
    Permission["CUSTOMERS_MANAGE"] = "customers:manage";
    Permission["BOOKINGS_VIEW"] = "bookings:view";
    Permission["BOOKINGS_CANCEL_UNPAID"] = "bookings:cancel_unpaid";
    Permission["BOOKINGS_EXTEND_HOLD"] = "bookings:extend_hold";
    Permission["BOOKINGS_CANCEL_PAID_REFUND"] = "bookings:cancel_paid_refund";
    Permission["LOCKS_VIEW"] = "locks:view";
    Permission["LOCKS_MANAGE"] = "locks:manage";
    Permission["VOUCHERS_VIEW"] = "vouchers:view";
    Permission["VOUCHERS_MANAGE"] = "vouchers:manage";
    Permission["CATALOG_VIEW"] = "catalog:view";
    Permission["CATALOG_MANAGE"] = "catalog:manage";
    Permission["STAFF_MANAGE"] = "staff:manage";
    Permission["AUDIT_VIEW"] = "audit:view";
    Permission["VERIFICATION_REVIEW"] = "verification:review";
    Permission["DOCS_VIEW_UNMASKED"] = "docs:view_unmasked";
    Permission["ALERTS_VIEW"] = "alerts:view";
    Permission["RETENTION_VIEW_JOBS"] = "retention:view_jobs";
    Permission["RETENTION_CONFIGURE"] = "retention:configure";
})(Permission || (exports.Permission = Permission = {}));
exports.ROLE_PERMISSIONS = {
    manager: [
        Permission.BRANCHES_VIEW,
        Permission.ROOM_TYPES_VIEW,
        Permission.ROOMS_VIEW,
        Permission.ROOMS_STATUS_UPDATE,
        Permission.CUSTOMERS_VIEW,
        Permission.CUSTOMERS_MANAGE,
        Permission.BOOKINGS_VIEW,
        Permission.BOOKINGS_CANCEL_UNPAID,
        Permission.BOOKINGS_EXTEND_HOLD,
        Permission.LOCKS_VIEW,
        Permission.LOCKS_MANAGE,
        Permission.VOUCHERS_VIEW,
        Permission.CATALOG_VIEW,
        Permission.VERIFICATION_REVIEW,
        Permission.ALERTS_VIEW,
        Permission.RETENTION_VIEW_JOBS,
    ],
    admin: [
        Permission.BRANCHES_VIEW,
        Permission.BRANCHES_MANAGE,
        Permission.ROOM_TYPES_VIEW,
        Permission.ROOM_TYPES_MANAGE,
        Permission.ROOMS_VIEW,
        Permission.ROOMS_MANAGE,
        Permission.ROOMS_STATUS_UPDATE,
        Permission.CUSTOMERS_VIEW,
        Permission.CUSTOMERS_MANAGE,
        Permission.BOOKINGS_VIEW,
        Permission.BOOKINGS_CANCEL_UNPAID,
        Permission.BOOKINGS_EXTEND_HOLD,
        Permission.BOOKINGS_CANCEL_PAID_REFUND,
        Permission.LOCKS_VIEW,
        Permission.LOCKS_MANAGE,
        Permission.VOUCHERS_VIEW,
        Permission.VOUCHERS_MANAGE,
        Permission.CATALOG_VIEW,
        Permission.CATALOG_MANAGE,
        Permission.STAFF_MANAGE,
        Permission.AUDIT_VIEW,
        Permission.VERIFICATION_REVIEW,
        Permission.DOCS_VIEW_UNMASKED,
        Permission.ALERTS_VIEW,
        Permission.RETENTION_VIEW_JOBS,
        Permission.RETENTION_CONFIGURE,
    ],
};
function hasPermission(role, permission, context) {
    if (role === 'manager' && permission === Permission.DOCS_VIEW_UNMASKED) {
        return !!context?.isVerificationQueue;
    }
    return exports.ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}
function maskDocNumber(docNumber) {
    if (!docNumber)
        return '';
    const clean = docNumber.trim();
    if (clean.length <= 7)
        return clean;
    const prefix = clean.substring(0, 4);
    const suffix = clean.substring(clean.length - 3);
    return `${prefix}****${suffix}`;
}
//# sourceMappingURL=permissions.config.js.map