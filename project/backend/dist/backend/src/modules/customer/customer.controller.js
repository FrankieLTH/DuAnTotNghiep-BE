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
exports.CustomerController = void 0;
const common_1 = require("@nestjs/common");
const customer_auth_service_1 = require("./customer-auth.service");
const customer_bookings_service_1 = require("./customer-bookings.service");
const customer_guard_1 = require("./customer.guard");
const customer_dto_1 = require("./customer.dto");
const customer_account_service_1 = require("./customer-account.service");
const customer_management_service_1 = require("./customer-management.service");
const voucher_service_1 = require("./voucher.service");
let CustomerController = class CustomerController {
    constructor(auth, bookings, management, accounts, vouchers) {
        this.auth = auth;
        this.bookings = bookings;
        this.management = management;
        this.accounts = accounts;
        this.vouchers = vouchers;
    }
    account(req) {
        if (req.customerSession.scope !== 'account')
            throw new common_1.ForbiddenException('Vui lòng đăng nhập tài khoản để dùng chức năng này.');
        return req.customerSession.customer.id;
    }
    publicVouchers() { return this.vouchers.listPublic(); }
    previewVoucher(dto) { return this.vouchers.preview(dto.code, dto.order_value); }
    applyBookingVoucher(req, id, dto) {
        return this.vouchers.applyToBooking(req.customerSession.customer.id, id, dto.code);
    }
    removeBookingVoucher(req, id) {
        return this.vouchers.removeFromBooking(req.customerSession.customer.id, id);
    }
    lookupCheck(email, req) { return this.auth.lookupCheck(email, req.ip); }
    requestOtp(dto, req) { return this.auth.requestOtp(dto.email, dto.purpose, req.ip); }
    verifyOtp(dto) { return this.auth.verifyOtp(dto.email, dto.purpose, dto.code); }
    activateAccount(req, dto) {
        return this.accounts.activateFromBooking(req.customerSession.customer.id, dto.booking_id);
    }
    me(req) { return { customer: this.auth.profile(req.customerSession.customer), scope: req.customerSession.scope }; }
    updateMe(req, body) { return this.management.updateProfile(this.account(req), body); }
    logout(req) { return this.auth.logout(req.customerSession.jti); }
    list(req, query) { return this.bookings.list(req.customerSession.customer.id, query); }
    detail(req, id) { return this.bookings.detail(req.customerSession.customer.id, id); }
    requests(req, id) { return this.management.requests(req.customerSession.customer.id, id); }
    createRequest(req, id, body) { return this.management.createRequest(req.customerSession.customer.id, id, body); }
    roomOptions(req, id) { return this.management.roomOptions(req.customerSession.customer.id, id); }
    pins(req, id) { return this.management.pins(req.customerSession.customer.id, id); }
    createDraft(dto, req) {
        if (dto.email.trim().toLowerCase() !== req.customerSession.customer.email.trim().toLowerCase())
            throw new common_1.ForbiddenException('Email người đặt chưa được xác thực.');
        return this.bookings.createGuestBooking(dto, true);
    }
    resume(req, id) { return this.bookings.resume(req.customerSession.customer.id, id); }
    checkout(req, id) { return this.bookings.checkout(req.customerSession.customer.id, id); }
    saveGuestDraft(req, id, dto) { return this.bookings.saveGuestDraft(req.customerSession.customer.id, id, dto); }
    updateBooker(req, id, dto) { return this.bookings.updateBooker(req.customerSession.customer.id, id, dto); }
    completeCheckout(req, id, dto) { return this.bookings.completeCheckout(req.customerSession.customer.id, id, dto); }
    create(dto, req) {
        if (dto.email.trim().toLowerCase() !== req.customerSession.customer.email.trim().toLowerCase())
            throw new common_1.ForbiddenException('Email người đặt chưa được xác thực.');
        return this.bookings.createGuestBooking(dto);
    }
};
exports.CustomerController = CustomerController;
__decorate([
    (0, common_1.Get)('vouchers'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], CustomerController.prototype, "publicVouchers", null);
__decorate([
    (0, common_1.Post)('vouchers/apply'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [customer_dto_1.VoucherPreviewDto]),
    __metadata("design:returntype", void 0)
], CustomerController.prototype, "previewVoucher", null);
__decorate([
    (0, common_1.UseGuards)(customer_guard_1.CustomerGuard),
    (0, common_1.Put)('bookings/:id/voucher'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Number, customer_dto_1.ApplyVoucherDto]),
    __metadata("design:returntype", void 0)
], CustomerController.prototype, "applyBookingVoucher", null);
__decorate([
    (0, common_1.UseGuards)(customer_guard_1.CustomerGuard),
    (0, common_1.Delete)('bookings/:id/voucher'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Number]),
    __metadata("design:returntype", void 0)
], CustomerController.prototype, "removeBookingVoucher", null);
__decorate([
    (0, common_1.Post)('auth/lookup/check'),
    __param(0, (0, common_1.Body)('email')),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], CustomerController.prototype, "lookupCheck", null);
__decorate([
    (0, common_1.Post)('auth/otp/request'),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [customer_dto_1.RequestOtpDto, Object]),
    __metadata("design:returntype", void 0)
], CustomerController.prototype, "requestOtp", null);
__decorate([
    (0, common_1.Post)('auth/otp/verify'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [customer_dto_1.VerifyOtpDto]),
    __metadata("design:returntype", void 0)
], CustomerController.prototype, "verifyOtp", null);
__decorate([
    (0, common_1.UseGuards)(customer_guard_1.CustomerGuard),
    (0, common_1.Post)('account/activate'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, customer_dto_1.ActivateAccountDto]),
    __metadata("design:returntype", void 0)
], CustomerController.prototype, "activateAccount", null);
__decorate([
    (0, common_1.UseGuards)(customer_guard_1.CustomerGuard),
    (0, common_1.Get)('me'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], CustomerController.prototype, "me", null);
__decorate([
    (0, common_1.UseGuards)(customer_guard_1.CustomerGuard),
    (0, common_1.Put)('me'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, customer_dto_1.UpdateCustomerProfileDto]),
    __metadata("design:returntype", void 0)
], CustomerController.prototype, "updateMe", null);
__decorate([
    (0, common_1.UseGuards)(customer_guard_1.CustomerGuard),
    (0, common_1.Post)('auth/logout'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], CustomerController.prototype, "logout", null);
__decorate([
    (0, common_1.UseGuards)(customer_guard_1.CustomerGuard),
    (0, common_1.Get)('bookings'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, customer_dto_1.CustomerBookingQuery]),
    __metadata("design:returntype", void 0)
], CustomerController.prototype, "list", null);
__decorate([
    (0, common_1.UseGuards)(customer_guard_1.CustomerGuard),
    (0, common_1.Get)('bookings/:id'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Number]),
    __metadata("design:returntype", void 0)
], CustomerController.prototype, "detail", null);
__decorate([
    (0, common_1.UseGuards)(customer_guard_1.CustomerGuard),
    (0, common_1.Get)('bookings/:id/requests'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Number]),
    __metadata("design:returntype", void 0)
], CustomerController.prototype, "requests", null);
__decorate([
    (0, common_1.UseGuards)(customer_guard_1.CustomerGuard),
    (0, common_1.Post)('bookings/:id/requests'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Number, customer_dto_1.CustomerBookingRequestDto]),
    __metadata("design:returntype", void 0)
], CustomerController.prototype, "createRequest", null);
__decorate([
    (0, common_1.UseGuards)(customer_guard_1.CustomerGuard),
    (0, common_1.Get)('bookings/:id/room-options'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Number]),
    __metadata("design:returntype", void 0)
], CustomerController.prototype, "roomOptions", null);
__decorate([
    (0, common_1.UseGuards)(customer_guard_1.CustomerGuard),
    (0, common_1.Get)('bookings/:id/pins'),
    (0, common_1.Header)('Cache-Control', 'no-store'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Number]),
    __metadata("design:returntype", void 0)
], CustomerController.prototype, "pins", null);
__decorate([
    (0, common_1.UseGuards)(customer_guard_1.CustomerGuard),
    (0, common_1.Post)('booking-drafts'),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [customer_dto_1.GuestBookingDto, Object]),
    __metadata("design:returntype", void 0)
], CustomerController.prototype, "createDraft", null);
__decorate([
    (0, common_1.UseGuards)(customer_guard_1.CustomerGuard),
    (0, common_1.Post)('bookings/:id/resume'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Number]),
    __metadata("design:returntype", void 0)
], CustomerController.prototype, "resume", null);
__decorate([
    (0, common_1.UseGuards)(customer_guard_1.CustomerGuard),
    (0, common_1.Get)('bookings/:id/checkout'),
    (0, common_1.Header)('Cache-Control', 'no-store'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Number]),
    __metadata("design:returntype", void 0)
], CustomerController.prototype, "checkout", null);
__decorate([
    (0, common_1.UseGuards)(customer_guard_1.CustomerGuard),
    (0, common_1.Put)('bookings/:id/checkout/guest-draft'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Number, customer_dto_1.SaveGuestDraftDto]),
    __metadata("design:returntype", void 0)
], CustomerController.prototype, "saveGuestDraft", null);
__decorate([
    (0, common_1.UseGuards)(customer_guard_1.CustomerGuard),
    (0, common_1.Put)('bookings/:id/checkout/booker'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Number, customer_dto_1.CheckoutBookerDto]),
    __metadata("design:returntype", void 0)
], CustomerController.prototype, "updateBooker", null);
__decorate([
    (0, common_1.UseGuards)(customer_guard_1.CustomerGuard),
    (0, common_1.Put)('bookings/:id/checkout'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Number, customer_dto_1.CompleteCheckoutDto]),
    __metadata("design:returntype", void 0)
], CustomerController.prototype, "completeCheckout", null);
__decorate([
    (0, common_1.UseGuards)(customer_guard_1.CustomerGuard),
    (0, common_1.Post)('guest-bookings'),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [customer_dto_1.GuestBookingDto, Object]),
    __metadata("design:returntype", void 0)
], CustomerController.prototype, "create", null);
exports.CustomerController = CustomerController = __decorate([
    (0, common_1.Controller)('customer'),
    __metadata("design:paramtypes", [customer_auth_service_1.CustomerAuthService, customer_bookings_service_1.CustomerBookingsService, customer_management_service_1.CustomerManagementService, customer_account_service_1.CustomerAccountService, voucher_service_1.VoucherService])
], CustomerController);
//# sourceMappingURL=customer.controller.js.map