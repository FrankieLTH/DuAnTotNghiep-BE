"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PaymentsModule = void 0;
const rooms_module_1 = require("../rooms/rooms.module");
const common_1 = require("@nestjs/common");
const customer_module_1 = require("../customer/customer.module");
const locks_module_1 = require("../locks/locks.module");
const payments_service_1 = require("./payments.service");
const payments_controller_1 = require("./payments.controller");
const payos_gateway_1 = require("./payos.gateway");
let PaymentsModule = class PaymentsModule {
};
exports.PaymentsModule = PaymentsModule;
exports.PaymentsModule = PaymentsModule = __decorate([
    (0, common_1.Module)({ imports: [customer_module_1.CustomerModule, rooms_module_1.RoomsModule, locks_module_1.LocksModule], providers: [payments_service_1.PaymentsService, payos_gateway_1.PayosGateway], controllers: [payments_controller_1.PaymentsController], exports: [payments_service_1.PaymentsService] })
], PaymentsModule);
//# sourceMappingURL=payments.module.js.map