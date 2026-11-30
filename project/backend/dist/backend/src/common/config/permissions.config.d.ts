export declare enum Permission {
    BRANCHES_VIEW = "branches:view",
    BRANCHES_MANAGE = "branches:manage",
    ROOM_TYPES_VIEW = "room_types:view",
    ROOM_TYPES_MANAGE = "room_types:manage",
    ROOMS_VIEW = "rooms:view",
    ROOMS_MANAGE = "rooms:manage",
    ROOMS_STATUS_UPDATE = "rooms:status_update",
    CUSTOMERS_VIEW = "customers:view",
    CUSTOMERS_MANAGE = "customers:manage",
    BOOKINGS_VIEW = "bookings:view",
    BOOKINGS_CANCEL_UNPAID = "bookings:cancel_unpaid",
    BOOKINGS_EXTEND_HOLD = "bookings:extend_hold",
    BOOKINGS_CANCEL_PAID_REFUND = "bookings:cancel_paid_refund",
    LOCKS_VIEW = "locks:view",
    LOCKS_MANAGE = "locks:manage",
    VOUCHERS_VIEW = "vouchers:view",
    VOUCHERS_MANAGE = "vouchers:manage",
    CATALOG_VIEW = "catalog:view",
    CATALOG_MANAGE = "catalog:manage",
    STAFF_MANAGE = "staff:manage",
    AUDIT_VIEW = "audit:view",
    VERIFICATION_REVIEW = "verification:review",
    DOCS_VIEW_UNMASKED = "docs:view_unmasked",
    ALERTS_VIEW = "alerts:view",
    RETENTION_VIEW_JOBS = "retention:view_jobs",
    RETENTION_CONFIGURE = "retention:configure"
}
export type StaffRole = 'admin' | 'manager';
export interface StaffContext {
    role: StaffRole;
    apartmentId?: number | null;
    actor: string;
    email?: string;
    staffId?: number;
}
export declare const ROLE_PERMISSIONS: Record<StaffRole, Permission[]>;
export declare function hasPermission(role: StaffRole, permission: Permission, context?: {
    isVerificationQueue?: boolean;
}): boolean;
export declare function maskDocNumber(docNumber?: string | null): string;
