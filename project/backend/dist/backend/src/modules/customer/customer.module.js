"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.CustomerModule = void 0;
const rooms_module_1 = require("../rooms/rooms.module");
const common_1 = require("@nestjs/common");
const auth_module_1 = require("../auth/auth.module");
const customer_auth_service_1 = require("./customer-auth.service");
const customer_bookings_service_1 = require("./customer-bookings.service");
const customer_controller_1 = require("./customer.controller");
const customer_guard_1 = require("./customer.guard");
const customer_management_service_1 = require("./customer-management.service");
const customer_account_service_1 = require("./customer-account.service");
const customer_mail_service_1 = require("./customer-mail.service");
const voucher_service_1 = require("./voucher.service");
let CustomerModule = class CustomerModule {
};
exports.CustomerModule = CustomerModule;
exports.CustomerModule = CustomerModule = __decorate([
    (0, common_1.Module)({ imports: [auth_module_1.AuthModule, rooms_module_1.RoomsModule], providers: [customer_auth_service_1.CustomerAuthService, customer_account_service_1.CustomerAccountService, customer_mail_service_1.CustomerMailService, customer_bookings_service_1.CustomerBookingsService, customer_management_service_1.CustomerManagementService, customer_guard_1.CustomerGuard, voucher_service_1.VoucherService], controllers: [customer_controller_1.CustomerController], exports: [customer_mail_service_1.CustomerMailService, customer_guard_1.CustomerGuard, customer_auth_service_1.CustomerAuthService, customer_management_service_1.CustomerManagementService, voucher_service_1.VoucherService] })
], CustomerModule);
//# sourceMappingURL=customer.module.js.map