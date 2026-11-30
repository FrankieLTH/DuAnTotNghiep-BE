"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RoomsModule = void 0;
const room_inventory_service_1 = require("./room-inventory.service");
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const rooms_service_1 = require("./rooms.service");
const rooms_controller_1 = require("./rooms.controller");
const availability_service_1 = require("./availability.service");
const recommendation_service_1 = require("./recommendation.service");
const basket_service_1 = require("./basket.service");
const room_entity_1 = require("../../entities/room.entity");
let RoomsModule = class RoomsModule {
};
exports.RoomsModule = RoomsModule;
exports.RoomsModule = RoomsModule = __decorate([
    (0, common_1.Module)({
        imports: [
            typeorm_1.TypeOrmModule.forFeature([room_entity_1.Apartment, room_entity_1.RoomType, room_entity_1.Room, room_entity_1.Amenity, room_entity_1.RoomImage, room_entity_1.Service, room_entity_1.StayTypeConfig, room_entity_1.RoomGroup, room_entity_1.RoomFeature, room_entity_1.RoomBlock]),
        ],
        providers: [room_inventory_service_1.RoomInventoryService, rooms_service_1.RoomsService, availability_service_1.AvailabilityService, recommendation_service_1.RecommendationService, basket_service_1.BasketService],
        controllers: [rooms_controller_1.RoomsController],
        exports: [room_inventory_service_1.RoomInventoryService, rooms_service_1.RoomsService, availability_service_1.AvailabilityService, recommendation_service_1.RecommendationService, basket_service_1.BasketService],
    })
], RoomsModule);
//# sourceMappingURL=rooms.module.js.map