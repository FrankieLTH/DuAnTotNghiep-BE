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
Object.defineProperty(exports, "__esModule", { value: true });
exports.CustomerAccountService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("typeorm");
const user_entity_1 = require("../../entities/user.entity");
const booking_entity_1 = require("../../entities/booking.entity");
const enums_1 = require("../../../../shared/enums");
const bangkok_date_1 = require("../../common/utils/bangkok-date");
const customer_auth_service_1 = require("./customer-auth.service");
let CustomerAccountService = class CustomerAccountService {
    constructor(db, auth) {
        this.db = db;
        this.auth = auth;
    }
    async activateFromBooking(customerId, bookingId) {
        const result = await this.db.transaction(async (manager) => {
            const customer = await manager.getRepository(user_entity_1.Customer)
                .createQueryBuilder('c')
                .where('c.customer_id = :id', { id: customerId })
                .setLock('pessimistic_write')
                .getOne();
            if (!customer)
                throw new common_1.NotFoundException('Không tìm thấy tài khoản.');
            if (customer.is_blocked || customer.is_hidden)
                throw new common_1.ForbiddenException('Tài khoản không khả dụng.');
            if (customer.account_created_at)
                return { customer, activated: false };
            const booking = await manager.getRepository(booking_entity_1.Booking).findOne({
                where: { id: bookingId, customer_id: customerId },
                relations: ['guests'],
            });
            if (!booking)
                throw new common_1.NotFoundException('Không tìm thấy đơn đặt phòng.');
            const paid = await manager.getRepository(booking_entity_1.Payment)
                .createQueryBuilder('p')
                .where('p.booking_id = :id', { id: bookingId })
                .andWhere('p.payment_status = :status', { status: 'paid' })
                .getCount();
            if (!paid)
                throw new common_1.ConflictException('Đơn đặt phòng chưa được thanh toán. Vui lòng hoàn tất thanh toán trước khi tạo tài khoản.');
            const booker = booking.checkout_data?.booker || {};
            customer.full_name = String(booker.full_name || customer.full_name || '').trim() || customer.full_name;
            customer.phone = String(booker.phone || customer.phone || '').trim();
            const primary = booking.guests?.find(guest => guest.guest_type === enums_1.GuestType.PRIMARY);
            if (primary) {
                if (primary.date_of_birth)
                    customer.date_of_birth = (0, bangkok_date_1.bangkokDateString)(new Date(primary.date_of_birth));
                if (primary.doc_type === 'cccd' || primary.doc_type === 'passport')
                    customer.id_type = primary.doc_type;
                if (primary.doc_number)
                    customer.id_number = primary.doc_number;
            }
            const activatedAt = new Date();
            activatedAt.setMilliseconds(0);
            customer.account_created_at = activatedAt;
            customer.email_verified_at = activatedAt;
            await manager.getRepository(user_entity_1.Customer).save(customer);
            return { customer, activated: true };
        });
        const session = await this.auth.issueSession(result.customer, 'account');
        return { ...session, activated: result.activated };
    }
};
exports.CustomerAccountService = CustomerAccountService;
exports.CustomerAccountService = CustomerAccountService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeorm_1.DataSource, customer_auth_service_1.CustomerAuthService])
], CustomerAccountService);
//# sourceMappingURL=customer-account.service.js.map