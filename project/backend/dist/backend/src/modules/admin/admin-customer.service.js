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
var AdminCustomerService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminCustomerService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("typeorm");
const audit_log_service_1 = require("./audit-log.service");
const bangkok_date_1 = require("../../common/utils/bangkok-date");
const ACCOUNT_TYPE_SQL = `CASE WHEN c.account_created_at IS NOT NULL AND c.email_verified_at IS NOT NULL THEN 'REGISTERED' ELSE 'GUEST_UNACTIVATED' END`;
const dateOnly = (value) => value ? (0, bangkok_date_1.bangkokDateString)(new Date(value)) : null;
let AdminCustomerService = AdminCustomerService_1 = class AdminCustomerService {
    constructor(dataSource, auditLogService) {
        this.dataSource = dataSource;
        this.auditLogService = auditLogService;
        this.logger = new common_1.Logger(AdminCustomerService_1.name);
    }
    async getCustomers(query) {
        const page = Math.max(1, Number(query.page || 1));
        const limit = Math.max(1, Math.min(100, Number(query.limit || 10)));
        const offset = (page - 1) * limit;
        let whereSql = 'WHERE 1=1';
        const params = [];
        if (query.search && query.search.trim()) {
            whereSql += ` AND (c.email LIKE ? OR c.phone LIKE ? OR c.full_name LIKE ?)`;
            const s = `%${query.search.trim()}%`;
            params.push(s, s, s);
        }
        if (query.status === 'active') {
            whereSql += ` AND c.is_hidden = 0 AND c.is_blocked = 0`;
        }
        else if (query.status === 'hidden') {
            whereSql += ` AND c.is_hidden = 1`;
        }
        else if (query.status === 'blocked') {
            whereSql += ` AND c.is_blocked = 1`;
        }
        const [countRow] = await this.dataSource.query(`SELECT COUNT(DISTINCT c.customer_id) AS total FROM CUSTOMER c ${whereSql}`, params);
        const total = Number(countRow?.total || 0);
        const dataSql = `
      SELECT 
        c.customer_id AS id,
        c.full_name,
        c.email,
        c.phone,
        c.date_of_birth,
        c.id_type,
        c.id_number,
        c.account_created_at,
        c.email_verified_at,
        ${ACCOUNT_TYPE_SQL} AS account_type,
        c.is_blocked,
        c.is_hidden,
        c.created_at,
        c.updated_at,
        COUNT(b.id) AS total_bookings_count
      FROM CUSTOMER c
      LEFT JOIN BOOKINGS b ON b.customer_id = c.customer_id
      ${whereSql}
      GROUP BY c.customer_id
      ORDER BY c.created_at DESC
      LIMIT ? OFFSET ?
    `;
        const rows = await this.dataSource.query(dataSql, [...params, limit, offset]);
        return {
            items: rows.map((r) => ({
                id: r.id,
                full_name: r.full_name,
                email: r.email,
                phone: r.phone,
                date_of_birth: dateOnly(r.date_of_birth),
                id_type: r.id_type || null,
                id_number: r.id_number || null,
                account_type: r.account_type,
                account_created_at: r.account_created_at,
                email_verified_at: r.email_verified_at,
                is_blocked: Boolean(r.is_blocked),
                is_hidden: Boolean(r.is_hidden),
                created_at: r.created_at,
                updated_at: r.updated_at,
                total_bookings_count: Number(r.total_bookings_count || 0),
            })),
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit) || 1,
        };
    }
    async getCustomerById(customerId) {
        const [customer] = await this.dataSource.query(`SELECT c.customer_id AS id, c.full_name, c.email, c.phone, c.is_blocked, c.is_hidden,
              c.date_of_birth, c.id_type, c.id_number,
              c.created_at, c.updated_at, c.account_created_at, c.email_verified_at,
              ${ACCOUNT_TYPE_SQL} AS account_type
       FROM CUSTOMER c WHERE c.customer_id = ?`, [customerId]);
        if (!customer) {
            throw new common_1.NotFoundException(`Không tìm thấy khách hàng #${customerId}`);
        }
        return {
            ...customer,
            date_of_birth: dateOnly(customer.date_of_birth),
            is_blocked: Boolean(customer.is_blocked),
            is_hidden: Boolean(customer.is_hidden),
        };
    }
    async createCustomer(dto, actor) {
        if (!dto.full_name || !dto.full_name.trim()) {
            throw new common_1.BadRequestException('Họ tên khách hàng là bắt buộc.');
        }
        if (!dto.email || !dto.email.trim()) {
            throw new common_1.BadRequestException('Email khách hàng là bắt buộc.');
        }
        const emailClean = dto.email.trim().toLowerCase();
        const [existing] = await this.dataSource.query(`SELECT customer_id FROM CUSTOMER WHERE LOWER(email) = ?`, [emailClean]);
        if (existing) {
            throw new common_1.BadRequestException(`Email "${dto.email}" đã tồn tại trong danh sách khách hàng.`);
        }
        const res = await this.dataSource.query(`INSERT INTO CUSTOMER (full_name, email, phone, is_blocked, is_hidden, created_at, updated_at)
       VALUES (?, ?, ?, 0, 0, NOW(), NOW())`, [dto.full_name.trim(), emailClean, dto.phone ? dto.phone.trim() : null]);
        const newId = res.insertId;
        await this.auditLogService.log({
            actor,
            action: 'CREATE_CUSTOMER',
            entity_type: 'CUSTOMER',
            entity_id: newId,
            new_value: { id: newId, ...dto, email: emailClean },
        });
        return { success: true, id: newId, message: 'Thêm khách hàng thành công.' };
    }
    async updateCustomer(customerId, dto, actor) {
        const [customer] = await this.dataSource.query(`SELECT customer_id AS id, full_name, email, phone, date_of_birth, id_type, id_number,
              is_blocked, is_hidden, account_created_at, email_verified_at
         FROM CUSTOMER WHERE customer_id = ?`, [customerId]);
        if (!customer) {
            throw new common_1.NotFoundException(`Không tìm thấy khách hàng #${customerId}`);
        }
        const fullName = dto.full_name !== undefined ? String(dto.full_name).trim() : customer.full_name;
        if (!fullName)
            throw new common_1.BadRequestException('Họ tên khách hàng là bắt buộc.');
        const emailClean = dto.email ? String(dto.email).trim().toLowerCase() : customer.email;
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailClean)) {
            throw new common_1.BadRequestException('Email khách hàng không đúng định dạng.');
        }
        if (dto.email && emailClean !== customer.email) {
            const [duplicate] = await this.dataSource.query(`SELECT customer_id FROM CUSTOMER WHERE LOWER(email) = ? AND customer_id != ?`, [emailClean, customerId]);
            if (duplicate) {
                throw new common_1.BadRequestException(`Email "${dto.email}" đã được sử dụng bởi khách hàng khác.`);
            }
        }
        const phone = dto.phone !== undefined ? (String(dto.phone).trim() || null) : customer.phone;
        if (phone && !/^(?:0|\+84)\d{9}$/.test(phone.replace(/[\s.-]/g, ''))) {
            throw new common_1.BadRequestException('Số điện thoại phải bắt đầu bằng 0 hoặc +84 và có 10 chữ số.');
        }
        let dateOfBirth = customer.date_of_birth ? String(customer.date_of_birth).slice(0, 10) : null;
        if (dto.date_of_birth !== undefined) {
            dateOfBirth = dto.date_of_birth ? String(dto.date_of_birth).trim() : null;
            if (dateOfBirth) {
                if (!(0, bangkok_date_1.isBangkokDateOnly)(dateOfBirth))
                    throw new common_1.BadRequestException('Ngày sinh không hợp lệ.');
                if (dateOfBirth > (0, bangkok_date_1.bangkokDateString)(new Date()))
                    throw new common_1.BadRequestException('Ngày sinh không thể ở tương lai.');
            }
        }
        let idType = customer.id_type || null;
        let idNumber = customer.id_number || null;
        if (dto.id_type !== undefined || dto.id_number !== undefined) {
            idType = dto.id_type || null;
            idNumber = dto.id_number ? String(dto.id_number).trim() : null;
            if (!!idType !== !!idNumber) {
                throw new common_1.BadRequestException('Vui lòng nhập đủ loại và số giấy tờ, hoặc để trống cả hai.');
            }
            if (idType === 'cccd' && idNumber && !/^(?:\d{9}|\d{12})$/.test(idNumber)) {
                throw new common_1.BadRequestException('Số CCCD phải gồm 9 hoặc 12 chữ số.');
            }
            if (idType === 'passport' && idNumber && !/^[A-Za-z0-9]{6,15}$/.test(idNumber)) {
                throw new common_1.BadRequestException('Số hộ chiếu phải gồm 6–15 chữ cái hoặc chữ số.');
            }
        }
        const updated = {
            full_name: fullName,
            email: emailClean,
            phone,
            date_of_birth: dateOfBirth,
            id_type: idType,
            id_number: idNumber,
        };
        await this.dataSource.query(`UPDATE CUSTOMER
          SET full_name = ?, email = ?, phone = ?, date_of_birth = ?, id_type = ?, id_number = ?, updated_at = NOW()
        WHERE customer_id = ?`, [updated.full_name, updated.email, updated.phone, updated.date_of_birth, updated.id_type, updated.id_number, customerId]);
        await this.auditLogService.log({
            actor,
            action: 'UPDATE_CUSTOMER',
            entity_type: 'CUSTOMER',
            entity_id: customerId,
            old_value: customer,
            new_value: updated,
        });
        return { success: true, message: 'Cập nhật thông tin khách hàng thành công.' };
    }
    async toggleHideCustomer(customerId, isHidden, actor) {
        const [customer] = await this.dataSource.query(`SELECT customer_id, full_name, is_hidden FROM CUSTOMER WHERE customer_id = ?`, [customerId]);
        if (!customer) {
            throw new common_1.NotFoundException(`Không tìm thấy khách hàng #${customerId}`);
        }
        await this.dataSource.query(`UPDATE CUSTOMER SET is_hidden = ?, updated_at = NOW() WHERE customer_id = ?`, [isHidden ? 1 : 0, customerId]);
        await this.auditLogService.log({
            actor,
            action: isHidden ? 'HIDE_CUSTOMER' : 'UNHIDE_CUSTOMER',
            entity_type: 'CUSTOMER',
            entity_id: customerId,
            old_value: { is_hidden: customer.is_hidden },
            new_value: { is_hidden: isHidden ? 1 : 0 },
        });
        return {
            success: true,
            message: `Đã ${isHidden ? 'ẩn' : 'mở hiển thị'} khách hàng "${customer.full_name}".`,
        };
    }
    async toggleBlockCustomer(customerId, isBlocked, reason, actor) {
        const [customer] = await this.dataSource.query(`SELECT customer_id, full_name, is_blocked FROM CUSTOMER WHERE customer_id = ?`, [customerId]);
        if (!customer) {
            throw new common_1.NotFoundException(`Không tìm thấy khách hàng #${customerId}`);
        }
        await this.dataSource.query(`UPDATE CUSTOMER SET is_blocked = ?, updated_at = NOW() WHERE customer_id = ?`, [isBlocked ? 1 : 0, customerId]);
        await this.auditLogService.log({
            actor,
            action: isBlocked ? 'BLOCK_CUSTOMER' : 'UNBLOCK_CUSTOMER',
            entity_type: 'CUSTOMER',
            entity_id: customerId,
            old_value: { is_blocked: customer.is_blocked },
            new_value: { is_blocked: isBlocked ? 1 : 0, reason },
        });
        return {
            success: true,
            message: `Đã ${isBlocked ? 'khóa chặn' : 'mở khóa'} khách hàng "${customer.full_name}".`,
        };
    }
    async getCustomerBookingHistory(customerId, staff) {
        const [customer] = await this.dataSource.query(`SELECT customer_id AS id, full_name, email, phone, date_of_birth, id_type, id_number,
              is_blocked, is_hidden, account_created_at, email_verified_at,
              ${ACCOUNT_TYPE_SQL} AS account_type
         FROM CUSTOMER c WHERE c.customer_id = ?`, [customerId]);
        if (!customer) {
            throw new common_1.NotFoundException(`Không tìm thấy khách hàng #${customerId}`);
        }
        let sql = `
      SELECT 
        b.id,
        b.booking_code,
        b.apartment_id,
        a.name AS apartment_name,
        b.booking_type,
        b.booking_status,
        b.booked_start_time,
        b.booked_end_time,
        b.total_price AS total_amount,
        b.created_at,
        GROUP_CONCAT(DISTINCT rt.name SEPARATOR ', ') AS room_type_names,
        GROUP_CONCAT(DISTINCT r.room_number SEPARATOR ', ') AS room_numbers
      FROM BOOKINGS b
      LEFT JOIN APARTMENT a ON a.id = b.apartment_id
      LEFT JOIN Booking_rooms br ON br.bookings_id = b.id
      LEFT JOIN room_types rt ON rt.id = br.room_types_id
      LEFT JOIN ROOMS r ON r.room_id = br.room_id
      WHERE (b.customer_id = ? OR b.lock_email = ?)
    `;
        const params = [customerId, customer.email];
        if (staff.role === 'manager') {
            sql += ` AND b.apartment_id = ?`;
            params.push(staff.apartmentId || 1);
        }
        sql += ` GROUP BY b.id ORDER BY b.created_at DESC`;
        const bookings = await this.dataSource.query(sql, params);
        return {
            customer: { ...customer, date_of_birth: dateOnly(customer.date_of_birth) },
            bookings: bookings.map((b) => ({
                id: b.id,
                booking_code: b.booking_code,
                apartment_id: b.apartment_id,
                apartment_name: b.apartment_name,
                room_type_name: b.room_type_names || '—',
                room_number: b.room_numbers || 'Chưa gán',
                booking_type: b.booking_type,
                booking_status: b.booking_status,
                check_in: b.booked_start_time,
                check_out: b.booked_end_time,
                total_amount: Number(b.total_amount || 0),
                created_at: b.created_at,
            })),
        };
    }
    async mergeDuplicateAccounts(masterId, duplicateId, actor) {
        const [master] = await this.dataSource.query(`SELECT customer_id AS id, full_name FROM CUSTOMER WHERE customer_id = ?`, [masterId]);
        if (!master)
            throw new common_1.NotFoundException(`Không tìm thấy tài khoản chủ #${masterId}`);
        await this.dataSource.query(`UPDATE BOOKINGS SET customer_id = ? WHERE customer_id = ?`, [masterId, duplicateId]);
        await this.dataSource.query(`UPDATE CUSTOMER SET is_hidden = 1, updated_at = NOW() WHERE customer_id = ?`, [duplicateId]);
        await this.auditLogService.log({
            actor,
            action: 'MERGE_CUSTOMER_ACCOUNTS',
            entity_type: 'CUSTOMER',
            entity_id: masterId,
            new_value: { master_id: masterId, merged_duplicate_id: duplicateId },
        });
        return { success: true, message: `Đã gộp tài khoản #${duplicateId} vào tài khoản chính #${masterId}.` };
    }
    async resendActivationInvite(customerId, actor) {
        const [customer] = await this.dataSource.query(`SELECT customer_id AS id, full_name, email FROM CUSTOMER WHERE customer_id = ?`, [customerId]);
        if (!customer)
            throw new common_1.NotFoundException(`Không tìm thấy khách hàng #${customerId}`);
        this.logger.log(`[resendActivationInvite] Gửi lại link kích hoạt cho ${customer.email} (actor: ${actor})`);
        await this.auditLogService.log({
            actor,
            action: 'RESEND_ACTIVATION_INVITE',
            entity_type: 'CUSTOMER',
            entity_id: customerId,
            new_value: { email: customer.email },
        });
        return { success: true, message: `Đã gửi lại email kích hoạt tới ${customer.email}.` };
    }
};
exports.AdminCustomerService = AdminCustomerService;
exports.AdminCustomerService = AdminCustomerService = AdminCustomerService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeorm_1.DataSource,
        audit_log_service_1.AuditLogService])
], AdminCustomerService);
//# sourceMappingURL=admin-customer.service.js.map