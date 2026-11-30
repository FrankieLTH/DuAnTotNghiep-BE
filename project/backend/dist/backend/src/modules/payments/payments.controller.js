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
exports.PaymentsController = void 0;
const common_1 = require("@nestjs/common");
const class_validator_1 = require("class-validator");
const customer_guard_1 = require("../customer/customer.guard");
const payments_service_1 = require("./payments.service");
class CreatePaymentDto {
}
__decorate([
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], CreatePaymentDto.prototype, "booking_id", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CreatePaymentDto.prototype, "use_wallet", void 0);
let PaymentsController = class PaymentsController {
    constructor(paymentsService) {
        this.paymentsService = paymentsService;
    }
    createPayOSUrl(req, body) {
        let clientOrigin;
        try {
            if (req.headers.origin)
                clientOrigin = new URL(req.headers.origin).origin;
            else if (req.headers.referer)
                clientOrigin = new URL(req.headers.referer).origin;
        }
        catch { }
        return this.paymentsService.createPayOSUrl(req.customerSession.customer.id, body.booking_id, body.use_wallet === true, clientOrigin);
    }
    wallet(req) { return this.paymentsService.wallet(req.customerSession.customer.id); }
    status(req, id) { return this.paymentsService.status(req.customerSession.customer.id, id); }
    handlePayOSWebhook(body) { return this.paymentsService.handlePayOSWebhook(body); }
};
exports.PaymentsController = PaymentsController;
__decorate([
    (0, common_1.Post)('payments/create-payos-url'),
    (0, common_1.UseGuards)(customer_guard_1.CustomerGuard),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, CreatePaymentDto]),
    __metadata("design:returntype", void 0)
], PaymentsController.prototype, "createPayOSUrl", null);
__decorate([
    (0, common_1.Get)('payments/wallet'),
    (0, common_1.UseGuards)(customer_guard_1.CustomerGuard),
    (0, common_1.Header)('Cache-Control', 'no-store'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], PaymentsController.prototype, "wallet", null);
__decorate([
    (0, common_1.Get)('payments/bookings/:id/status'),
    (0, common_1.UseGuards)(customer_guard_1.CustomerGuard),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Number]),
    __metadata("design:returntype", void 0)
], PaymentsController.prototype, "status", null);
__decorate([
    (0, common_1.Post)('webhooks/payos'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], PaymentsController.prototype, "handlePayOSWebhook", null);
exports.PaymentsController = PaymentsController = __decorate([
    (0, common_1.Controller)(),
    __metadata("design:paramtypes", [payments_service_1.PaymentsService])
], PaymentsController);
//# sourceMappingURL=payments.controller.js.map