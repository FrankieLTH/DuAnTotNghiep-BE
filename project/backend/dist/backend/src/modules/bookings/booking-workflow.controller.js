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
exports.BookingWorkflowController = void 0;
const common_1 = require("@nestjs/common");
const booking_workflow_service_1 = require("./booking-workflow.service");
let BookingWorkflowController = class BookingWorkflowController {
    constructor(workflowService) {
        this.workflowService = workflowService;
    }
    async searchRooms(query) {
        return this.workflowService.searchAvailableRoomTypes(query);
    }
    async createDraft(body) {
        return this.workflowService.createDraftWithSlots(body);
    }
    async submitChildSlot(bookingId, guestId, body) {
        return this.workflowService.submitChildSlot(bookingId, guestId, body);
    }
    async finalizeGuests(bookingId) {
        return this.workflowService.finalizeGuestsVerification(bookingId);
    }
};
exports.BookingWorkflowController = BookingWorkflowController;
__decorate([
    (0, common_1.Get)('search'),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], BookingWorkflowController.prototype, "searchRooms", null);
__decorate([
    (0, common_1.Post)('draft'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], BookingWorkflowController.prototype, "createDraft", null);
__decorate([
    (0, common_1.Post)('bookings/:bookingId/guests/:guestId/child'),
    __param(0, (0, common_1.Param)('bookingId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Param)('guestId', common_1.ParseIntPipe)),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Number, Object]),
    __metadata("design:returntype", Promise)
], BookingWorkflowController.prototype, "submitChildSlot", null);
__decorate([
    (0, common_1.Post)('bookings/:bookingId/finalize-guests'),
    __param(0, (0, common_1.Param)('bookingId', common_1.ParseIntPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number]),
    __metadata("design:returntype", Promise)
], BookingWorkflowController.prototype, "finalizeGuests", null);
exports.BookingWorkflowController = BookingWorkflowController = __decorate([
    (0, common_1.Controller)('v1/booking-flow'),
    __metadata("design:paramtypes", [booking_workflow_service_1.BookingWorkflowService])
], BookingWorkflowController);
//# sourceMappingURL=booking-workflow.controller.js.map