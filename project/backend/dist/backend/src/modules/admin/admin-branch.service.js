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
var AdminBranchService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminBranchService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("typeorm");
const audit_log_service_1 = require("./audit-log.service");
let AdminBranchService = AdminBranchService_1 = class AdminBranchService {
    constructor(dataSource, auditLogService) {
        this.dataSource = dataSource;
        this.auditLogService = auditLogService;
        this.logger = new common_1.Logger(AdminBranchService_1.name);
        this.vnPhoneRegex = /^(0|\+84)(3|5|7|8|9)[0-9]{8}$/;
    }
    async getBranches(staff) {
        let sql = `
      SELECT 
        a.id,
        a.name,
        a.address,
        a.hotline,
        a.status,
        a.created_at,
        a.updated_at,
        COUNT(r.room_id) AS total_rooms,
        SUM(CASE WHEN r.status = 'available' AND r.is_hidden = 0 THEN 1 ELSE 0 END) AS available_rooms,
        SUM(CASE WHEN r.status = 'maintenance' AND r.is_hidden = 0 THEN 1 ELSE 0 END) AS maintenance_rooms,
        SUM(CASE WHEN r.is_hidden = 1 THEN 1 ELSE 0 END) AS hidden_rooms
      FROM APARTMENT a
      LEFT JOIN ROOMS r ON r.apartment_id = a.id
    `;
        const params = [];
        if (staff.role === 'manager') {
            sql += ` WHERE a.id = ?`;
            params.push(staff.apartmentId || 1);
        }
        sql += ` GROUP BY a.id ORDER BY a.id ASC`;
        const rows = await this.dataSource.query(sql, params);
        return rows.map((r) => ({
            ...r,
            total_rooms: Number(r.total_rooms || 0),
            available_rooms: Number(r.available_rooms || 0),
            maintenance_rooms: Number(r.maintenance_rooms || 0),
            hidden_rooms: Number(r.hidden_rooms || 0),
        }));
    }
    async getBranchById(id, staff) {
        if (staff.role === 'manager' && staff.apartmentId !== id) {
            throw new common_1.ForbiddenException('Bạn chỉ có quyền xem thông tin chi nhánh thuộc quyền quản lý của mình.');
        }
        const [branch] = await this.dataSource.query(`SELECT * FROM APARTMENT WHERE id = ?`, [id]);
        if (!branch) {
            throw new common_1.NotFoundException(`Không tìm thấy chi nhánh #${id}`);
        }
        const [activeBookings] = await this.dataSource.query(`SELECT COUNT(*) AS active_count
       FROM BOOKINGS
       WHERE apartment_id = ?
         AND booked_end_time > NOW()
         AND (
           booking_status IN ('confirmed', 'checked_in')
           OR (booking_status IN ('draft', 'pending_payment') AND hold_expires_at > NOW())
         )`, [id]);
        return {
            ...branch,
            active_future_bookings: Number(activeBookings?.active_count || 0),
        };
    }
    async createBranch(dto, actor) {
        if (!dto.name || !dto.name.trim()) {
            throw new common_1.BadRequestException('Tên chi nhánh là bắt buộc.');
        }
        if (!dto.address || !dto.address.trim()) {
            throw new common_1.BadRequestException('Địa chỉ chi nhánh là bắt buộc.');
        }
        if (!dto.hotline || !this.vnPhoneRegex.test(dto.hotline.trim())) {
            throw new common_1.BadRequestException('Hotline không đúng định dạng số điện thoại Việt Nam hợp lệ (10 chữ số).');
        }
        const [existing] = await this.dataSource.query(`SELECT id FROM APARTMENT WHERE LOWER(name) = LOWER(?)`, [dto.name.trim()]);
        if (existing) {
            throw new common_1.BadRequestException(`Chi nhánh với tên "${dto.name}" đã tồn tại trên hệ thống.`);
        }
        const res = await this.dataSource.query(`INSERT INTO APARTMENT (name, address, hotline, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, NOW(), NOW())`, [dto.name.trim(), dto.address.trim(), dto.hotline.trim(), dto.status || 'active']);
        const newId = res.insertId;
        await this.auditLogService.log({
            actor,
            action: 'CREATE_BRANCH',
            entity_type: 'APARTMENT',
            entity_id: newId,
            new_value: { id: newId, ...dto },
        });
        return { success: true, id: newId, message: 'Thêm chi nhánh mới thành công.' };
    }
    async updateBranch(id, dto, actor) {
        const [branch] = await this.dataSource.query(`SELECT * FROM APARTMENT WHERE id = ?`, [id]);
        if (!branch) {
            throw new common_1.NotFoundException(`Không tìm thấy chi nhánh #${id}`);
        }
        if (dto.name) {
            const [duplicate] = await this.dataSource.query(`SELECT id FROM APARTMENT WHERE LOWER(name) = LOWER(?) AND id != ?`, [dto.name.trim(), id]);
            if (duplicate) {
                throw new common_1.BadRequestException(`Tên chi nhánh "${dto.name}" đã được sử dụng bởi cơ sở khác.`);
            }
        }
        if (dto.hotline && !this.vnPhoneRegex.test(dto.hotline.trim())) {
            throw new common_1.BadRequestException('Hotline không đúng định dạng số điện thoại Việt Nam hợp lệ.');
        }
        const updatedData = {
            name: dto.name !== undefined ? dto.name.trim() : branch.name,
            address: dto.address !== undefined ? dto.address.trim() : branch.address,
            hotline: dto.hotline !== undefined ? dto.hotline.trim() : branch.hotline,
            status: dto.status !== undefined ? dto.status : branch.status,
        };
        await this.dataSource.query(`UPDATE APARTMENT SET name = ?, address = ?, hotline = ?, status = ?, updated_at = NOW() WHERE id = ?`, [updatedData.name, updatedData.address, updatedData.hotline, updatedData.status, id]);
        await this.auditLogService.log({
            actor,
            action: 'UPDATE_BRANCH',
            entity_type: 'APARTMENT',
            entity_id: id,
            old_value: branch,
            new_value: updatedData,
        });
        return { success: true, message: 'Cập nhật thông tin chi nhánh thành công.' };
    }
    async hideBranch(id, actor) {
        const [branch] = await this.dataSource.query(`SELECT * FROM APARTMENT WHERE id = ?`, [id]);
        if (!branch) {
            throw new common_1.NotFoundException(`Không tìm thấy chi nhánh #${id}`);
        }
        const futureBookings = await this.dataSource.query(`SELECT id, booking_code, booked_start_time, booked_end_time, booking_status
       FROM BOOKINGS
       WHERE apartment_id = ?
         AND booked_end_time > NOW()
         AND (
           booking_status IN ('confirmed', 'checked_in')
           OR (booking_status IN ('draft', 'pending_payment') AND hold_expires_at > NOW())
         )`, [id]);
        if (futureBookings && futureBookings.length > 0) {
            throw new common_1.BadRequestException({
                statusCode: 400,
                message: `Không thể ẩn chi nhánh "${branch.name}": Hiện còn ${futureBookings.length} đơn đặt phòng tương lai đang có hiệu lực. Vui lòng hoàn tất hoặc giải quyết dứt điểm các đơn này trước khi ẩn cơ sở.`,
                error: 'FUTURE_BOOKINGS_EXIST',
                conflicting_bookings_count: futureBookings.length,
                conflicting_bookings: futureBookings.map((b) => ({
                    booking_code: b.booking_code,
                    booked_start_time: b.booked_start_time,
                    booked_end_time: b.booked_end_time,
                    booking_status: b.booking_status,
                })),
            });
        }
        await this.dataSource.query(`UPDATE APARTMENT SET status = 'hidden', updated_at = NOW() WHERE id = ?`, [id]);
        await this.auditLogService.log({
            actor,
            action: 'HIDE_BRANCH',
            entity_type: 'APARTMENT',
            entity_id: id,
            old_value: { status: branch.status },
            new_value: { status: 'hidden' },
        });
        return { success: true, message: `Đã tạm ẩn chi nhánh "${branch.name}" khỏi cổng đặt phòng khách hàng.` };
    }
    async activateBranch(id, actor) {
        const [branch] = await this.dataSource.query(`SELECT * FROM APARTMENT WHERE id = ?`, [id]);
        if (!branch) {
            throw new common_1.NotFoundException(`Không tìm thấy chi nhánh #${id}`);
        }
        await this.dataSource.query(`UPDATE APARTMENT SET status = 'active', updated_at = NOW() WHERE id = ?`, [id]);
        await this.auditLogService.log({
            actor,
            action: 'ACTIVATE_BRANCH',
            entity_type: 'APARTMENT',
            entity_id: id,
            old_value: { status: branch.status },
            new_value: { status: 'active' },
        });
        return { success: true, message: `Đã kích hoạt hoạt động lại chi nhánh "${branch.name}".` };
    }
};
exports.AdminBranchService = AdminBranchService;
exports.AdminBranchService = AdminBranchService = AdminBranchService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeorm_1.DataSource,
        audit_log_service_1.AuditLogService])
], AdminBranchService);
//# sourceMappingURL=admin-branch.service.js.map