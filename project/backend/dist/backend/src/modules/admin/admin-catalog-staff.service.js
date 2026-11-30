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
var AdminCatalogStaffService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminCatalogStaffService = void 0;
const common_1 = require("@nestjs/common");
const bcrypt = __importStar(require("bcrypt"));
const crypto_1 = require("crypto");
const typeorm_1 = require("typeorm");
const audit_log_service_1 = require("./audit-log.service");
let AdminCatalogStaffService = AdminCatalogStaffService_1 = class AdminCatalogStaffService {
    constructor(dataSource, auditLogService) {
        this.dataSource = dataSource;
        this.auditLogService = auditLogService;
        this.logger = new common_1.Logger(AdminCatalogStaffService_1.name);
    }
    async getRoomTypes() {
        return await this.dataSource.query(`SELECT * FROM room_types ORDER BY id ASC`);
    }
    async saveRoomType(data, actor) {
        if (data.id) {
            await this.dataSource.query(`UPDATE room_types SET name = ?, max_occupancy = ?, base_price = ?, bed_config = ? WHERE id = ?`, [data.name, data.max_occupancy, data.base_price, data.bed_config, data.id]);
            await this.auditLogService.log({
                actor,
                action: 'UPDATE_ROOM_TYPE',
                entity_type: 'room_types',
                entity_id: data.id,
                new_value: data,
            });
            return { success: true, id: data.id };
        }
        else {
            const res = await this.dataSource.query(`INSERT INTO room_types (name, max_occupancy, base_price, bed_config) VALUES (?, ?, ?, ?)`, [data.name, data.max_occupancy, data.base_price, data.bed_config]);
            await this.auditLogService.log({
                actor,
                action: 'CREATE_ROOM_TYPE',
                entity_type: 'room_types',
                entity_id: res.insertId,
                new_value: data,
            });
            return { success: true, id: res.insertId };
        }
    }
    async getPrices() {
        return await this.dataSource.query(`SELECT * FROM price ORDER BY id DESC LIMIT 100`);
    }
    async savePrice(data, actor) {
        if (data.id) {
            await this.dataSource.query(`UPDATE price SET price_type = ?, amount = ?, price_modifier_type = ?, valid_from = ?, valid_to = ?, is_active = ? WHERE id = ?`, [data.price_type, data.amount, data.price_modifier_type, data.valid_from, data.valid_to, data.is_active ? 1 : 0, data.id]);
            await this.auditLogService.log({
                actor,
                action: 'UPDATE_PRICE_RULE',
                entity_type: 'price',
                entity_id: data.id,
                new_value: data,
            });
            return { success: true, id: data.id };
        }
        else {
            const res = await this.dataSource.query(`INSERT INTO price (price_type, amount, price_modifier_type, valid_from, valid_to, is_active) VALUES (?, ?, ?, ?, ?, ?)`, [data.price_type, data.amount, data.price_modifier_type, data.valid_from, data.valid_to, data.is_active !== false ? 1 : 0]);
            await this.auditLogService.log({
                actor,
                action: 'CREATE_PRICE_RULE',
                entity_type: 'price',
                entity_id: res.insertId,
                new_value: data,
            });
            return { success: true, id: res.insertId };
        }
    }
    async getExtraFees() {
        return await this.dataSource.query(`SELECT * FROM extra_fee ORDER BY extra_fee_id DESC LIMIT 100`);
    }
    async saveExtraFee(data, actor) {
        if (data.extra_fee_id) {
            await this.dataSource.query(`UPDATE extra_fee SET name = ?, type = ?, percent = ?, status = ?, days_of_week = ? WHERE extra_fee_id = ?`, [data.name, data.type, data.percent, data.status, data.days_of_week, data.extra_fee_id]);
            await this.auditLogService.log({
                actor,
                action: 'UPDATE_EXTRA_FEE',
                entity_type: 'extra_fee',
                entity_id: data.extra_fee_id,
                new_value: data,
            });
            return { success: true, extra_fee_id: data.extra_fee_id };
        }
        else {
            const res = await this.dataSource.query(`INSERT INTO extra_fee (name, type, percent, status, days_of_week) VALUES (?, ?, ?, ?, ?)`, [data.name, data.type, data.percent, data.status || 'active', data.days_of_week]);
            await this.auditLogService.log({
                actor,
                action: 'CREATE_EXTRA_FEE',
                entity_type: 'extra_fee',
                entity_id: res.insertId,
                new_value: data,
            });
            return { success: true, extra_fee_id: res.insertId };
        }
    }
    async getVouchers() {
        return await this.dataSource.query(`
      SELECT id, code, title, discount_type, discount_value, max_discount_amount,
             min_order_value, usage_limit, used_count, start_date, end_date, is_active
        FROM vouchers
       ORDER BY id DESC
       LIMIT 100
    `);
    }
    async saveVoucher(data, actor) {
        const payload = [
            String(data.code || '').trim().toUpperCase(),
            String(data.title || '').trim(),
            data.discount_type === 'percent' ? 'percentage' : data.discount_type,
            Number(data.discount_value || 0),
            data.max_discount_amount == null ? null : Number(data.max_discount_amount),
            data.min_order_value == null ? null : Number(data.min_order_value),
            data.usage_limit == null ? null : Number(data.usage_limit),
            data.start_date || null,
            data.end_date || null,
            data.is_active !== false ? 1 : 0,
        ];
        if (!payload[0] || !payload[1]) {
            throw new common_1.BadRequestException('Mã voucher và tên chương trình không được để trống.');
        }
        if (data.id) {
            const [old] = await this.dataSource.query('SELECT * FROM vouchers WHERE id = ?', [data.id]);
            if (!old)
                throw new common_1.NotFoundException('Không tìm thấy voucher.');
            await this.dataSource.query(`UPDATE vouchers
            SET code = ?, title = ?, discount_type = ?, discount_value = ?,
                max_discount_amount = ?, min_order_value = ?, usage_limit = ?,
                start_date = ?, end_date = ?, is_active = ?
          WHERE id = ?`, [...payload, data.id]);
            await this.auditLogService.log({
                actor,
                action: 'UPDATE_VOUCHER',
                entity_type: 'vouchers',
                entity_id: data.id,
                old_value: old,
                new_value: data,
            });
            return { success: true, id: data.id };
        }
        const [duplicate] = await this.dataSource.query('SELECT id FROM vouchers WHERE code = ? LIMIT 1', [payload[0]]);
        if (duplicate)
            throw new common_1.ConflictException('Mã voucher đã tồn tại.');
        const res = await this.dataSource.query(`INSERT INTO vouchers
        (code, title, discount_type, discount_value, max_discount_amount,
         min_order_value, usage_limit, start_date, end_date, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, payload);
        await this.auditLogService.log({
            actor,
            action: 'CREATE_VOUCHER',
            entity_type: 'vouchers',
            entity_id: res.insertId,
            new_value: data,
        });
        return { success: true, id: res.insertId };
    }
    async getServices() {
        return await this.dataSource.query(`SELECT * FROM services ORDER BY services_id DESC LIMIT 100`);
    }
    async saveService(data, actor) {
        if (data.services_id) {
            await this.dataSource.query(`UPDATE services SET name = ?, price = ?, description = ?, is_active = ? WHERE services_id = ?`, [data.name, data.price, data.description, data.is_active ? 1 : 0, data.services_id]);
            await this.auditLogService.log({
                actor,
                action: 'UPDATE_SERVICE',
                entity_type: 'services',
                entity_id: data.services_id,
                new_value: data,
            });
            return { success: true, services_id: data.services_id };
        }
        else {
            const res = await this.dataSource.query(`INSERT INTO services (name, price, description, is_active) VALUES (?, ?, ?, ?)`, [data.name, data.price, data.description, data.is_active !== false ? 1 : 0]);
            await this.auditLogService.log({
                actor,
                action: 'CREATE_SERVICE',
                entity_type: 'services',
                entity_id: res.insertId,
                new_value: data,
            });
            return { success: true, services_id: res.insertId };
        }
    }
    async getStaffList() {
        return await this.dataSource.query(`
      SELECT s.staff_id, s.full_name, s.email, s.phone, s.role_id,
             s.apartment_id, s.is_blocked, s.created_at,
             r.role_name, a.name AS apartment_name
        FROM STAFF s
        LEFT JOIN ROLES r ON s.role_id = r.id
        LEFT JOIN apartments a ON a.id = s.apartment_id
       ORDER BY s.staff_id ASC
    `);
    }
    generateTemporaryPassword() {
        return `DBG@${(0, crypto_1.randomInt)(100000, 1000000)}`;
    }
    normalizeStaffRole(roleId, role) {
        if (role === 'admin' || Number(roleId) === 1)
            return 1;
        return 2;
    }
    async createStaff(data, actor) {
        const email = String(data.email || '').trim().toLowerCase();
        const fullName = String(data.full_name || data.name || '').trim();
        const phone = String(data.phone || '').trim();
        const roleId = this.normalizeStaffRole(data.role_id, data.role);
        const apartmentId = roleId === 1 ? null : Number(data.apartment_id || data.branchId || 0) || null;
        if (!email || !fullName)
            throw new common_1.BadRequestException('Họ tên và email nhân viên không được để trống.');
        if (roleId === 2 && !apartmentId)
            throw new common_1.BadRequestException('Quản lý phải được gán chi nhánh.');
        const [duplicate] = await this.dataSource.query('SELECT staff_id FROM STAFF WHERE LOWER(email) = ? LIMIT 1', [email]);
        if (duplicate)
            throw new common_1.ConflictException('Email nhân viên đã tồn tại.');
        const temporaryPassword = this.generateTemporaryPassword();
        const passwordHash = await bcrypt.hash(temporaryPassword, 12);
        const res = await this.dataSource.query(`INSERT INTO STAFF (role_id, apartment_id, full_name, email, phone, password_hash, is_blocked, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, NOW(), NOW())`, [roleId, apartmentId, fullName, email, phone || null, passwordHash]);
        await this.auditLogService.log({
            actor,
            action: 'CREATE_STAFF',
            entity_type: 'STAFF',
            entity_id: res.insertId,
            new_value: { full_name: fullName, email, phone, role_id: roleId, apartment_id: apartmentId },
        });
        return { success: true, staff_id: res.insertId, temporary_password: temporaryPassword };
    }
    async updateStaffProfile(staffId, data, actor) {
        const [target] = await this.dataSource.query('SELECT * FROM STAFF WHERE staff_id = ?', [staffId]);
        if (!target)
            throw new common_1.NotFoundException(`Không tìm thấy nhân viên #${staffId}`);
        const email = String(data.email || '').trim().toLowerCase();
        const fullName = String(data.full_name || data.name || '').trim();
        if (!email || !fullName)
            throw new common_1.BadRequestException('Họ tên và email nhân viên không được để trống.');
        const roleId = this.normalizeStaffRole(data.role_id, data.role);
        const apartmentId = roleId === 1 ? null : Number(data.apartment_id || data.branchId || 0) || null;
        if (roleId === 2 && !apartmentId)
            throw new common_1.BadRequestException('Quản lý phải được gán chi nhánh.');
        const [duplicate] = await this.dataSource.query('SELECT staff_id FROM STAFF WHERE LOWER(email) = ? AND staff_id <> ? LIMIT 1', [email, staffId]);
        if (duplicate)
            throw new common_1.ConflictException('Email nhân viên đã tồn tại.');
        await this.dataSource.query(`UPDATE STAFF
          SET full_name = ?, email = ?, phone = ?, role_id = ?, apartment_id = ?, updated_at = NOW()
        WHERE staff_id = ?`, [fullName, email, String(data.phone || '').trim() || null, roleId, apartmentId, staffId]);
        await this.auditLogService.log({
            actor,
            action: 'UPDATE_STAFF_PROFILE',
            entity_type: 'STAFF',
            entity_id: staffId,
            old_value: target,
            new_value: { full_name: fullName, email, phone: data.phone, role_id: roleId, apartment_id: apartmentId },
        });
        return { success: true, staff_id: staffId };
    }
    async resetStaffPassword(staffId, actor) {
        const [target] = await this.dataSource.query('SELECT staff_id, email FROM STAFF WHERE staff_id = ?', [staffId]);
        if (!target)
            throw new common_1.NotFoundException(`Không tìm thấy nhân viên #${staffId}`);
        const temporaryPassword = this.generateTemporaryPassword();
        const passwordHash = await bcrypt.hash(temporaryPassword, 12);
        await this.dataSource.query('UPDATE STAFF SET password_hash = ?, updated_at = NOW() WHERE staff_id = ?', [passwordHash, staffId]);
        await this.auditLogService.log({
            actor,
            action: 'RESET_STAFF_PASSWORD',
            entity_type: 'STAFF',
            entity_id: staffId,
            new_value: { email: target.email, password_reset: true },
        });
        return { success: true, staff_id: staffId, temporary_password: temporaryPassword };
    }
    async updateStaffRoleOrBlock(staffId, data, callerRole, actor) {
        if (callerRole !== 'admin') {
            throw new common_1.ForbiddenException('Chỉ tài khoản Quản trị viên (Admin) mới có quyền quản lý nhân viên và phân quyền.');
        }
        const [targetStaff] = await this.dataSource.query(`SELECT s.*, r.role_name FROM STAFF s LEFT JOIN ROLES r ON s.role_id = r.id WHERE s.staff_id = ?`, [staffId]);
        if (!targetStaff) {
            throw new common_1.NotFoundException(`Không tìm thấy nhân viên #${staffId}`);
        }
        const isTargetAdmin = targetStaff.role_name === 'admin' || targetStaff.role_id === 1;
        const willBeDemotedOrBlocked = (data.role_id && data.role_id !== 1) || data.is_blocked === true;
        if (isTargetAdmin && willBeDemotedOrBlocked) {
            const [activeAdminsCount] = await this.dataSource.query(`
        SELECT COUNT(*) AS count 
        FROM STAFF s
        LEFT JOIN ROLES r ON s.role_id = r.id
        WHERE (s.role_id = 1 OR r.role_name = 'admin')
          AND (s.is_blocked = 0 OR s.is_blocked IS NULL)
          AND s.staff_id != ?
      `, [staffId]);
            if (Number(activeAdminsCount?.count || 0) < 1) {
                throw new common_1.BadRequestException('Không thể hạ quyền hoặc chặn nhân viên này. Hệ thống bắt buộc phải duy trì ít nhất 1 Quản trị viên (Admin) hoạt động.');
            }
        }
        const updates = [];
        const params = [];
        if (data.role_id !== undefined) {
            updates.push('role_id = ?');
            params.push(data.role_id);
        }
        if (data.is_blocked !== undefined) {
            updates.push('is_blocked = ?');
            params.push(data.is_blocked ? 1 : 0);
        }
        if (updates.length > 0) {
            params.push(staffId);
            await this.dataSource.query(`UPDATE STAFF SET ${updates.join(', ')} WHERE staff_id = ?`, params);
        }
        await this.auditLogService.log({
            actor,
            action: 'UPDATE_STAFF_PERMISSIONS',
            entity_type: 'STAFF',
            entity_id: staffId,
            old_value: { role_id: targetStaff.role_id, is_blocked: targetStaff.is_blocked },
            new_value: data,
        });
        return { success: true, message: `Đã cập nhật nhân viên #${staffId} thành công.` };
    }
};
exports.AdminCatalogStaffService = AdminCatalogStaffService;
exports.AdminCatalogStaffService = AdminCatalogStaffService = AdminCatalogStaffService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeorm_1.DataSource,
        audit_log_service_1.AuditLogService])
], AdminCatalogStaffService);
//# sourceMappingURL=admin-catalog-staff.service.js.map