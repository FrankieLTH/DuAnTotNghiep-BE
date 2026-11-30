"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var CustomerMailService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.CustomerMailService = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const nodemailer = __importStar(require("nodemailer"));
let CustomerMailService = CustomerMailService_1 = class CustomerMailService {
    constructor(config) {
        this.config = config;
        this.logger = new common_1.Logger(CustomerMailService_1.name);
    }
    async send(to, subject, text, html) {
        const host = this.config.get('SMTP_HOST', '127.0.0.1');
        const port = Number(this.config.get('SMTP_PORT', 1025));
        const secure = String(this.config.get('SMTP_SECURE', 'false')).toLowerCase() === 'true';
        const user = this.config.get('SMTP_USER');
        const pass = this.config.get('SMTP_PASS');
        this.logger.log(`[SMTP Mailer] Chuẩn bị gửi email tới: ${to} (Subject: ${subject})`);
        const otpMatch = text.match(/\b\d{6}\b/);
        if (otpMatch) {
            console.log('====================================================');
            console.log(`🔑 [OTP SYSTEM] MÃ XÁC THỰC GỬI TỚI ${to}: [ ${otpMatch[0]} ]`);
            console.log('====================================================');
        }
        if (!Number.isInteger(port) || port < 1 || port > 65535 || Boolean(user) !== Boolean(pass) ||
            (this.config.get('NODE_ENV') === 'production' && (!user || !pass))) {
            this.logger.warn(`[SMTP Mailer] Cấu hình SMTP chưa hoàn chỉnh. Bỏ qua gửi mạng.`);
            return false;
        }
        const transport = nodemailer.createTransport({
            host,
            port,
            secure,
            requireTLS: !secure && Boolean(user),
            auth: user ? { user, pass } : undefined,
            connectionTimeout: 4000,
            socketTimeout: 6000,
        });
        try {
            const fromName = 'Đồi Bông Gòn Homestay';
            const fromAddress = user || 'no-reply@homestay.local';
            const info = await transport.sendMail({
                from: `"${fromName}" <${fromAddress}>`,
                to,
                subject,
                text,
                html,
            });
            if (info.rejected?.length || (info.accepted && !info.accepted.length)) {
                throw new Error('SMTP rejected recipient');
            }
            this.logger.log(`[SMTP Mailer] Gửi email thành công tới ${to}`);
            return true;
        }
        catch (err) {
            this.logger.warn(`[SMTP Mailer] Không thể gửi email tới ${to} qua SMTP (${err.message}). Đã kích hoạt cơ chế fallback.`);
            return false;
        }
        finally {
            try {
                transport.close();
            }
            catch { }
        }
    }
};
exports.CustomerMailService = CustomerMailService;
exports.CustomerMailService = CustomerMailService = CustomerMailService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService])
], CustomerMailService);
//# sourceMappingURL=customer-mail.service.js.map