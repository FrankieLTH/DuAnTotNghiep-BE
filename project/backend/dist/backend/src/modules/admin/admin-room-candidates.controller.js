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
exports.AdminRoomCandidatesController = void 0;
const common_1 = require("@nestjs/common");
const jwt_auth_guard_1 = require("../auth/jwt-auth.guard");
const permissions_guard_1 = require("../../common/guards/permissions.guard");
const current_staff_decorator_1 = require("../../common/decorators/current-staff.decorator");
const permissions_decorator_1 = require("../../common/decorators/permissions.decorator");
const permissions_config_1 = require("../../common/config/permissions.config");
const admin_room_candidates_service_1 = require("./admin-room-candidates.service");
let AdminRoomCandidatesController = class AdminRoomCandidatesController {
    constructor(candidates) {
        this.candidates = candidates;
    }
    list(bookingId, staff, roomTypeId) {
        return this.candidates.getCandidates(bookingId, staff, roomTypeId ? Number(roomTypeId) : undefined);
    }
};
exports.AdminRoomCandidatesController = AdminRoomCandidatesController;
__decorate([
    (0, common_1.Get)('bookings/:id/room-candidates'),
    (0, permissions_decorator_1.RequirePermissions)(permissions_config_1.Permission.BOOKINGS_VIEW),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, current_staff_decorator_1.CurrentStaff)()),
    __param(2, (0, common_1.Query)('room_type_id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object, String]),
    __metadata("design:returntype", void 0)
], AdminRoomCandidatesController.prototype, "list", null);
exports.AdminRoomCandidatesController = AdminRoomCandidatesController = __decorate([
    (0, common_1.Controller)('admin'),
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [admin_room_candidates_service_1.AdminRoomCandidatesService])
], AdminRoomCandidatesController);
//# sourceMappingURL=admin-room-candidates.controller.js.map