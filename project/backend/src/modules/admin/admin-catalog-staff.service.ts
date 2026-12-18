import { Injectable, Logger, BadRequestException, NotFoundException, ForbiddenException, ConflictException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { randomInt } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import { AuditLogService } from './audit-log.service';
import { StaffContext, StaffRole } from '../../common/config/permissions.config';

@Injectable()
export class AdminCatalogStaffService {
  private readonly logger = new Logger(AdminCatalogStaffService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly auditLogService: AuditLogService,
  ) {}

  // ============================================================
  // 1. DANH MỤC: LOẠI PHÒNG (room_types)
  // ============================================================
  async getRoomTypes() {
    return await this.dataSource.query(`SELECT * FROM room_types ORDER BY id ASC`);
  }

  async saveRoomType(data: any, actor: string) {
    if (data.id) {
      await this.dataSource.query(
        `UPDATE room_types SET name = ?, max_occupancy = ?, base_price = ?, bed_config = ? WHERE id = ?`,
        [data.name, data.max_occupancy, data.base_price, data.bed_config, data.id],
      );
      await this.auditLogService.log({
        actor,
        action: 'UPDATE_ROOM_TYPE',
        entity_type: 'room_types',
        entity_id: data.id,
        new_value: data,
      });
      return { success: true, id: data.id };
    } else {
      const res = await this.dataSource.query(
        `INSERT INTO room_types (name, max_occupancy, base_price, bed_config) VALUES (?, ?, ?, ?)`,
        [data.name, data.max_occupancy, data.base_price, data.bed_config],
      );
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

  // ============================================================
  // 2. DANH MỤC: GIÁ (price)
  // ============================================================
  async getPrices() {
    return await this.dataSource.query(`SELECT * FROM price ORDER BY id DESC LIMIT 100`);
  }

  async savePrice(data: any, actor: string) {
    if (data.id) {
      await this.dataSource.query(
        `UPDATE price SET price_type = ?, amount = ?, price_modifier_type = ?, valid_from = ?, valid_to = ?, is_active = ? WHERE id = ?`,
        [data.price_type, data.amount, data.price_modifier_type, data.valid_from, data.valid_to, data.is_active ? 1 : 0, data.id],
      );
      await this.auditLogService.log({
        actor,
        action: 'UPDATE_PRICE_RULE',
        entity_type: 'price',
        entity_id: data.id,
        new_value: data,
      });
      return { success: true, id: data.id };
    } else {
      const res = await this.dataSource.query(
        `INSERT INTO price (price_type, amount, price_modifier_type, valid_from, valid_to, is_active) VALUES (?, ?, ?, ?, ?, ?)`,
        [data.price_type, data.amount, data.price_modifier_type, data.valid_from, data.valid_to, data.is_active !== false ? 1 : 0],
      );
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

  // ============================================================
  // 3. DANH MỤC: PHỤ PHÍ (extra_fee)
  // ============================================================
  async getExtraFees() {
    return await this.dataSource.query(`SELECT * FROM extra_fee ORDER BY extra_fee_id DESC LIMIT 100`);
  }

  async saveExtraFee(data: any, actor: string) {
    if (data.extra_fee_id) {
      await this.dataSource.query(
        `UPDATE extra_fee SET name = ?, type = ?, percent = ?, status = ?, days_of_week = ? WHERE extra_fee_id = ?`,
        [data.name, data.type, data.percent, data.status, data.days_of_week, data.extra_fee_id],
      );
      await this.auditLogService.log({
        actor,
        action: 'UPDATE_EXTRA_FEE',
        entity_type: 'extra_fee',
        entity_id: data.extra_fee_id,
        new_value: data,
      });
      return { success: true, extra_fee_id: data.extra_fee_id };
    } else {
      const res = await this.dataSource.query(
        `INSERT INTO extra_fee (name, type, percent, status, days_of_week) VALUES (?, ?, ?, ?, ?)`,
        [data.name, data.type, data.percent, data.status || 'active', data.days_of_week],
      );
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

  // ============================================================
  // 4. DANH MỤC: VOUCHER (vouchers)
  // ============================================================
  async getVouchers() {
    return await this.dataSource.query(`
      SELECT id, code, title, discount_type, discount_value, max_discount_amount,
             min_order_value, usage_limit, used_count, start_date, end_date, is_active
        FROM vouchers
       ORDER BY id DESC
       LIMIT 100
    `);
  }

  async saveVoucher(data: any, actor: string) {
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
      throw new BadRequestException('Mã voucher và tên chương trình không được để trống.');
    }
    if (data.id) {
      const [old] = await this.dataSource.query('SELECT * FROM vouchers WHERE id = ?', [data.id]);
      if (!old) throw new NotFoundException('Không tìm thấy voucher.');
      await this.dataSource.query(
        `UPDATE vouchers
            SET code = ?, title = ?, discount_type = ?, discount_value = ?,
                max_discount_amount = ?, min_order_value = ?, usage_limit = ?,
                start_date = ?, end_date = ?, is_active = ?
          WHERE id = ?`,
        [...payload, data.id],
      );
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
    if (duplicate) throw new ConflictException('Mã voucher đã tồn tại.');
    const res = await this.dataSource.query(
      `INSERT INTO vouchers
        (code, title, discount_type, discount_value, max_discount_amount,
         min_order_value, usage_limit, start_date, end_date, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      payload,
    );
    await this.auditLogService.log({
      actor,
      action: 'CREATE_VOUCHER',
      entity_type: 'vouchers',
      entity_id: res.insertId,
      new_value: data,
    });
    return { success: true, id: res.insertId };
  }
  // ============================================================
  // 5. DANH MỤC: DỊCH VỤ (services)
  // ============================================================
  async getServices() {
    return await this.dataSource.query(`SELECT *, id AS services_id FROM services ORDER BY id DESC LIMIT 100`);
  }

  async saveService(data: any, actor: string) {
    const svcId = data.id || data.services_id;
    if (svcId) {
      await this.dataSource.query(
        `UPDATE services SET name = ?, price = ?, description = ?, is_active = ? WHERE id = ?`,
        [data.name, data.price, data.description, data.is_active ? 1 : 0, svcId],
      );
      await this.auditLogService.log({
        actor,
        action: 'UPDATE_SERVICE',
        entity_type: 'services',
        entity_id: svcId,
        new_value: data,
      });
      return { success: true, id: svcId, services_id: svcId };
    } else {
      const res = await this.dataSource.query(
        `INSERT INTO services (name, price, description, is_active) VALUES (?, ?, ?, ?)`,
        [data.name, data.price, data.description, data.is_active !== false ? 1 : 0],
      );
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

  // ============================================================
  // 6. QUẢN LÝ NHÂN VIÊN & PHÂN QUYỀN (STAFF & ROLES)
  // ============================================================
  async getStaffList() {
    return await this.dataSource.query(`
      SELECT s.staff_id, s.full_name, s.email, s.phone, s.role_id,
             s.apartment_id, s.is_blocked, s.created_at,
             r.role_name, a.name AS apartment_name
        FROM STAFF s
        LEFT JOIN ROLES r ON s.role_id = r.role_id
        LEFT JOIN apartments a ON a.id = s.apartment_id
       ORDER BY s.staff_id ASC
    `);
  }

  private generateTemporaryPassword() {
    return `DBG@${randomInt(100000, 1000000)}`;
  }

  private normalizeStaffRole(roleId: number | undefined, role: string | undefined) {
    if ((role!==undefined && !['admin','manager'].includes(role)) ||
        (roleId!==undefined && ![1,2].includes(Number(roleId)))) throw new BadRequestException('Vai trò không hợp lệ.');
    if (role === 'admin' || Number(roleId) === 1) return 1;
    return 2;
  }

  async createStaff(data: any, actor: string) {
    const email = String(data.email || '').trim().toLowerCase();
    const fullName = String(data.full_name || data.name || '').trim();
    const phone = String(data.phone || '').trim();
    const roleId = this.normalizeStaffRole(data.role_id, data.role);
    const apartmentId = roleId === 1 ? null : Number(data.apartment_id || data.branchId || 0) || null;
    if (!email || !fullName) throw new BadRequestException('Họ tên và email nhân viên không được để trống.');
    if (roleId !== 1 && !apartmentId) throw new BadRequestException('Quản lý phải được gán chi nhánh.');
    const [duplicate] = await this.dataSource.query('SELECT staff_id FROM STAFF WHERE LOWER(email) = ? LIMIT 1', [email]);
    if (duplicate) throw new ConflictException('Email nhân viên đã tồn tại.');
    const temporaryPassword = this.generateTemporaryPassword();
    const passwordHash = await bcrypt.hash(temporaryPassword, 12);
    const res = await this.dataSource.query(
      `INSERT INTO STAFF (role_id, apartment_id, full_name, email, phone, password_hash, is_blocked, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, NOW(), NOW())`,
      [roleId, apartmentId, fullName, email, phone || null, passwordHash],
    );
    await this.auditLogService.log({
      actor,
      action: 'CREATE_STAFF',
      entity_type: 'STAFF',
      entity_id: res.insertId,
      new_value: { full_name: fullName, email, phone, role_id: roleId, apartment_id: apartmentId },
    });
    return { success: true, staff_id: res.insertId, temporary_password: temporaryPassword };
  }

  async updateStaffProfile(staffId: number, data: any, actor: string) {
    const email = String(data.email || '').trim().toLowerCase();
    const fullName = String(data.full_name || data.name || '').trim();
    if (!email || !fullName) throw new BadRequestException('Họ tên và email nhân viên không được để trống.');
    const roleId = this.normalizeStaffRole(data.role_id, data.role);
    const apartmentId = roleId === 1 ? null : Number(data.apartment_id || data.branchId || 0) || null;
    if (roleId !== 1 && !apartmentId) throw new BadRequestException('Quản lý phải được gán chi nhánh.');
    const target = await this.dataSource.transaction(async manager => {
      const staff = await this.lockStaffForChange(manager, staffId, roleId !== 1);
      const [duplicate] = await manager.query(
        'SELECT staff_id FROM STAFF WHERE LOWER(email) = ? AND staff_id <> ? LIMIT 1',
        [email, staffId],
      );
      if (duplicate) throw new ConflictException('Email nhân viên đã tồn tại.');
      await manager.query(
        `UPDATE STAFF
            SET full_name = ?, email = ?, phone = ?, role_id = ?, apartment_id = ?, updated_at = NOW()
          WHERE staff_id = ?`,
        [fullName, email, String(data.phone || '').trim() || null, roleId, apartmentId, staffId],
      );
      return staff;
    });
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

  async resetStaffPassword(staffId: number, actor: string) {
    const [target] = await this.dataSource.query('SELECT staff_id, email FROM STAFF WHERE staff_id = ?', [staffId]);
    if (!target) throw new NotFoundException(`Không tìm thấy nhân viên #${staffId}`);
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
  async updateStaffRoleOrBlock(
    staffId: number,
    data: { role_id?: number; is_blocked?: boolean },
    callerRole: StaffRole,
    actor: string,
  ) {
    if (callerRole !== 'admin') {
      throw new ForbiddenException('Chỉ tài khoản Quản trị viên (Admin) mới có quyền quản lý nhân viên và phân quyền.');
    }

    if (data.role_id !== undefined && ![1, 2].includes(data.role_id)) {
      throw new BadRequestException('Vai trò nhân viên không hợp lệ.');
    }
    const disablesAdmin = data.is_blocked === true || (data.role_id !== undefined && data.role_id !== 1);
    const targetStaff = await this.dataSource.transaction(async manager => {
      const staff = await this.lockStaffForChange(manager, staffId, disablesAdmin);
      if (data.role_id !== undefined && data.role_id !== 1 && !staff.apartment_id) {
        throw new BadRequestException('Quản lý phải được gán chi nhánh.');
      }
      const updates: string[] = [];
      const params: any[] = [];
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
        await manager.query(`UPDATE STAFF SET ${updates.join(', ')} WHERE staff_id = ?`, params);
      }
      return staff;
    });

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

  private async lockStaffForChange(manager: EntityManager, staffId: number, disablesAdmin: boolean) {
    const activeAdmins: Array<{ staff_id: number }> = disablesAdmin
      ? await manager.query('SELECT staff_id FROM staff WHERE role_id = 1 AND is_blocked = 0 ORDER BY staff_id FOR UPDATE')
      : [];
    const [staff] = await manager.query(
      'SELECT staff_id, full_name, email, phone, role_id, apartment_id, is_blocked FROM staff WHERE staff_id = ? FOR UPDATE',
      [staffId],
    );
    if (!staff) throw new NotFoundException(`Không tìm thấy nhân viên #${staffId}`);
    if (disablesAdmin && Number(staff.role_id) === 1 && !staff.is_blocked &&
        !activeAdmins.some(admin => admin.staff_id !== staffId)) {
      throw new BadRequestException('Hệ thống phải duy trì ít nhất một Quản trị viên hoạt động.');
    }
    return staff;
  }

  // ============================================================
  // 7. QUẢN LÝ ĐÁNH GIÁ KHÁCH HÀNG (REVIEWS)
  // ============================================================
  async getReviews(query: { apartment_id?: number; rating?: number; search?: string; include_hidden?: boolean }) {
    let whereSql = 'WHERE 1=1';
    const params: any[] = [];

    if (query.apartment_id && Number(query.apartment_id) > 0) {
      whereSql += ' AND rv.apartment_id = ?';
      params.push(Number(query.apartment_id));
    }
    if (query.rating && Number(query.rating) > 0) {
      whereSql += ' AND rv.rating = ?';
      params.push(Number(query.rating));
    }
    if (!query.include_hidden) {
      whereSql += ' AND rv.is_hidden = 0';
    }
    if (query.search && query.search.trim()) {
      const pattern = `%${query.search.trim()}%`;
      whereSql += ' AND (rv.comment LIKE ? OR c.full_name LIKE ? OR b.booking_code LIKE ?)';
      params.push(pattern, pattern, pattern);
    }

    const reviewListScope = `
      FROM reviews rv
      LEFT JOIN customer c ON c.customer_id = rv.customer_id
      LEFT JOIN bookings b ON b.id = rv.booking_id
    `;
    const items = await this.dataSource.query(
      `SELECT rv.*,
              a.name AS apartment_name,
              c.full_name AS customer_name,
              c.email AS customer_email,
              b.booking_code,
              s.full_name AS replier_name
       ${reviewListScope}
       LEFT JOIN apartments a ON a.id = rv.apartment_id
       LEFT JOIN staff s ON s.staff_id = rv.replied_by
       ${whereSql}
       ORDER BY rv.created_at DESC, rv.id DESC
       LIMIT 100`,
      params,
    );

    const [stats] = await this.dataSource.query(
      `SELECT COUNT(*) AS total_count,
              ROUND(AVG(rating), 2) AS avg_rating,
              SUM(CASE WHEN rating = 5 THEN 1 ELSE 0 END) AS star_5,
              SUM(CASE WHEN rating = 4 THEN 1 ELSE 0 END) AS star_4,
              SUM(CASE WHEN rating = 3 THEN 1 ELSE 0 END) AS star_3,
              SUM(CASE WHEN rating = 2 THEN 1 ELSE 0 END) AS star_2,
              SUM(CASE WHEN rating = 1 THEN 1 ELSE 0 END) AS star_1
       ${reviewListScope}
       ${whereSql}`,
      params,
    );

    return {
      items: items.map((r: any) => ({ ...r, is_hidden: Boolean(r.is_hidden) })),
      stats: {
        total_count: Number(stats?.total_count || 0),
        avg_rating: Number(stats?.avg_rating || 0),
        star_5: Number(stats?.star_5 || 0),
        star_4: Number(stats?.star_4 || 0),
        star_3: Number(stats?.star_3 || 0),
        star_2: Number(stats?.star_2 || 0),
        star_1: Number(stats?.star_1 || 0),
      },
    };
  }

  async replyReview(reviewId: number, replyText: string, staff: StaffContext) {
    const clean = typeof replyText === 'string' ? replyText.trim() : '';
    if (!clean) throw new BadRequestException('Vui lòng nhập nội dung phản hồi.');
    if (!staff.staffId) throw new ForbiddenException('Thiếu thông tin nhân viên phản hồi.');
    const branchId = this.reviewBranch(staff);
    const result = await this.dataSource.query(
      `UPDATE reviews SET staff_reply = ?, replied_by = ?, replied_at = NOW()
       WHERE id = ? AND (? IS NULL OR apartment_id = ?)`,
      [clean, staff.staffId, reviewId, branchId, branchId],
    );
    if (!result.affectedRows) throw new NotFoundException('Không tìm thấy đánh giá trong phạm vi chi nhánh.');
    await this.auditLogService.log({
      actor: staff.actor,
      action: 'REPLY_REVIEW',
      entity_type: 'reviews',
      entity_id: reviewId,
      new_value: { staff_reply: clean },
    });
    return { success: true, id: reviewId, staff_reply: clean };
  }

  async toggleReviewVisibility(reviewId: number, isHidden: boolean, staff: StaffContext) {
    const branchId = this.reviewBranch(staff);
    const result = await this.dataSource.query(
      `UPDATE reviews SET is_hidden = ? WHERE id = ? AND (? IS NULL OR apartment_id = ?)`,
      [isHidden ? 1 : 0, reviewId, branchId, branchId],
    );
    if (!result.affectedRows) throw new NotFoundException('Không tìm thấy đánh giá trong phạm vi chi nhánh.');
    await this.auditLogService.log({
      actor: staff.actor,
      action: isHidden ? 'HIDE_REVIEW' : 'SHOW_REVIEW',
      entity_type: 'reviews',
      entity_id: reviewId,
      new_value: { is_hidden: isHidden ? 1 : 0 },
    });
    return { success: true, id: reviewId, is_hidden: isHidden };
  }

  private reviewBranch(staff: StaffContext): number | null {
    if (staff.role === 'admin') return null;
    if (!staff.apartmentId) throw new ForbiddenException('Tài khoản quản lý chưa được gán chi nhánh.');
    return staff.apartmentId;
  }
}
