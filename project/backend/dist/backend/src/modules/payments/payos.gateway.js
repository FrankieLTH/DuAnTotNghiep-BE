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
exports.PayosGateway = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const PayOS = require("@payos/node");
let PayosGateway = class PayosGateway {
    constructor(config) {
        this.config = config;
    }
    client() {
        const keys = ['PAYOS_CLIENT_ID', 'PAYOS_API_KEY', 'PAYOS_CHECKSUM_KEY'].map(k => this.config.get(k));
        if (keys.some(k => !k))
            throw new common_1.ServiceUnavailableException('Chưa cấu hình cổng thanh toán PayOS. Vui lòng liên hệ homestay.');
        return new PayOS(keys[0], keys[1], keys[2]);
    }
    async bounded(request) {
        let timer;
        try {
            return await Promise.race([request, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), 15000); })]);
        }
        catch {
            throw new common_1.ServiceUnavailableException('Chưa kết nối được PayOS. Tiền chưa được xác nhận; vui lòng kiểm tra lại trạng thái trước khi thử lại.');
        }
        finally {
            clearTimeout(timer);
        }
    }
    create(data) { return this.bounded(this.client().createPaymentLink(data)); }
    get(orderCode) { return this.bounded(this.client().getPaymentLinkInformation(orderCode)); }
    verify(body) {
        if (!body?.signature || !body?.data)
            throw new common_1.BadRequestException('Thiếu chữ ký PayOS.');
        try {
            return this.client().verifyPaymentWebhookData(body);
        }
        catch {
            throw new common_1.BadRequestException('Chữ ký PayOS không hợp lệ.');
        }
    }
};
exports.PayosGateway = PayosGateway;
exports.PayosGateway = PayosGateway = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService])
], PayosGateway);
//# sourceMappingURL=payos.gateway.js.map