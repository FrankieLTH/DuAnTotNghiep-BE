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
var BasketService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.BasketService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("typeorm");
const event_emitter_1 = require("@nestjs/event-emitter");
const availability_service_1 = require("./availability.service");
const index_1 = require("../../../../shared/index");
let BasketService = BasketService_1 = class BasketService {
    constructor(dataSource, availabilityService) {
        this.dataSource = dataSource;
        this.availabilityService = availabilityService;
        this.logger = new common_1.Logger(BasketService_1.name);
        this.cache = new Map();
    }
    invalidateCache() {
        this.cache.clear();
        this.logger.log('Basket cache invalidated');
    }
    async getBaskets(criteria) {
        const cacheKey = [
            criteria.apartmentId || 'all',
            criteria.checkIn,
            criteria.checkOut,
            criteria.stayType,
            criteria.adults,
            criteria.children,
            criteria.rooms,
            criteria.autoRooms ? 'auto' : 'fixed',
            criteria.voucherCode || '',
            criteria.sort || 'default',
        ].join('_');
        const now = Date.now();
        const cached = this.cache.get(cacheKey);
        const availableTypes = await this.availabilityService.getAvailableRoomTypes(criteria);
        let voucherRule = null;
        if (criteria.voucherCode && criteria.voucherCode.trim().length > 0) {
            voucherRule = await this.findVoucher(criteria.voucherCode.trim());
        }
        let baskets;
        if (criteria.autoRooms) {
            const flexible = [];
            const maxRooms = Math.min(10, criteria.adults);
            for (let roomCount = 1; roomCount <= maxRooms; roomCount++) {
                flexible.push(...(0, index_1.buildBaskets)({ ...criteria, rooms: roomCount }, availableTypes, index_1.DEFAULT_BASKET_CONFIG, voucherRule));
            }
            if (flexible.length === 0) {
                const widerFit = { ...index_1.DEFAULT_BASKET_CONFIG, maxSpare: 6 };
                for (let roomCount = 1; roomCount <= maxRooms; roomCount++) {
                    flexible.push(...(0, index_1.buildBaskets)({ ...criteria, rooms: roomCount }, availableTypes, widerFit, voucherRule));
                }
            }
            const unique = new Map();
            for (const basket of flexible) {
                const key = `${basket.apartmentId || 0}|${basket.items.map(item => `${item.variantKey || item.roomTypeId}x${item.quantity}`).sort().join('|')}`;
                if (!unique.has(key))
                    unique.set(key, { ...basket, id: `basket_auto_${unique.size + 1}` });
            }
            baskets = [...unique.values()];
            baskets.sort((a, b) => {
                if (criteria.sort === 'price_asc')
                    return a.totalPrice - b.totalPrice;
                if (criteria.sort === 'price_desc')
                    return b.totalPrice - a.totalPrice;
                if (a.spare !== b.spare)
                    return a.spare - b.spare;
                if (a.totalRooms !== b.totalRooms)
                    return a.totalRooms - b.totalRooms;
                return a.totalPrice - b.totalPrice;
            });
            baskets = baskets.slice(0, index_1.DEFAULT_BASKET_CONFIG.maxBaskets);
        }
        else {
            baskets = (0, index_1.buildBaskets)(criteria, availableTypes, index_1.DEFAULT_BASKET_CONFIG, voucherRule);
        }
        if (baskets.length === 0 && !criteria.autoRooms) {
            baskets = (0, index_1.fallbackBaskets)(criteria, availableTypes, index_1.DEFAULT_BASKET_CONFIG, voucherRule);
        }
        if (criteria.sort === 'price_asc') {
            baskets.sort((a, b) => a.totalPrice - b.totalPrice);
        }
        else if (criteria.sort === 'price_desc') {
            baskets.sort((a, b) => b.totalPrice - a.totalPrice);
        }
        return baskets;
    }
    async findVoucher(code) {
        try {
            const rows = await this.dataSource.query(`SELECT code, discount_type, discount_value, max_discount_amount, min_order_value
         FROM vouchers
         WHERE UPPER(code) = UPPER(?) AND is_active = 1
           AND (valid_to IS NULL OR valid_to >= CURDATE())
         LIMIT 1`, [code]);
            if (rows && rows.length > 0) {
                return {
                    code: rows[0].code,
                    discount_type: rows[0].discount_type,
                    discount_value: Number(rows[0].discount_value),
                    max_discount_amount: rows[0].max_discount_amount ? Number(rows[0].max_discount_amount) : undefined,
                    min_order_value: rows[0].min_order_value ? Number(rows[0].min_order_value) : undefined,
                };
            }
        }
        catch (err) {
            this.logger.warn(`Lỗi tra cứu voucher: ${err}`);
        }
        return null;
    }
};
exports.BasketService = BasketService;
__decorate([
    (0, event_emitter_1.OnEvent)('booking.*'),
    (0, event_emitter_1.OnEvent)('room.*'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], BasketService.prototype, "invalidateCache", null);
exports.BasketService = BasketService = BasketService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeorm_1.DataSource,
        availability_service_1.AvailabilityService])
], BasketService);
//# sourceMappingURL=basket.service.js.map