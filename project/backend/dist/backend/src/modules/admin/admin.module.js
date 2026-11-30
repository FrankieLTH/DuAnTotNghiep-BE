"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminModule = void 0;
const customer_management_service_1 = require("../customer/customer-management.service");
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const admin_service_1 = require("./admin.service");
const admin_controller_1 = require("./admin.controller");
const admin_dashboard_controller_1 = require("./admin-dashboard.controller");
const admin_backoffice_controller_1 = require("./admin-backoffice.controller");
const admin_room_candidates_controller_1 = require("./admin-room-candidates.controller");
const admin_room_candidates_service_1 = require("./admin-room-candidates.service");
const booking_entity_1 = require("../../entities/booking.entity");
const room_entity_1 = require("../../entities/room.entity");
const user_entity_1 = require("../../entities/user.entity");
const audit_log_service_1 = require("./audit-log.service");
const auto_room_assignment_service_1 = require("./auto-room-assignment.service");
const retention_jobs_service_1 = require("./retention-jobs.service");
const admin_booking_service_1 = require("./admin-booking.service");
const admin_customer_service_1 = require("./admin-customer.service");
const admin_lock_pin_service_1 = require("./admin-lock-pin.service");
const admin_catalog_staff_service_1 = require("./admin-catalog-staff.service");
const admin_branch_service_1 = require("./admin-branch.service");
const admin_room_service_1 = require("./admin-room.service");
const realtime_sync_service_1 = require("./realtime-sync.service");
const booking_state_machine_service_1 = require("./booking-state-machine.service");
const permissions_guard_1 = require("../../common/guards/permissions.guard");
const locks_module_1 = require("../locks/locks.module");
let AdminModule = class AdminModule {
};
exports.AdminModule = AdminModule;
exports.AdminModule = AdminModule = __decorate([
    (0, common_1.Module)({
        imports: [
            typeorm_1.TypeOrmModule.forFeature([
                booking_entity_1.Booking,
                booking_entity_1.Payment,
                booking_entity_1.Refund,
                room_entity_1.Room,
                room_entity_1.Apartment,
                room_entity_1.RoomType,
                room_entity_1.RoomImage,
                room_entity_1.Service,
                user_entity_1.User,
                user_entity_1.Customer,
                user_entity_1.Staff,
                booking_entity_1.Lock,
                booking_entity_1.LockPin,
                room_entity_1.RoomGroup,
                room_entity_1.RoomFeature,
                room_entity_1.RoomBlock,
            ]),
            locks_module_1.LocksModule,
        ],
        providers: [
            customer_management_service_1.CustomerManagementService,
            admin_service_1.AdminService,
            admin_room_candidates_service_1.AdminRoomCandidatesService,
            audit_log_service_1.AuditLogService,
            auto_room_assignment_service_1.AutoRoomAssignmentService,
            retention_jobs_service_1.RetentionJobsService,
            admin_booking_service_1.AdminBookingService,
            admin_customer_service_1.AdminCustomerService,
            admin_lock_pin_service_1.AdminLockPinService,
            admin_catalog_staff_service_1.AdminCatalogStaffService,
            admin_branch_service_1.AdminBranchService,
            admin_room_service_1.AdminRoomService,
            realtime_sync_service_1.RealtimeSyncService,
            booking_state_machine_service_1.BookingStateMachineService,
            permissions_guard_1.PermissionsGuard,
        ],
        controllers: [admin_controller_1.AdminController, admin_dashboard_controller_1.AdminDashboardController, admin_backoffice_controller_1.AdminBackofficeController, admin_room_candidates_controller_1.AdminRoomCandidatesController],
        exports: [
            admin_service_1.AdminService,
            admin_room_candidates_service_1.AdminRoomCandidatesService,
            audit_log_service_1.AuditLogService,
            auto_room_assignment_service_1.AutoRoomAssignmentService,
            retention_jobs_service_1.RetentionJobsService,
            admin_booking_service_1.AdminBookingService,
            admin_customer_service_1.AdminCustomerService,
            admin_lock_pin_service_1.AdminLockPinService,
            admin_catalog_staff_service_1.AdminCatalogStaffService,
            admin_branch_service_1.AdminBranchService,
            admin_room_service_1.AdminRoomService,
            realtime_sync_service_1.RealtimeSyncService,
            booking_state_machine_service_1.BookingStateMachineService,
        ],
    })
], AdminModule);
//# sourceMappingURL=admin.module.js.map