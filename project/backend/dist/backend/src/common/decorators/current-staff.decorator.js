"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CurrentStaff = void 0;
const common_1 = require("@nestjs/common");
exports.CurrentStaff = (0, common_1.createParamDecorator)((data, ctx) => {
    const request = ctx.switchToHttp().getRequest();
    return request.staffContext || {
        role: request.staffRole || 'manager',
        apartmentId: request.staffApartmentId || 1,
        actor: request.staffActor || 'staff',
    };
});
//# sourceMappingURL=current-staff.decorator.js.map