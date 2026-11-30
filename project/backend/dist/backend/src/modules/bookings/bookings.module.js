"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.BookingsModule = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const bookings_service_1 = require("./bookings.service");
const bookings_controller_1 = require("./bookings.controller");
const booking_workflow_service_1 = require("./booking-workflow.service");
const booking_workflow_controller_1 = require("./booking-workflow.controller");
const booking_entity_1 = require("../../entities/booking.entity");
const room_entity_1 = require("../../entities/room.entity");
const rooms_module_1 = require("../rooms/rooms.module");
let BookingsModule = class BookingsModule {
};
exports.BookingsModule = BookingsModule;
exports.BookingsModule = BookingsModule = __decorate([
    (0, common_1.Module)({
        imports: [
            typeorm_1.TypeOrmModule.forFeature([booking_entity_1.Booking, booking_entity_1.Voucher, booking_entity_1.Refund, booking_entity_1.LockPin, room_entity_1.Room]),
            rooms_module_1.RoomsModule,
        ],
        providers: [bookings_service_1.BookingsService, booking_workflow_service_1.BookingWorkflowService],
        controllers: [bookings_controller_1.BookingsController, bookings_controller_1.VouchersController, booking_workflow_controller_1.BookingWorkflowController],
        exports: [bookings_service_1.BookingsService, booking_workflow_service_1.BookingWorkflowService],
    })
], BookingsModule);
//# sourceMappingURL=bookings.module.js.map