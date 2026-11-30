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
Object.defineProperty(exports, "__esModule", { value: true });
exports.PermissionsGuard = void 0;
const common_1 = require("@nestjs/common");
const core_1 = require("@nestjs/core");
const permissions_decorator_1 = require("../decorators/permissions.decorator");
const permissions_config_1 = require("../config/permissions.config");
let PermissionsGuard = class PermissionsGuard {
    constructor(reflector) {
        this.reflector = reflector;
    }
    canActivate(context) {
        const requiredPermissions = this.reflector.getAllAndOverride(permissions_decorator_1.PERMISSIONS_KEY, [
            context.getHandler(),
            context.getClass(),
        ]);
        const request = context.switchToHttp().getRequest();
        if (!request.user?.isStaff || ![1, 2].includes(Number(request.user.roleId))) {
            throw new common_1.UnauthorizedException('Đăng nhập bằng tài khoản nhân viên để tiếp tục.');
        }
        const staffRole = Number(request.user.roleId) === 1 ? 'admin' : 'manager';
        const apartmentId = request.user.apartmentId == null ? null : Number(request.user.apartmentId);
        if (staffRole === 'manager' && !apartmentId) {
            throw new common_1.ForbiddenException('Tài khoản quản lý chưa được gán chi nhánh.');
        }
        const staffActor = request.user.email;
        const staffContext = {
            role: staffRole,
            apartmentId,
            actor: String(staffActor),
            email: request.user?.email,
            staffId: request.user.staffId,
        };
        request.staffRole = staffRole;
        request.staffActor = staffActor;
        request.staffApartmentId = staffContext.apartmentId;
        request.staffContext = staffContext;
        if (!requiredPermissions || requiredPermissions.length === 0) {
            return true;
        }
        const isVerificationQueue = request.url?.includes('verification') || request.query?.context === 'verification';
        const hasAll = requiredPermissions.every((perm) => (0, permissions_config_1.hasPermission)(staffRole, perm, { isVerificationQueue }));
        if (!hasAll) {
            throw new common_1.ForbiddenException(`Bạn không có quyền thực hiện thao tác này. Quyền yêu cầu: [${requiredPermissions.join(', ')}]. Vai trò hiện tại: ${staffRole}`);
        }
        return true;
    }
};
exports.PermissionsGuard = PermissionsGuard;
exports.PermissionsGuard = PermissionsGuard = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [core_1.Reflector])
], PermissionsGuard);
//# sourceMappingURL=permissions.guard.js.map