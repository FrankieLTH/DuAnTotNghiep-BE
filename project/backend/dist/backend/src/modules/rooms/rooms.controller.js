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
exports.RoomsController = void 0;
const common_1 = require("@nestjs/common");
const rooms_service_1 = require("./rooms.service");
const recommendation_service_1 = require("./recommendation.service");
const basket_service_1 = require("./basket.service");
const availability_service_1 = require("./availability.service");
const recommendation_1 = require("../../../../shared/recommendation");
const typeorm_1 = require("typeorm");
const room_entity_1 = require("../../entities/room.entity");
const room_inventory_service_1 = require("./room-inventory.service");
const bangkok_date_1 = require("../../common/utils/bangkok-date");
let RoomsController = class RoomsController {
    constructor(roomsService, recommendationService, basketService, availabilityService, db, inventory) {
        this.roomsService = roomsService;
        this.recommendationService = recommendationService;
        this.basketService = basketService;
        this.availabilityService = availabilityService;
        this.db = db;
        this.inventory = inventory;
    }
    async roomTypeVariants(id) {
        const type = await this.db.getRepository(room_entity_1.RoomType).findOneBy({ id, is_active: true });
        if (!type)
            throw new common_1.BadRequestException('Không tìm thấy loại phòng.');
        const parentId = type.parent_id ?? type.id;
        let types = await this.db.getRepository(room_entity_1.RoomType).find({ where: { parent_id: parentId, is_active: true }, order: { base_price: 'ASC', id: 'ASC' } });
        if (!types.length) {
            types = [type];
        }
        const rooms = types.length
            ? await this.db.query('SELECT room_id,room_type_id FROM ROOMS WHERE is_hidden=0 AND deleted_at IS NULL AND room_type_id IN (' + types.map(() => '?').join(',') + ') ORDER BY room_id', types.map(row => row.id))
            : [];
        const amenRows = await this.db.query('SELECT ra.room_types_id AS typeId,a.id,a.name,a.category FROM room_amenities ra JOIN amenities a ON a.id=ra.amenity_id WHERE ra.room_types_id IN (' + types.map(() => '?').join(',') + ')', types.map(t => t.id));
        return types.map(row => ({
            roomTypeId: row.id,
            roomId: rooms.find(room => room.room_type_id === row.id)?.room_id,
            name: row.name,
            variantLabel: row.name,
            basePrice: Number(row.base_price),
            maxOccupancy: row.max_occupancy,
            amenities: amenRows.filter(r => Number(r.typeId) === row.id).map(r => ({ id: Number(r.id), name: r.name, category: r.category }))
        }));
    }
    async roomTypeCalendar(id, month, nightsText, roomsText, stayTypeRaw) {
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month || ''))
            throw new common_1.BadRequestException('Tháng không hợp lệ.');
        const nights = Number(nightsText || 1);
        const rooms = Math.max(1, Math.min(30, Number(roomsText || 1) || 1));
        const stayType = ['overnight', 'daytime', 'fullday'].includes(stayTypeRaw || '') ? stayTypeRaw : 'fullday';
        if (!Number.isInteger(nights) || nights < 1 || nights > 30)
            throw new common_1.BadRequestException('Số đêm phải từ 1 đến 30.');
        const type = await this.db.getRepository(room_entity_1.RoomType).findOneBy({ id, is_active: true });
        if (!type)
            throw new common_1.BadRequestException('Không tìm thấy biến thể phòng.');
        const [year, monthNumber] = month.split('-').map(Number);
        const days = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
        const today = (0, bangkok_date_1.bangkokDateString)(new Date());
        const calendar = [];
        for (let day = 1; day <= days; day++) {
            const date = `${month}-${String(day).padStart(2, '0')}`;
            if (date < today) {
                calendar.push({ date, availableCount: 0, status: 'past' });
                continue;
            }
            const endDate = new Date(Date.UTC(year, monthNumber - 1, day + nights)).toISOString().slice(0, 10);
            const availableTypes = await this.availabilityService.getAvailableRoomTypes({
                checkIn: date,
                checkOut: endDate,
                stayType,
                adults: 1,
                children: 0,
                rooms,
                apartmentId: type.apartment_id,
            });
            const availableCount = availableTypes.find(item => item.roomTypeId === id)?.availableCount || 0;
            calendar.push({ date, availableCount, status: rooms <= 10 && availableCount >= rooms ? 'available' : 'sold_out' });
        }
        return { roomTypeId: id, month, nights, days: calendar, suggestedDates: calendar.filter(day => day.status === 'available').slice(0, 3).map(day => day.date) };
    }
    async roomTypeOptions(id, checkIn, checkOut, adults, stayTypeRaw, childrenRaw, roomsRaw) {
        const count = Number(adults);
        const stayType = ['overnight', 'daytime', 'fullday'].includes(stayTypeRaw || '') ? stayTypeRaw : 'fullday';
        const children = Math.max(0, Math.min(30, Number(childrenRaw || 0) || 0));
        const rooms = Math.max(1, Math.min(10, Number(roomsRaw || 1) || 1));
        if (!/^\d{4}-\d{2}-\d{2}$/.test(checkIn || '') || !/^\d{4}-\d{2}-\d{2}$/.test(checkOut || '') || checkOut <= checkIn || !Number.isInteger(count) || count < 1 || count > 30)
            throw new common_1.BadRequestException('Ngày lưu trú hoặc số khách không hợp lệ.');
        if (checkIn < (0, bangkok_date_1.bangkokDateString)(new Date()))
            throw new common_1.BadRequestException('Ngày nhận phòng không được ở quá khứ.');
        const stay = (0, recommendation_1.computeStayWindow)(checkIn, checkOut, stayType);
        const type = await this.db.getRepository(room_entity_1.RoomType).findOneBy({ id, is_active: true });
        if (!type)
            throw new common_1.BadRequestException('Không tìm thấy loại phòng.');
        const variants = await this.availabilityService.getAvailableRoomTypes({ checkIn, checkOut, stayType, adults: count, children, rooms, apartmentId: type.apartment_id });
        const parentId = type.parent_id ?? type.id;
        return variants.filter(v => {
            const vParent = (v.parentId !== null && v.parentId !== undefined) ? v.parentId : v.roomTypeId;
            return vParent === parentId;
        }).map(v => ({
            variantKey: v.variantKey, roomTypeId: v.roomTypeId, roomIds: v.roomIds, availableCount: v.availableCount,
            name: v.name, variantLabel: v.variantLabel, maxOccupancy: v.maxOccupancy,
            features: v.features || [], featurePricePerNight: v.featurePricePerNight || 0,
            basePricePerNight: Math.round(v.basePrice * stay.priceFactor), nights: stay.nightsOrDays,
            totalPrice: (Math.round(v.basePrice * stay.priceFactor) + (v.featurePricePerNight || 0)) * stay.nightsOrDays,
        }));
    }
    async getApartments() {
        return this.roomsService.getApartments();
    }
    async getAmenities() { return this.roomsService.getAmenities(); }
    async getBaskets(apartment_id, check_in, check_out, stay_type, adults, children, rooms, voucher_code, sort, autoRoomsRaw) {
        const numAdults = adults ? parseInt(adults, 10) : 1;
        const numRooms = rooms ? parseInt(rooms, 10) : 1;
        const numChildren = children ? parseInt(children, 10) : 0;
        const inDate = check_in || new Date().toISOString().split('T')[0];
        const outDate = check_out || inDate;
        const sType = stay_type || 'overnight';
        if (!Number.isInteger(numAdults) || numAdults < 1 || numAdults > 30 || !Number.isInteger(numRooms) || numRooms < 1 || numRooms > 10 || !Number.isInteger(numChildren) || numChildren < 0 || numChildren > 30 || !['overnight', 'daytime', 'fullday'].includes(sType) || !/^\d{4}-\d{2}-\d{2}$/.test(inDate) || !/^\d{4}-\d{2}-\d{2}$/.test(outDate))
            throw new common_1.BadRequestException('Tiêu chí tìm giỏ phòng không hợp lệ.');
        if (inDate < (0, bangkok_date_1.bangkokDateString)(new Date()))
            throw new common_1.BadRequestException('Ngày nhận phòng không được ở quá khứ.');
        if (numAdults < 1) {
            throw new common_1.BadRequestException('Số người lớn (≥15 tuổi) phải từ 1 trở lên.');
        }
        if (numRooms < 1) {
            throw new common_1.BadRequestException('Số phòng phải từ 1 trở lên.');
        }
        if (numRooms > numAdults) {
            throw new common_1.BadRequestException('Số phòng không được vượt quá số người lớn (mỗi phòng cần tối thiểu 1 người lớn).');
        }
        if (sType !== 'daytime' && sType !== 'daily' && outDate < inDate) {
            throw new common_1.BadRequestException('Ngày trả phòng phải sau ngày nhận phòng.');
        }
        return this.basketService.getBaskets({
            apartmentId: apartment_id ? parseInt(apartment_id, 10) : undefined,
            checkIn: inDate,
            checkOut: outDate,
            stayType: sType,
            adults: numAdults,
            children: numChildren,
            rooms: numRooms,
            autoRooms: autoRoomsRaw === 'true',
            voucherCode: voucher_code,
            sort,
        });
    }
    async getRecommendations(apartment_id, check_in, check_out, stay_type, adults, children, rooms, voucher_code) {
        const numAdults = adults ? parseInt(adults, 10) : 1;
        const numRooms = rooms ? parseInt(rooms, 10) : 1;
        const numChildren = children ? parseInt(children, 10) : 0;
        const inDate = check_in || new Date().toISOString().split('T')[0];
        const outDate = check_out || inDate;
        const sType = stay_type || 'overnight';
        if (numAdults < 1) {
            throw new common_1.BadRequestException('Số người lớn (≥15 tuổi) phải từ 1 trở lên.');
        }
        if (numRooms < 1) {
            throw new common_1.BadRequestException('Số phòng phải từ 1 trở lên.');
        }
        if (numRooms > numAdults) {
            throw new common_1.BadRequestException('Số phòng không được vượt quá số người lớn (mỗi phòng cần tối thiểu 1 người lớn).');
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(inDate) || !/^\d{4}-\d{2}-\d{2}$/.test(outDate)) {
            throw new common_1.BadRequestException('Ngày lưu trú không hợp lệ.');
        }
        if (inDate < (0, bangkok_date_1.bangkokDateString)(new Date())) {
            throw new common_1.BadRequestException('Ngày nhận phòng không được ở quá khứ.');
        }
        if (sType !== 'daytime' && sType !== 'daily' && outDate < inDate) {
            throw new common_1.BadRequestException('Ngày trả phòng phải sau ngày nhận phòng.');
        }
        return this.recommendationService.getRecommendations({
            apartmentId: apartment_id ? parseInt(apartment_id, 10) : undefined,
            checkIn: inDate,
            checkOut: outDate,
            stayType: sType,
            adults: numAdults,
            children: numChildren,
            rooms: numRooms,
            voucherCode: voucher_code,
        });
    }
    async getRooms(apartment_id, min_price, max_price, status) {
        return this.roomsService.getRooms({
            apartment_id: apartment_id ? parseInt(apartment_id, 10) : undefined,
            min_price: min_price ? parseFloat(min_price) : undefined,
            max_price: max_price ? parseFloat(max_price) : undefined,
            status,
        });
    }
    async getRoomById(id) {
        return this.roomsService.getRoomById(id);
    }
    async getServices() {
        return this.roomsService.getServices();
    }
};
exports.RoomsController = RoomsController;
__decorate([
    (0, common_1.Get)('room-types/:id/variants'),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number]),
    __metadata("design:returntype", Promise)
], RoomsController.prototype, "roomTypeVariants", null);
__decorate([
    (0, common_1.Get)('room-types/:id/calendar'),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Query)('month')),
    __param(2, (0, common_1.Query)('nights')),
    __param(3, (0, common_1.Query)('rooms')),
    __param(4, (0, common_1.Query)('stay_type')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, String, String, String]),
    __metadata("design:returntype", Promise)
], RoomsController.prototype, "roomTypeCalendar", null);
__decorate([
    (0, common_1.Get)('room-types/:id/options'),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Query)('check_in')),
    __param(2, (0, common_1.Query)('check_out')),
    __param(3, (0, common_1.Query)('adults')),
    __param(4, (0, common_1.Query)('stay_type')),
    __param(5, (0, common_1.Query)('children')),
    __param(6, (0, common_1.Query)('rooms')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, String, String, String, String, String]),
    __metadata("design:returntype", Promise)
], RoomsController.prototype, "roomTypeOptions", null);
__decorate([
    (0, common_1.Get)('apartments'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], RoomsController.prototype, "getApartments", null);
__decorate([
    (0, common_1.Get)('amenities'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], RoomsController.prototype, "getAmenities", null);
__decorate([
    (0, common_1.Get)('rooms/baskets'),
    __param(0, (0, common_1.Query)('apartment_id')),
    __param(1, (0, common_1.Query)('check_in')),
    __param(2, (0, common_1.Query)('check_out')),
    __param(3, (0, common_1.Query)('stay_type')),
    __param(4, (0, common_1.Query)('adults')),
    __param(5, (0, common_1.Query)('children')),
    __param(6, (0, common_1.Query)('rooms')),
    __param(7, (0, common_1.Query)('voucher_code')),
    __param(8, (0, common_1.Query)('sort')),
    __param(9, (0, common_1.Query)('auto_rooms')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String, String, String, String, String, String, String, String]),
    __metadata("design:returntype", Promise)
], RoomsController.prototype, "getBaskets", null);
__decorate([
    (0, common_1.Get)('rooms/recommendations'),
    __param(0, (0, common_1.Query)('apartment_id')),
    __param(1, (0, common_1.Query)('check_in')),
    __param(2, (0, common_1.Query)('check_out')),
    __param(3, (0, common_1.Query)('stay_type')),
    __param(4, (0, common_1.Query)('adults')),
    __param(5, (0, common_1.Query)('children')),
    __param(6, (0, common_1.Query)('rooms')),
    __param(7, (0, common_1.Query)('voucher_code')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String, String, String, String, String, String]),
    __metadata("design:returntype", Promise)
], RoomsController.prototype, "getRecommendations", null);
__decorate([
    (0, common_1.Get)('rooms'),
    __param(0, (0, common_1.Query)('apartment_id')),
    __param(1, (0, common_1.Query)('min_price')),
    __param(2, (0, common_1.Query)('max_price')),
    __param(3, (0, common_1.Query)('status')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String, String]),
    __metadata("design:returntype", Promise)
], RoomsController.prototype, "getRooms", null);
__decorate([
    (0, common_1.Get)('rooms/:id'),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number]),
    __metadata("design:returntype", Promise)
], RoomsController.prototype, "getRoomById", null);
__decorate([
    (0, common_1.Get)('services'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], RoomsController.prototype, "getServices", null);
exports.RoomsController = RoomsController = __decorate([
    (0, common_1.Controller)(),
    __metadata("design:paramtypes", [rooms_service_1.RoomsService,
        recommendation_service_1.RecommendationService,
        basket_service_1.BasketService,
        availability_service_1.AvailabilityService,
        typeorm_1.DataSource,
        room_inventory_service_1.RoomInventoryService])
], RoomsController);
//# sourceMappingURL=rooms.controller.js.map