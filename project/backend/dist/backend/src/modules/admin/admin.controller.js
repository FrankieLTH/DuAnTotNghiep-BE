"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminController = void 0;
const customer_management_service_1 = require("../customer/customer-management.service");
const customer_dto_1 = require("../customer/customer.dto");
const common_1 = require("@nestjs/common");
const permissions_guard_1 = require("../../common/guards/permissions.guard");
const jwt_auth_guard_1 = require("../auth/jwt-auth.guard");
const permissions_decorator_1 = require("../../common/decorators/permissions.decorator");
const permissions_config_1 = require("../../common/config/permissions.config");
const current_staff_decorator_1 = require("../../common/decorators/current-staff.decorator");
const admin_booking_service_1 = require("./admin-booking.service");
const realtime_sync_service_1 = require("./realtime-sync.service");
const auto_room_assignment_service_1 = require("./auto-room-assignment.service");
const retention_jobs_service_1 = require("./retention-jobs.service");
const admin_customer_service_1 = require("./admin-customer.service");
const admin_lock_pin_service_1 = require("./admin-lock-pin.service");
const admin_catalog_staff_service_1 = require("./admin-catalog-staff.service");
const audit_log_service_1 = require("./audit-log.service");
const admin_branch_service_1 = require("./admin-branch.service");
const admin_room_service_1 = require("./admin-room.service");
let AdminController = class AdminController {
    constructor(customerManagement, bookingService, autoAssignService, retentionService, customerService, lockPinService, catalogStaffService, auditLogService, branchService, roomService, realtimeSyncService) {
        this.customerManagement = customerManagement;
        this.bookingService = bookingService;
        this.autoAssignService = autoAssignService;
        this.retentionService = retentionService;
        this.customerService = customerService;
        this.lockPinService = lockPinService;
        this.catalogStaffService = catalogStaffService;
        this.auditLogService = auditLogService;
        this.branchService = branchService;
        this.roomService = roomService;
        this.realtimeSyncService = realtimeSyncService;
    }
    customerRequests(staff) { return this.customerManagement.staffRequests(staff); }
    reviewCustomerRequest(staff, id, body) {
        return this.customerManagement.reviewRequest(staff, id, body);
    }
    async getBranches(staff) {
        return this.branchService.getBranches(staff);
    }
    async getBranchById(id, staff) {
        return this.branchService.getBranchById(id, staff);
    }
    async createBranch(dto, staff) {
        return this.branchService.createBranch(dto, staff.actor);
    }
    async updateBranch(id, dto, staff) {
        return this.branchService.updateBranch(id, dto, staff.actor);
    }
    async hideBranch(id, staff) {
        return this.branchService.hideBranch(id, staff.actor);
    }
    async activateBranch(id, staff) {
        return this.branchService.activateBranch(id, staff.actor);
    }
    async getRoomTypes(apartmentId, staff) {
        return this.roomService.getRoomTypes(apartmentId ? Number(apartmentId) : undefined, staff);
    }
    async getRoomTypeById(id, staff) {
        return this.roomService.getRoomTypeById(id, staff);
    }
    async createRoomType(dto, staff) {
        return this.roomService.createRoomType(dto, staff.actor);
    }
    async updateRoomType(id, dto, staff) {
        return this.roomService.updateRoomType(id, dto, staff.actor);
    }
    async hideRoomType(id, staff) {
        return this.roomService.hideRoomType(id, staff.actor);
    }
    async deleteRoomType(id, staff) {
        return this.roomService.deleteRoomType(id, staff.actor);
    }
    async getAvailableLocks() {
        return this.roomService.getAvailableLocks();
    }
    async getRooms(apartmentId, roomTypeId, status, isHidden, staff) {
        return this.roomService.getRooms({
            apartment_id: apartmentId ? Number(apartmentId) : undefined,
            room_type_id: roomTypeId ? Number(roomTypeId) : undefined,
            status,
            is_hidden: isHidden !== undefined ? isHidden === 'true' : undefined,
        }, staff || { role: 'manager', apartmentId: 1, actor: 'staff' });
    }
    async getRoomById(id, staff) {
        return this.roomService.getRoomById(id, staff);
    }
    async createRoom(dto, staff) {
        return this.roomService.createRoom(dto, staff.actor);
    }
    async batchCreateRooms(dto, dryRun, staff) {
        if (dto.groups || dryRun === '1' || dryRun === 'true') {
            return this.roomService.newBatchCreateRooms({ ...dto, dry_run: dryRun === '1' || dryRun === 'true' || Boolean(dto.dry_run) }, staff.actor);
        }
        return this.roomService.batchCreateRooms(dto, staff.actor);
    }
    async newBatchCreateRooms(dto, dryRun, staff) {
        return this.roomService.newBatchCreateRooms({ ...dto, dry_run: dryRun === '1' || dryRun === 'true' || Boolean(dto.dry_run) }, staff.actor);
    }
    async updateRoom(id, dto, staff) {
        return this.roomService.updateRoom(id, dto, staff.actor);
    }
    async deleteRoom(id, staff) {
        return this.roomService.softDeleteRoom(id, staff.actor);
    }
    async updateHousekeeping(id, housekeeping, staff) {
        return this.roomService.updateHousekeeping(id, housekeeping, staff);
    }
    async updateRoomStatus(id, status, _reason, staff) {
        return this.roomService.updateRoomStatus(id, status, staff.actor, staff);
    }
    async hideRoom(id, staff) {
        return this.roomService.hideRoom(id, staff.actor);
    }
    async unhideRoom(id, staff) {
        return this.roomService.unhideRoom(id, staff.actor);
    }
    async assignLock(id, lockId, staff) {
        return this.roomService.assignLock(id, lockId !== undefined ? (lockId === null ? null : Number(lockId)) : null, staff.actor);
    }
    async getRoomGroups(onlyActive) {
        return this.roomService.getRoomGroups(onlyActive === '1' || onlyActive === 'true');
    }
    async createRoomGroup(dto, staff) {
        return this.roomService.createRoomGroup(dto, staff.actor);
    }
    async updateRoomGroup(id, name, staff) {
        return this.roomService.updateRoomGroup(id, name, staff.actor);
    }
    async toggleRoomGroup(id, staff) {
        return this.roomService.toggleRoomGroup(id, staff.actor);
    }
    async getRoomFeatures(onlyActive) {
        return this.roomService.getRoomFeatures(onlyActive === '1' || onlyActive === 'true');
    }
    async createRoomFeature(dto, staff) {
        return this.roomService.createRoomFeature(dto, staff.actor);
    }
    async updateRoomFeature(id, dto, staff) {
        return this.roomService.updateRoomFeature(id, dto, staff.actor);
    }
    async toggleRoomFeature(id, staff) {
        return this.roomService.toggleRoomFeature(id, staff.actor);
    }
    async getRoomBlocks(id, staff) {
        await this.roomService.getRoomById(id, staff);
        return this.roomService.getRoomBlocks(id);
    }
    async createRoomBlock(id, dto, staff) {
        return this.roomService.createRoomBlock(id, dto, staff.actor);
    }
    async deleteRoomBlock(id, blockId, staff) {
        return this.roomService.deleteRoomBlock(id, blockId, staff.actor);
    }
    async bulkAssignFeatures(dto, staff) {
        return this.roomService.bulkAssignFeatures(dto, staff.actor);
    }
    async bulkAssignGroup(dto, staff) {
        return this.roomService.bulkAssignGroup(dto, staff.actor);
    }
    async getDateCounts(apartmentId) {
        return this.bookingService.getDateCounts(apartmentId ? Number(apartmentId) : undefined);
    }
    async getBookings(tab, subStatus, apartmentId, bookingType, checkInFrom, checkInTo, roomTypeId, source, isWaitingInfo, search, page, limit, sortBy, sortOrder, dateView, dateSub, from, to, staff) {
        const staffInfo = {
            id: staff?.staffId || 1,
            role: (staff?.role || 'admin'),
            apartment_id: staff?.apartmentId ?? null,
            full_name: staff?.actor || 'Admin',
        };
        return this.bookingService.getBookings({
            tab: tab || 'pending_payment',
            sub_status: subStatus,
            apartment_id: apartmentId ? Number(apartmentId) : undefined,
            booking_type: bookingType,
            check_in_from: checkInFrom,
            check_in_to: checkInTo,
            room_type_id: roomTypeId ? Number(roomTypeId) : undefined,
            source,
            is_waiting_info: isWaitingInfo === 'true',
            search,
            page: page ? Number(page) : 1,
            limit: limit ? Number(limit) : 15,
            sort_by: sortBy,
            sort_order: sortOrder,
            dateView,
            dateSub,
            from,
            to,
        }, staffInfo);
    }
    async getBookingRealtimeAlerts(staff) {
        const staffInfo = {
            id: staff?.staffId || 1,
            role: (staff?.role || 'admin'),
            apartment_id: staff?.apartmentId ?? null,
            full_name: staff?.actor || 'Staff',
        };
        return this.bookingService.getRealtimeAlerts(staffInfo);
    }
    async calculateQuote(body) {
        return this.bookingService.calculateQuote({
            apartment_id: Number(body.apartment_id),
            room_type_id: Number(body.room_type_id),
            check_in: body.check_in,
            check_out: body.check_out,
            adults: Number(body.adults || 1),
            children: Number(body.children || 0),
            booking_type: body.booking_type,
        });
    }
    async manualHoldBooking(body, staff) {
        const staffInfo = {
            id: staff?.staffId || 1,
            role: (staff?.role || 'admin'),
            apartment_id: staff?.apartmentId ?? null,
            full_name: staff?.actor || 'Staff',
        };
        return this.bookingService.holdManualBooking(body, staffInfo);
    }
    async getBookingDetail(id, staff) {
        const staffInfo = {
            id: staff?.staffId || 1,
            role: (staff?.role || 'admin'),
            apartment_id: staff?.apartmentId ?? null,
            full_name: staff?.actor || 'Staff',
        };
        return this.bookingService.getBookingDetail(id, staffInfo);
    }
    async getGuestDocSignedUrl(id, guestId, side = 'front', staff) {
        const staffInfo = {
            id: staff?.staffId || 1,
            role: (staff?.role || 'admin'),
            apartment_id: staff?.apartmentId ?? null,
            full_name: staff?.actor || 'Admin',
        };
        return this.bookingService.getSignedDocumentUrl(id, guestId, side, staffInfo);
    }
    async recordCounterPayment(id, body, staff) {
        const staffInfo = {
            id: staff?.staffId || 1,
            role: (staff?.role || 'admin'),
            apartment_id: staff?.apartmentId ?? null,
            full_name: staff?.actor || 'Staff',
        };
        return this.bookingService.recordCounterPayment(id, {
            amount: Number(body.amount),
            payment_method: body.payment_method || 'counter_cash',
            note: body.note,
        }, staffInfo);
    }
    async fillGuestInfo(id, guests, staff) {
        const staffInfo = {
            id: staff?.staffId || 1,
            role: (staff?.role || 'admin'),
            apartment_id: staff?.apartmentId ?? null,
            full_name: staff?.actor || 'Staff',
        };
        return this.bookingService.fillGuestInfo(id, guests || [], staffInfo);
    }
    async editBooking(id, body, staff) {
        const staffInfo = {
            id: staff?.staffId || 1,
            role: (staff?.role || 'admin'),
            apartment_id: staff?.apartmentId ?? null,
            full_name: staff?.actor || 'Staff',
        };
        return this.bookingService.editBooking(id, body, staffInfo);
    }
    async editBookingDetails(id, body, staff) {
        const staffInfo = {
            id: staff?.staffId || 1,
            role: (staff?.role || 'admin'),
            apartment_id: staff?.apartmentId ?? null,
            full_name: staff?.actor || 'Staff',
        };
        return this.bookingService.editBookingDetails(id, body, staffInfo);
    }
    async changeBookingRoom(id, body, staff) {
        const staffInfo = {
            id: staff?.staffId || 1,
            role: (staff?.role || 'admin'),
            apartment_id: staff?.apartmentId ?? null,
            full_name: staff?.actor || 'Staff',
        };
        return this.bookingService.changeBookingRoom(id, body, staffInfo);
    }
    async cancelBooking(id, reason, staff) {
        const staffInfo = {
            id: staff?.staffId || 1,
            role: (staff?.role || 'admin'),
            apartment_id: staff?.apartmentId ?? null,
            full_name: staff?.actor || 'Staff',
        };
        return this.bookingService.cancelBooking(id, reason, staffInfo);
    }
    async cancelUnpaidBooking(id, reason, staff) {
        const staffInfo = {
            id: staff?.staffId || 1,
            role: (staff?.role || 'admin'),
            apartment_id: staff?.apartmentId ?? null,
            full_name: staff?.actor || 'Staff',
        };
        return this.bookingService.cancelBooking(id, reason || 'Hủy đơn giữ chỗ chưa thanh toán', staffInfo);
    }
    async extendHoldTime(id, staff) {
        const staffInfo = {
            id: staff?.staffId || 1,
            role: (staff?.role || 'admin'),
            apartment_id: staff?.apartmentId ?? null,
            full_name: staff?.actor || 'Staff',
        };
        return this.bookingService.extendHold(id, staffInfo);
    }
    async checkIn(id, staff) {
        const staffInfo = {
            id: staff?.staffId || 1,
            role: (staff?.role || 'admin'),
            apartment_id: staff?.apartmentId ?? null,
            full_name: staff?.actor || 'Staff',
        };
        return this.bookingService.checkIn(id, staffInfo);
    }
    async checkOut(id, staff) {
        const staffInfo = {
            id: staff?.staffId || 1,
            role: (staff?.role || 'admin'),
            apartment_id: staff?.apartmentId ?? null,
            full_name: staff?.actor || 'Staff',
        };
        return this.bookingService.checkOut(id, staffInfo);
    }
    async expireOverdueHolds() {
        return this.bookingService.expireOverdueHolds();
    }
    streamEvents(apartmentId, customerId, staff) {
        const isStaff = !!staff;
        const staffApartmentId = staff?.role === 'manager' ? staff.apartmentId || undefined : (apartmentId ? Number(apartmentId) : undefined);
        return this.realtimeSyncService.getEventStream({
            apartment_id: staffApartmentId,
            customer_id: customerId ? Number(customerId) : undefined,
            isStaff,
        });
    }
    pollEvents(since, apartmentId, customerId, staff) {
        const scopedApartmentId = staff?.role === 'manager'
            ? staff.apartmentId
            : apartmentId ? Number(apartmentId) : undefined;
        return this.realtimeSyncService.pollEvents(since, scopedApartmentId, customerId ? Number(customerId) : undefined, true);
    }
    async triggerAutoAssign(bookingId, req) {
        const actor = req.staffActor || 'system_payment';
        return this.autoAssignService.assignRoomsOnPaymentSuccess(bookingId, actor);
    }
    async setRoomMaintenance(roomId, req) {
        const actor = req.staffActor || 'manager_user';
        return this.autoAssignService.handleRoomMaintenance(roomId, actor);
    }
    async getEmergencyAlerts() {
        return this.autoAssignService.getEmergencyAlerts();
    }
    async dismissEmergencyAlert(alertId) {
        return this.autoAssignService.dismissAlert(alertId);
    }
    async getVerificationQueue() {
        return this.bookingService.getVerificationQueue();
    }
    async reviewGuestDocument(body, req) {
        const reviewedBy = req.staffActor || 'staff_reviewer';
        return this.bookingService.reviewGuestDocument(body.booking_id, body.guest_id, body.decision, reviewedBy, body.notes, body.corrected_data);
    }
    async getUnmaskedGuestDoc(guestId, req) {
        const actor = req.staffActor || 'staff';
        return this.bookingService.getUnmaskedGuestDoc(guestId, actor);
    }
    async getSignedDocUrl(guestId, type = 'front', rawUrl, req) {
        const actor = req.staffActor || 'staff';
        const signedUrl = this.retentionService.generateSignedDocUrl(guestId, type, actor, rawUrl);
        return { signed_url: signedUrl };
    }
    async getRetentionDashboard() {
        return this.retentionService.getRetentionDashboardStats();
    }
    async runPhotoCleanupJob(req) {
        const actor = req.staffActor || 'manual_trigger';
        return this.retentionService.runPhotoCleanupJob(actor);
    }
    async runAnonymizationJob(req) {
        const actor = req.staffActor || 'manual_trigger';
        return this.retentionService.runAnonymizationJob(actor);
    }
    async getRetentionConfig() {
        return this.retentionService.getConfig();
    }
    async updateRetentionConfig(body, req) {
        const actor = req.staffActor || 'admin_user';
        return this.retentionService.updateConfig(body, actor);
    }
    async getCustomers(search, status, page, limit) {
        return this.customerService.getCustomers({
            search,
            status,
            page: page ? Number(page) : 1,
            limit: limit ? Number(limit) : 20,
        });
    }
    async getCustomerById(id) {
        return this.customerService.getCustomerById(id);
    }
    async createCustomer(dto, staff) {
        return this.customerService.createCustomer(dto, staff.actor);
    }
    async updateCustomer(id, dto, staff) {
        return this.customerService.updateCustomer(id, dto, staff.actor);
    }
    async toggleHideCustomer(id, isHidden, staff) {
        return this.customerService.toggleHideCustomer(id, Boolean(isHidden), staff.actor);
    }
    async getCustomerHistory(id, staff) {
        return this.customerService.getCustomerBookingHistory(id, staff);
    }
    async toggleBlockCustomer(id, block, reason, req) {
        const actor = req.staffActor || 'staff';
        return this.customerService.toggleBlockCustomer(id, block, reason, actor);
    }
    async mergeDuplicateAccounts(masterId, duplicateId, req) {
        const actor = req.staffActor || 'staff';
        return this.customerService.mergeDuplicateAccounts(Number(masterId), Number(duplicateId), actor);
    }
    async resendActivationInvite(id, req) {
        const actor = req.staffActor || 'staff';
        return this.customerService.resendActivationInvite(id, actor);
    }
    async getLockPins(status, search) {
        return this.lockPinService.getLockPins({ status, search });
    }
    async issueOrRegeneratePin(bookingId, lockId, req) {
        const actor = req.staffActor || 'staff';
        return this.lockPinService.issueOrRegeneratePin(Number(bookingId), Number(lockId), actor);
    }
    async revokePin(bookingId, reason, req) {
        const actor = req.staffActor || 'staff';
        return this.lockPinService.revokePin(Number(bookingId), reason || 'Thu hồi thủ công', actor);
    }
    async resendPinEmail(bookingId, req) {
        const actor = req.staffActor || 'staff';
        return this.lockPinService.resendPinEmail(Number(bookingId), actor);
    }
    async getCatalogRoomTypes() {
        return this.catalogStaffService.getRoomTypes();
    }
    async saveRoomType(body, req) {
        const actor = req.staffActor || 'admin_user';
        return this.catalogStaffService.saveRoomType(body, actor);
    }
    async getPrices() {
        return this.catalogStaffService.getPrices();
    }
    async savePrice(body, req) {
        const actor = req.staffActor || 'admin_user';
        return this.catalogStaffService.savePrice(body, actor);
    }
    async getExtraFees() {
        return this.catalogStaffService.getExtraFees();
    }
    async saveExtraFee(body, req) {
        const actor = req.staffActor || 'admin_user';
        return this.catalogStaffService.saveExtraFee(body, actor);
    }
    async getVouchers() {
        return this.catalogStaffService.getVouchers();
    }
    async saveVoucher(body, req) {
        const actor = req.staffActor || 'admin_user';
        return this.catalogStaffService.saveVoucher(body, actor);
    }
    async getServices() {
        return this.catalogStaffService.getServices();
    }
    async saveService(body, req) {
        const actor = req.staffActor || 'admin_user';
        return this.catalogStaffService.saveService(body, actor);
    }
    async getStaffList() {
        return this.catalogStaffService.getStaffList();
    }
    async updateStaff(id, body, req) {
        const role = req.staffRole || 'admin';
        const actor = req.staffActor || 'admin_user';
        return this.catalogStaffService.updateStaffRoleOrBlock(id, body, role, actor);
    }
    async getAuditLogs(actor, entityType, action, fromDate, toDate, limit, offset) {
        return this.auditLogService.queryLogs({
            actor,
            entity_type: entityType,
            action,
            from_date: fromDate,
            to_date: toDate,
            limit,
            offset,
        });
    }
};
exports.AdminController = AdminController;
__decorate([
    (0, common_1.Get)('customer-requests'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.BOOKINGS_VIEW),
    __param(0, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], AdminController.prototype, "customerRequests", null);
__decorate([
    (0, common_1.Put)('customer-requests/:id'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.BOOKINGS_VIEW),
    __param(0, (0, current_staff_decorator_1.CurrentStaff)()),
    __param(1, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Number, customer_dto_1.ReviewCustomerRequestDto]),
    __metadata("design:returntype", void 0)
], AdminController.prototype, "reviewCustomerRequest", null);
__decorate([
    (0, common_1.Get)('branches'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.BRANCHES_VIEW),
    __param(0, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getBranches", null);
__decorate([
    (0, common_1.Get)('branches/:id'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.BRANCHES_VIEW),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getBranchById", null);
__decorate([
    (0, common_1.Post)('branches'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.BRANCHES_MANAGE),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "createBranch", null);
__decorate([
    (0, common_1.Put)('branches/:id'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.BRANCHES_MANAGE),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "updateBranch", null);
__decorate([
    (0, common_1.Post)('branches/:id/hide'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.BRANCHES_MANAGE),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "hideBranch", null);
__decorate([
    (0, common_1.Post)('branches/:id/activate'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.BRANCHES_MANAGE),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "activateBranch", null);
__decorate([
    (0, common_1.Get)('room-types'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOM_TYPES_VIEW),
    __param(0, (0, common_1.Query)('apartment_id')),
    __param(1, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getRoomTypes", null);
__decorate([
    (0, common_1.Get)('room-types/:id'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOM_TYPES_VIEW),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getRoomTypeById", null);
__decorate([
    (0, common_1.Post)('room-types'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOM_TYPES_MANAGE),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "createRoomType", null);
__decorate([
    (0, common_1.Put)('room-types/:id'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOM_TYPES_MANAGE),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "updateRoomType", null);
__decorate([
    (0, common_1.Post)('room-types/:id/hide'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOM_TYPES_MANAGE),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "hideRoomType", null);
__decorate([
    (0, common_1.Delete)('room-types/:id'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOM_TYPES_MANAGE),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "deleteRoomType", null);
__decorate([
    (0, common_1.Get)('rooms/available-locks'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOMS_VIEW),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getAvailableLocks", null);
__decorate([
    (0, common_1.Get)('rooms'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOMS_VIEW),
    __param(0, (0, common_1.Query)('apartment_id')),
    __param(1, (0, common_1.Query)('room_type_id')),
    __param(2, (0, common_1.Query)('status')),
    __param(3, (0, common_1.Query)('is_hidden')),
    __param(4, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Number, String, String, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getRooms", null);
__decorate([
    (0, common_1.Get)('rooms/:id'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOMS_VIEW),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getRoomById", null);
__decorate([
    (0, common_1.Post)('rooms'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOMS_MANAGE),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "createRoom", null);
__decorate([
    (0, common_1.Post)('rooms/batch'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOMS_MANAGE),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Query)('dryRun')),
    __param(2, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "batchCreateRooms", null);
__decorate([
    (0, common_1.Post)('rooms/batch-v2'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOMS_MANAGE),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Query)('dryRun')),
    __param(2, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "newBatchCreateRooms", null);
__decorate([
    (0, common_1.Put)('rooms/:id'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOMS_MANAGE),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "updateRoom", null);
__decorate([
    (0, common_1.Delete)('rooms/:id'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOMS_MANAGE),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "deleteRoom", null);
__decorate([
    (0, common_1.Put)('rooms/:id/housekeeping'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOMS_STATUS_UPDATE),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Body)('housekeeping')),
    __param(2, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "updateHousekeeping", null);
__decorate([
    (0, common_1.Put)('rooms/:id/status'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOMS_STATUS_UPDATE),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Body)('status')),
    __param(2, (0, common_1.Body)('reason')),
    __param(3, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, String, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "updateRoomStatus", null);
__decorate([
    (0, common_1.Post)('rooms/:id/hide'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOMS_MANAGE),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "hideRoom", null);
__decorate([
    (0, common_1.Post)('rooms/:id/unhide'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOMS_MANAGE),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "unhideRoom", null);
__decorate([
    (0, common_1.Post)('rooms/:id/assign-lock'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOMS_MANAGE),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Body)('lock_id')),
    __param(2, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Number, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "assignLock", null);
__decorate([
    (0, common_1.Get)('room-groups'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOMS_VIEW),
    __param(0, (0, common_1.Query)('onlyActive')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getRoomGroups", null);
__decorate([
    (0, common_1.Post)('room-groups'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOMS_MANAGE),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "createRoomGroup", null);
__decorate([
    (0, common_1.Put)('room-groups/:id'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOMS_MANAGE),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Body)('name')),
    __param(2, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "updateRoomGroup", null);
__decorate([
    (0, common_1.Post)('room-groups/:id/toggle'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOMS_MANAGE),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "toggleRoomGroup", null);
__decorate([
    (0, common_1.Get)('room-features'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOMS_VIEW),
    __param(0, (0, common_1.Query)('onlyActive')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getRoomFeatures", null);
__decorate([
    (0, common_1.Post)('room-features'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOMS_MANAGE),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "createRoomFeature", null);
__decorate([
    (0, common_1.Put)('room-features/:id'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOMS_MANAGE),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "updateRoomFeature", null);
__decorate([
    (0, common_1.Post)('room-features/:id/toggle'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOMS_MANAGE),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "toggleRoomFeature", null);
__decorate([
    (0, common_1.Get)('rooms/:id/blocks'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOMS_VIEW),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getRoomBlocks", null);
__decorate([
    (0, common_1.Post)('rooms/:id/blocks'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOMS_MANAGE),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "createRoomBlock", null);
__decorate([
    (0, common_1.Delete)('rooms/:id/blocks/:blockId'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOMS_MANAGE),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Param)('blockId', common_1.ParseIntPipe)),
    __param(2, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Number, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "deleteRoomBlock", null);
__decorate([
    (0, common_1.Post)('rooms/features/bulk'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOMS_MANAGE),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "bulkAssignFeatures", null);
__decorate([
    (0, common_1.Post)('rooms/groups/bulk'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOMS_MANAGE),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "bulkAssignGroup", null);
__decorate([
    (0, common_1.Get)('bookings/date-counts'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.BOOKINGS_VIEW),
    __param(0, (0, common_1.Query)('apartment_id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getDateCounts", null);
__decorate([
    (0, common_1.Get)('bookings'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.BOOKINGS_VIEW),
    __param(0, (0, common_1.Query)('tab')),
    __param(1, (0, common_1.Query)('sub_status')),
    __param(2, (0, common_1.Query)('apartment_id')),
    __param(3, (0, common_1.Query)('booking_type')),
    __param(4, (0, common_1.Query)('check_in_from')),
    __param(5, (0, common_1.Query)('check_in_to')),
    __param(6, (0, common_1.Query)('room_type_id')),
    __param(7, (0, common_1.Query)('source')),
    __param(8, (0, common_1.Query)('is_waiting_info')),
    __param(9, (0, common_1.Query)('search')),
    __param(10, (0, common_1.Query)('page')),
    __param(11, (0, common_1.Query)('limit')),
    __param(12, (0, common_1.Query)('sort_by')),
    __param(13, (0, common_1.Query)('sort_order')),
    __param(14, (0, common_1.Query)('dateView')),
    __param(15, (0, common_1.Query)('dateSub')),
    __param(16, (0, common_1.Query)('from')),
    __param(17, (0, common_1.Query)('to')),
    __param(18, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Number, Object, String, String, Number, Object, String, String, Number, Number, String, String, String, Object, String, String, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getBookings", null);
__decorate([
    (0, common_1.Get)('bookings/realtime-alerts'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.BOOKINGS_VIEW),
    __param(0, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getBookingRealtimeAlerts", null);
__decorate([
    (0, common_1.Post)('bookings/calculate-quote'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.BOOKINGS_VIEW),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "calculateQuote", null);
__decorate([
    (0, common_1.Post)('bookings/manual-hold'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.BOOKINGS_VIEW),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "manualHoldBooking", null);
__decorate([
    (0, common_1.Get)('bookings/:id'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.BOOKINGS_VIEW),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getBookingDetail", null);
__decorate([
    (0, common_1.Get)('bookings/:id/guests/:guestId/doc-image'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.DOCS_VIEW_UNMASKED),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Param)('guestId', common_1.ParseIntPipe)),
    __param(2, (0, common_1.Query)('side')),
    __param(3, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Number, String, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getGuestDocSignedUrl", null);
__decorate([
    (0, common_1.Post)('bookings/:id/record-payment'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.BOOKINGS_VIEW),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "recordCounterPayment", null);
__decorate([
    (0, common_1.Post)('bookings/:id/fill-guests'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.BOOKINGS_VIEW),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Body)('guests')),
    __param(2, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Array, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "fillGuestInfo", null);
__decorate([
    (0, common_1.Put)('bookings/:id'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.BOOKINGS_VIEW),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "editBooking", null);
__decorate([
    (0, common_1.Put)('bookings/:id/edit-details'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.BOOKINGS_VIEW),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "editBookingDetails", null);
__decorate([
    (0, common_1.Put)('bookings/:id/change-room'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.BOOKINGS_VIEW),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "changeBookingRoom", null);
__decorate([
    (0, common_1.Post)('bookings/:id/cancel'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.BOOKINGS_CANCEL_UNPAID),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Body)('reason')),
    __param(2, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "cancelBooking", null);
__decorate([
    (0, common_1.Post)('bookings/:id/cancel-unpaid'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.BOOKINGS_CANCEL_UNPAID),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Body)('reason')),
    __param(2, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "cancelUnpaidBooking", null);
__decorate([
    (0, common_1.Post)('bookings/:id/extend-hold'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.BOOKINGS_EXTEND_HOLD),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "extendHoldTime", null);
__decorate([
    (0, common_1.Post)('bookings/:id/check-in'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.BOOKINGS_VIEW),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "checkIn", null);
__decorate([
    (0, common_1.Post)('bookings/:id/check-out'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.BOOKINGS_VIEW),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "checkOut", null);
__decorate([
    (0, common_1.Post)('bookings/expire-overdue-holds'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.BOOKINGS_VIEW),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "expireOverdueHolds", null);
__decorate([
    (0, common_1.Sse)('events/stream'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.BOOKINGS_VIEW),
    __param(0, (0, common_1.Query)('apartment_id')),
    __param(1, (0, common_1.Query)('customer_id')),
    __param(2, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Number, Object]),
    __metadata("design:returntype", void 0)
], AdminController.prototype, "streamEvents", null);
__decorate([
    (0, common_1.Get)('events/poll'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.BOOKINGS_VIEW),
    __param(0, (0, common_1.Query)('since')),
    __param(1, (0, common_1.Query)('apartment_id')),
    __param(2, (0, common_1.Query)('customer_id')),
    __param(3, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Number, Number, Object]),
    __metadata("design:returntype", void 0)
], AdminController.prototype, "pollEvents", null);
__decorate([
    (0, common_1.Post)('rooms/auto-assign-on-payment/:bookingId'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOMS_MANAGE),
    __param(0, (0, common_1.Param)('bookingId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "triggerAutoAssign", null);
__decorate([
    (0, common_1.Put)('rooms/:id/maintenance'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ROOMS_STATUS_UPDATE),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "setRoomMaintenance", null);
__decorate([
    (0, common_1.Get)('rooms/emergency-alerts'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ALERTS_VIEW),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getEmergencyAlerts", null);
__decorate([
    (0, common_1.Post)('rooms/emergency-alerts/:alertId/dismiss'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.ALERTS_VIEW),
    __param(0, (0, common_1.Param)('alertId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "dismissEmergencyAlert", null);
__decorate([
    (0, common_1.Get)('verification/queue'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.VERIFICATION_REVIEW),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getVerificationQueue", null);
__decorate([
    (0, common_1.Post)('verification/review'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.VERIFICATION_REVIEW),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "reviewGuestDocument", null);
__decorate([
    (0, common_1.Get)('verification/guest/:guestId/unmasked'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.DOCS_VIEW_UNMASKED),
    __param(0, (0, common_1.Param)('guestId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getUnmaskedGuestDoc", null);
__decorate([
    (0, common_1.Get)('verification/guest/:guestId/signed-doc-url'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.VERIFICATION_REVIEW),
    __param(0, (0, common_1.Param)('guestId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Query)('type')),
    __param(2, (0, common_1.Query)('url')),
    __param(3, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, String, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getSignedDocUrl", null);
__decorate([
    (0, common_1.Get)('retention/dashboard'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.RETENTION_VIEW_JOBS),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getRetentionDashboard", null);
__decorate([
    (0, common_1.Post)('retention/run-photo-cleanup'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.RETENTION_VIEW_JOBS),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "runPhotoCleanupJob", null);
__decorate([
    (0, common_1.Post)('retention/run-anonymization'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.RETENTION_VIEW_JOBS),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "runAnonymizationJob", null);
__decorate([
    (0, common_1.Get)('retention/config'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.RETENTION_VIEW_JOBS),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getRetentionConfig", null);
__decorate([
    (0, common_1.Put)('retention/config'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.RETENTION_CONFIGURE),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "updateRetentionConfig", null);
__decorate([
    (0, common_1.Get)('customers'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.CUSTOMERS_VIEW),
    __param(0, (0, common_1.Query)('search')),
    __param(1, (0, common_1.Query)('status')),
    __param(2, (0, common_1.Query)('page')),
    __param(3, (0, common_1.Query)('limit')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, Number, Number]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getCustomers", null);
__decorate([
    (0, common_1.Get)('customers/:id'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.CUSTOMERS_VIEW),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getCustomerById", null);
__decorate([
    (0, common_1.Post)('customers'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.CUSTOMERS_MANAGE),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "createCustomer", null);
__decorate([
    (0, common_1.Put)('customers/:id'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.CUSTOMERS_MANAGE),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "updateCustomer", null);
__decorate([
    (0, common_1.Post)('customers/:id/toggle-hide'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.CUSTOMERS_MANAGE),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Body)('is_hidden')),
    __param(2, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Boolean, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "toggleHideCustomer", null);
__decorate([
    (0, common_1.Get)('customers/:id/history'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.CUSTOMERS_VIEW),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, current_staff_decorator_1.CurrentStaff)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getCustomerHistory", null);
__decorate([
    (0, common_1.Put)('customers/:id/block'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.CUSTOMERS_MANAGE),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Body)('block')),
    __param(2, (0, common_1.Body)('reason')),
    __param(3, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Boolean, String, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "toggleBlockCustomer", null);
__decorate([
    (0, common_1.Post)('customers/merge'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.CUSTOMERS_MANAGE),
    __param(0, (0, common_1.Body)('master_id')),
    __param(1, (0, common_1.Body)('duplicate_id')),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Number, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "mergeDuplicateAccounts", null);
__decorate([
    (0, common_1.Post)('customers/:id/resend-invite'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.CUSTOMERS_MANAGE),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "resendActivationInvite", null);
__decorate([
    (0, common_1.Get)('locks/pins'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.LOCKS_VIEW),
    __param(0, (0, common_1.Query)('status')),
    __param(1, (0, common_1.Query)('search')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getLockPins", null);
__decorate([
    (0, common_1.Post)('locks/pins/issue'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.LOCKS_MANAGE),
    __param(0, (0, common_1.Body)('booking_id')),
    __param(1, (0, common_1.Body)('lock_id')),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Number, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "issueOrRegeneratePin", null);
__decorate([
    (0, common_1.Post)('locks/pins/revoke'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.LOCKS_MANAGE),
    __param(0, (0, common_1.Body)('booking_id')),
    __param(1, (0, common_1.Body)('reason')),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "revokePin", null);
__decorate([
    (0, common_1.Post)('locks/pins/resend-email'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.LOCKS_MANAGE),
    __param(0, (0, common_1.Body)('booking_id')),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "resendPinEmail", null);
__decorate([
    (0, common_1.Get)('catalog/room-types'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.CATALOG_VIEW),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getCatalogRoomTypes", null);
__decorate([
    (0, common_1.Post)('catalog/room-types'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.CATALOG_MANAGE),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "saveRoomType", null);
__decorate([
    (0, common_1.Get)('catalog/prices'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.CATALOG_VIEW),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getPrices", null);
__decorate([
    (0, common_1.Post)('catalog/prices'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.CATALOG_MANAGE),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "savePrice", null);
__decorate([
    (0, common_1.Get)('catalog/extra-fees'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.CATALOG_VIEW),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getExtraFees", null);
__decorate([
    (0, common_1.Post)('catalog/extra-fees'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.CATALOG_MANAGE),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "saveExtraFee", null);
__decorate([
    (0, common_1.Get)('catalog/vouchers'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.CATALOG_VIEW),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getVouchers", null);
__decorate([
    (0, common_1.Post)('catalog/vouchers'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.CATALOG_MANAGE),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "saveVoucher", null);
__decorate([
    (0, common_1.Get)('catalog/services'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.CATALOG_VIEW),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getServices", null);
__decorate([
    (0, common_1.Post)('catalog/services'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.CATALOG_MANAGE),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "saveService", null);
__decorate([
    (0, common_1.Get)('staff'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.STAFF_MANAGE),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getStaffList", null);
__decorate([
    (0, common_1.Put)('staff/:id'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.STAFF_MANAGE),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object, Object]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "updateStaff", null);
__decorate([
    (0, common_1.Get)('audit-logs'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.AUDIT_VIEW),
    __param(0, (0, common_1.Query)('actor')),
    __param(1, (0, common_1.Query)('entity_type')),
    __param(2, (0, common_1.Query)('action')),
    __param(3, (0, common_1.Query)('from_date')),
    __param(4, (0, common_1.Query)('to_date')),
    __param(5, (0, common_1.Query)('limit')),
    __param(6, (0, common_1.Query)('offset')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String, String, String, Number, Number]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getAuditLogs", null);
exports.AdminController = AdminController = __decorate([
    (0, common_1.Controller)('admin'),
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [customer_management_service_1.CustomerManagementService,
        admin_booking_service_1.AdminBookingService,
        auto_room_assignment_service_1.AutoRoomAssignmentService,
        retention_jobs_service_1.RetentionJobsService,
        admin_customer_service_1.AdminCustomerService,
        admin_lock_pin_service_1.AdminLockPinService,
        admin_catalog_staff_service_1.AdminCatalogStaffService,
        audit_log_service_1.AuditLogService,
        admin_branch_service_1.AdminBranchService,
        admin_room_service_1.AdminRoomService,
        realtime_sync_service_1.RealtimeSyncService])
], AdminController);
//# sourceMappingURL=admin.controller.js.map