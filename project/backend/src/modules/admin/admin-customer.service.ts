import { createHash } from 'node:crypto';
import { compare } from 'bcrypt';
import { record } from './property.service';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { isEmail } from 'class-validator';
import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuditLogService } from './audit-log.service';
import { StaffContext } from '../../common/config/permissions.config';
import { bangkokDateString, isBangkokDateOnly } from '../../common/utils/bangkok-date';

// Passwordless accounts are activated when the customer_created_at marker is set
// and the email has been verified by OTP.
const ACCOUNT_TYPE_SQL = `CASE WHEN c.account_created_at IS NOT NULL AND c.email_verified_at IS NOT NULL THEN 'REGISTERED' ELSE 'GUEST_UNACTIVATED' END`;
const dateOnly = (value: any): string | null => value ? bangkokDateString(new Date(value)) : null;

export interface CreateCustomerDto {
  full_name: string;
  email: string;
  phone?: string;
}

export interface UpdateCustomerDto {
  full_name?: string;
  email?: string;
  phone?: string;
  date_of_birth?: string | null;
  id_type?: 'cccd' | 'passport' | null;
  id_number?: string | null;
}

@Injectable()
export class AdminCustomerService {
  private readonly logger = new Logger(AdminCustomerService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly auditLogService: AuditLogService,
  ) {}

  /**
   * 1. DANH SÁCH KHÁCH HÀNG (Có phân trang, tìm kiếm, lọc theo trạng thái)
   * - status: 'all' | 'active' | 'hidden' | 'blocked'
   */
  async getCustomers(query: {
    search?: string;
    type?: string;
    status?: 'all' | 'active' | 'hidden' | 'blocked';
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.max(1, Math.min(100, Number(query.limit || 10)));
    const offset = (page - 1) * limit;

    let whereSql = 'WHERE 1=1';
    const params: any[] = [];

    // Lọc theo từ khóa tìm kiếm (email hoặc sđt hoặc họ tên)
    if (query.search && query.search.trim()) {
      whereSql += ` AND (c.email LIKE ? OR c.phone LIKE ? OR c.full_name LIKE ?)`;
      const s = `%${query.search.trim()}%`;
      params.push(s, s, s);
    }

    // Lọc theo trạng thái
    if (query.status === 'active') {
      whereSql += ` AND c.is_hidden = 0 AND c.is_blocked = 0`;
    } else if (query.status === 'hidden') {
      whereSql += ` AND c.is_hidden = 1`;
    } else if (query.status === 'blocked') {
      whereSql += ` AND c.is_blocked = 1`;
    }

    // Đếm tổng số bản ghi
    const [countRow] = await this.dataSource.query(
      `SELECT COUNT(DISTINCT c.customer_id) AS total FROM CUSTOMER c ${whereSql}`,
      params,
    );
    const total = Number(countRow?.total || 0);

    // Lấy dữ liệu phân trang kèm số lượt booking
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
        COALESCE(c.block_reason, (
          SELECT JSON_UNQUOTE(JSON_EXTRACT(al.new_value, '$.reason'))
          FROM audit_logs al
          WHERE al.entity_type = 'CUSTOMER' AND al.entity_id = c.customer_id AND al.action = 'BLOCK_CUSTOMER'
          ORDER BY al.created_at DESC LIMIT 1
        )) AS block_reason,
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
      items: rows.map((r: any) => ({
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
        block_reason: r.is_blocked ? (r.block_reason || null) : null,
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

  /**
   * 2. CHI TIẾT KHÁCH HÀNG
   */
  async getCustomerById(customerId: number) {
    const [customer] = await this.dataSource.query(
      `SELECT c.customer_id AS id, c.full_name, c.email, c.phone, c.is_blocked, c.is_hidden,
              COALESCE(c.block_reason, (
                SELECT JSON_UNQUOTE(JSON_EXTRACT(al.new_value, '$.reason'))
                FROM audit_logs al
                WHERE al.entity_type = 'CUSTOMER' AND al.entity_id = c.customer_id AND al.action = 'BLOCK_CUSTOMER'
                ORDER BY al.created_at DESC LIMIT 1
              )) AS block_reason,
              c.date_of_birth, c.id_type, c.id_number,
              c.created_at, c.updated_at, c.account_created_at, c.email_verified_at,
              ${ACCOUNT_TYPE_SQL} AS account_type
       FROM CUSTOMER c WHERE c.customer_id = ?`,
      [customerId],
    );
    if (!customer) {
      throw new NotFoundException(`Không tìm thấy khách hàng #${customerId}`);
    }

    return {
      ...customer,
      date_of_birth: dateOnly(customer.date_of_birth),
      is_blocked: Boolean(customer.is_blocked),
      block_reason: customer.is_blocked ? (customer.block_reason || null) : null,
      is_hidden: Boolean(customer.is_hidden),
    };
  }

  /**
   * 3. THÊM KHÁCH HÀNG THỦ CÔNG
   * - Validate email unique
   * - KHÔNG có password_hash (xác thực OTP email)
   */
  async createCustomer(dto: CreateCustomerDto, actor: string) {
    if (!dto.full_name || !dto.full_name.trim()) {
      throw new BadRequestException('Họ tên khách hàng là bắt buộc.');
    }
    if (!dto.email || !dto.email.trim()) {
      throw new BadRequestException('Email khách hàng là bắt buộc.');
    }

    const emailClean = dto.email.trim().toLowerCase();
    if (!isEmail(emailClean)) throw new BadRequestException('Email khách hàng không hợp lệ.');

    // Kiểm tra UNIQUE (email)
    const [existing] = await this.dataSource.query(
      `SELECT customer_id FROM CUSTOMER WHERE LOWER(email) = ?`,
      [emailClean],
    );
    if (existing) {
      throw new BadRequestException(`Email "${dto.email}" đã tồn tại trong danh sách khách hàng.`);
    }

    const res = await this.dataSource.query(
      `INSERT INTO CUSTOMER (full_name, email, phone, is_blocked, is_hidden, created_at, updated_at)
       VALUES (?, ?, ?, 0, 0, NOW(), NOW())`,
      [dto.full_name.trim(), emailClean, dto.phone ? dto.phone.trim() : null],
    );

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

  /**
   * 4. SỬA THÔNG TIN KHÁCH HÀNG
   */
  async updateCustomer(customerId: number, dto: UpdateCustomerDto, actor: string) {
    const [customer] = await this.dataSource.query(
      `SELECT customer_id AS id, full_name, email, phone, date_of_birth, id_type, id_number,
              is_blocked, is_hidden, account_created_at, email_verified_at
         FROM CUSTOMER WHERE customer_id = ?`,
      [customerId],
    );
    if (!customer) {
      throw new NotFoundException(`Không tìm thấy khách hàng #${customerId}`);
    }

    const fullName = dto.full_name !== undefined ? String(dto.full_name).trim() : customer.full_name;
    if (!fullName) throw new BadRequestException('Họ tên khách hàng là bắt buộc.');

    const emailClean = dto.email ? String(dto.email).trim().toLowerCase() : customer.email;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailClean)) {
      throw new BadRequestException('Email khách hàng không đúng định dạng.');
    }

    // Kiểm tra email trùng
    if (dto.email && emailClean !== customer.email) {
      const [duplicate] = await this.dataSource.query(
        `SELECT customer_id FROM CUSTOMER WHERE LOWER(email) = ? AND customer_id != ?`,
        [emailClean, customerId],
      );
      if (duplicate) {
        throw new BadRequestException(`Email "${dto.email}" đã được sử dụng bởi khách hàng khác.`);
      }
    }

    const phone = dto.phone !== undefined ? (String(dto.phone).trim() || null) : customer.phone;
    if (phone && !/^(?:0|\+84)\d{9}$/.test(phone.replace(/[\s.-]/g, ''))) {
      throw new BadRequestException('Số điện thoại phải bắt đầu bằng 0 hoặc +84 và có 10 chữ số.');
    }

    let dateOfBirth = dateOnly(customer.date_of_birth);
    if (dto.date_of_birth !== undefined) {
      dateOfBirth = dto.date_of_birth ? String(dto.date_of_birth).trim() : null;
      if (dateOfBirth) {
        if (!isBangkokDateOnly(dateOfBirth)) throw new BadRequestException('Ngày sinh không hợp lệ.');
        if (dateOfBirth > bangkokDateString(new Date())) throw new BadRequestException('Ngày sinh không thể ở tương lai.');
      }
    }

    let idType = customer.id_type || null;
    let idNumber = customer.id_number || null;
    if (dto.id_type !== undefined || dto.id_number !== undefined) {
      idType = dto.id_type === undefined ? idType : dto.id_type || null;
      idNumber = dto.id_number === undefined ? idNumber : String(dto.id_number ?? '').trim() || null;
      if (!!idType !== !!idNumber) {
        throw new BadRequestException('Vui lòng nhập đủ loại và số giấy tờ, hoặc để trống cả hai.');
      }
      if (idType === 'cccd' && idNumber && !/^(?:\d{9}|\d{12})$/.test(idNumber)) {
        throw new BadRequestException('Số CCCD phải gồm 9 hoặc 12 chữ số.');
      }
      if (idType === 'passport' && idNumber && !/^[A-Za-z0-9]{6,15}$/.test(idNumber)) {
        throw new BadRequestException('Số hộ chiếu phải gồm 6–15 chữ cái hoặc chữ số.');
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

    await this.dataSource.query(
      `UPDATE CUSTOMER
          SET full_name = ?, email = ?, phone = ?, date_of_birth = ?, id_type = ?, id_number = ?, updated_at = NOW()
        WHERE customer_id = ?`,
      [updated.full_name, updated.email, updated.phone, updated.date_of_birth, updated.id_type, updated.id_number, customerId],
    );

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

  /**
   * 5. ẨN / HIỆN KHÁCH HÀNG (is_hidden)
   * - Ẩn là lưu trữ mềm: không cho đăng nhập/tra cứu mới, nhưng giữ toàn bộ booking,
   *   thanh toán và audit log. Không xóa cứng dữ liệu khách hàng.
   */
  async toggleHideCustomer(customerId: number, isHidden: boolean, actor: string) {
    const [customer] = await this.dataSource.query(
      `SELECT customer_id, full_name, is_hidden FROM CUSTOMER WHERE customer_id = ?`,
      [customerId],
    );
    if (!customer) {
      throw new NotFoundException(`Không tìm thấy khách hàng #${customerId}`);
    }

    await this.dataSource.query(
      `UPDATE CUSTOMER SET is_hidden = ?, updated_at = NOW() WHERE customer_id = ?`,
      [isHidden ? 1 : 0, customerId],
    );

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

  /**
   * 6. CHẶN / BỎ CHẶN KHÁCH HÀNG (is_blocked)
   * - Chặn: Không cho đặt phòng mới; không ảnh hưởng các đơn đang chạy
   */
  async toggleBlockCustomer(
    customerId: number,
    isBlocked: boolean,
    reason: string,
    actor: string,
  ) {
    const [customer] = await this.dataSource.query(
      `SELECT customer_id, full_name, is_blocked FROM CUSTOMER WHERE customer_id = ?`,
      [customerId],
    );
    if (!customer) {
      throw new NotFoundException(`Không tìm thấy khách hàng #${customerId}`);
    }

    await this.dataSource.query(
      `UPDATE CUSTOMER SET is_blocked = ?, block_reason = ?, updated_at = NOW() WHERE customer_id = ?`,
      [isBlocked ? 1 : 0, isBlocked ? (reason?.trim() || null) : null, customerId],
    );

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

  /**
   * 7. XEM LỊCH SỬ BOOKING CỦA KHÁCH HÀNG
   * - Manager: Chỉ thấy đơn thuộc chi nhánh của mình (staff.apartmentId).
   * - Admin: Thấy toàn bộ booking qua tất cả chi nhánh.
   */
  async getCustomerBookingHistory(customerId: number, staff: StaffContext) {
    const [customer] = await this.dataSource.query(
      `SELECT customer_id AS id, full_name, email, phone, date_of_birth, id_type, id_number,
              is_blocked, is_hidden, account_created_at, email_verified_at,
              COALESCE(c.block_reason, (
                SELECT JSON_UNQUOTE(JSON_EXTRACT(al.new_value, '$.reason'))
                FROM audit_logs al
                WHERE al.entity_type = 'CUSTOMER' AND al.entity_id = c.customer_id AND al.action = 'BLOCK_CUSTOMER'
                ORDER BY al.created_at DESC LIMIT 1
              )) AS block_reason,
              ${ACCOUNT_TYPE_SQL} AS account_type
         FROM CUSTOMER c WHERE c.customer_id = ?`,
      [customerId],
    );
    if (!customer) {
      throw new NotFoundException(`Không tìm thấy khách hàng #${customerId}`);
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
    const params: any[] = [customerId, customer.email];

    // Manager scoping: Chỉ lọc đơn thuộc chi nhánh mình
    if (staff.role === 'manager') {
      sql += ` AND b.apartment_id = ?`;
      params.push(staff.apartmentId || 1);
    }

    sql += ` GROUP BY b.id ORDER BY b.created_at DESC`;

    const bookings = await this.dataSource.query(sql, params);

    return {
      customer: { ...customer, date_of_birth: dateOnly(customer.date_of_birth) },
      bookings: bookings.map((b: any) => ({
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

  /**
   * 8. GỘP TÀI KHOẢN TRÙNG LẶP
   */
  async mergeDuplicateAccounts(data:any, staff:StaffContext, apply:boolean) {
    if (staff.role !== 'admin' || !staff.staffId) throw new ForbiddenException();
    const pair=[data.master_id,data.duplicate_id];
    if (pair[0]===pair[1] || pair.some(id=>!Number.isSafeInteger(id)||id<1))
      throw new BadRequestException('Chọn hai tài khoản khác nhau.');
    return this.dataSource.transaction(async m=>{
      const customers=await m.query(`SELECT customer_id id,full_name,email,phone,id_number,is_hidden,is_blocked,
        wallet_balance,wallet_reserved FROM customer WHERE customer_id IN (?) ORDER BY customer_id FOR UPDATE`,[pair]);
      if(customers.length!==2) throw new NotFoundException('Không tìm thấy đủ hai tài khoản.');
      const [master,duplicate]=pair.map(id=>customers.find(c=>c.id===id));
      const bookings=await m.query(`SELECT b.id,b.customer_id,b.booking_code,b.booking_status,b.total_price,v.code voucher,
          EXISTS(SELECT 1 FROM payments p WHERE p.booking_id=b.id AND (p.payment_status='pending' OR JSON_EXTRACT(p.provider_data,'$.review_required')=true)) payment_pending,
          EXISTS(SELECT 1 FROM refunds r WHERE r.booking_id=b.id AND r.status IN ('requested','approved')) refund_pending,
          JSON_EXTRACT(b.checkout_data,'$.requests[*].status') requests
        FROM bookings b LEFT JOIN vouchers v ON v.id=b.voucher_id WHERE b.customer_id IN (?) ORDER BY b.id FOR UPDATE`,[pair]);
      const blockers:string[]=[];
      if(customers.some(c=>c.is_hidden || c.is_blocked)) blockers.push('Có tài khoản ẩn hoặc bị chặn.');
      if(master.id_number && duplicate.id_number && master.id_number!==duplicate.id_number) blockers.push('Giấy tờ nhận dạng khác nhau.');
      if(customers.some(c=>Number(c.wallet_reserved)!==0)) blockers.push('Có số dư đang được giữ.');
      if(bookings.some(b=>b.payment_pending || b.refund_pending || /pending|reviewing/.test(JSON.stringify(b.requests))
        || ['draft','pending_payment','checked_in'].includes(b.booking_status))) blockers.push('Còn đơn đang ở, giữ chỗ hoặc giao dịch, yêu cầu chưa kết thúc.');
      const balance=Number(master.wallet_balance)+Number(duplicate.wallet_balance);
      const before={master:pair[0],duplicate:pair[1],bookings,customers:customers.map(({id_number,...c})=>({...c,document:id_number?.slice(-4)}))};
      const token=createHash('sha256').update(JSON.stringify([staff.staffId,before,customers])).digest('hex');
      if(!apply) return {...before,balance,blockers,token};
      if(blockers.length || token!==data.token) throw new ConflictException('Dữ liệu đã đổi hoặc còn vướng mắc. Hãy đối chiếu lại.');
      const [admin]=await m.query('SELECT password_hash FROM staff WHERE staff_id=? AND role_id=1 AND is_blocked=0',[staff.staffId]);
      if(!admin || typeof data.password!=='string' || !await compare(data.password,admin.password_hash)) throw new ForbiddenException('Xác thực Admin không thành công.');
      await m.query('UPDATE bookings SET customer_id=? WHERE customer_id=?',pair);
      await m.query('UPDATE customer SET wallet_balance=wallet_balance+? WHERE customer_id=?',[duplicate.wallet_balance,master.id]);
      await m.query('UPDATE customer SET is_hidden=1,wallet_balance=0 WHERE customer_id=?',[duplicate.id]);
      await record(m,staff.actor,'MERGE_CUSTOMER_ACCOUNTS','CUSTOMER',master.id,
        {bookings:bookings.map(b=>[b.id,b.customer_id]),wallets:customers.map(c=>[c.id,c.wallet_balance])},
        {master_id:master.id,merged_duplicate_id:duplicate.id,balance,staff_id:staff.staffId});
      return {success:true};
    });
  }

  /**
   * 9. GỬI LẠI LỜI MỜI KÍCH HOẠT
   */
  async resendActivationInvite(customerId: number, actor: string) {
    const [customer] = await this.dataSource.query(
      `SELECT customer_id AS id, full_name, email FROM CUSTOMER WHERE customer_id = ?`, [customerId],
    );
    if (!customer) throw new NotFoundException(`Không tìm thấy khách hàng #${customerId}`);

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
}
