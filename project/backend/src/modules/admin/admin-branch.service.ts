import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { StaffContext } from '../../common/config/permissions.config';
import { bangkokDateString, isBangkokDateOnly } from '../../common/utils/bangkok-date';
import { branchOperationColumns } from '../rooms/branch-availability';
import { AuditLogService } from './audit-log.service';

export interface CreateBranchDto {
  name: string;
  address: string;
  hotline: string;
}

export interface UpdateBranchDto extends Partial<CreateBranchDto> {
  operation?: 'active' | 'maintenance' | 'temporarily_closed';
  closure_start?: string | null;
  closure_end?: string | null;
}

const liveBookings = `booking_status IN ('confirmed', 'checked_in') OR
  (booking_status IN ('draft', 'pending_payment') AND (hold_expires_at > NOW() OR hold_expires_at IS NULL))`;

@Injectable()
export class AdminBranchService {
  constructor(private readonly dataSource: DataSource, private readonly auditLogService: AuditLogService) {}

  async getBranches(staff: StaffContext) {
    const params = staff.role === 'manager' ? [staff.apartmentId || 0] : [];
    const rows = await this.dataSource.query(`SELECT a.id, a.name, a.address, a.hotline, a.status,
      a.created_at, a.updated_at, ${branchOperationColumns('a')},
      (SELECT COUNT(*) FROM room_types t WHERE t.apartment_id = a.id AND t.is_active = 1) AS total_room_types,
      COUNT(r.room_id) AS total_rooms,
      SUM(CASE WHEN r.status = 'available' AND r.is_hidden = 0 THEN 1 ELSE 0 END) AS available_rooms,
      SUM(CASE WHEN r.status = 'maintenance' AND r.is_hidden = 0 THEN 1 ELSE 0 END) AS maintenance_rooms,
      SUM(CASE WHEN r.is_hidden = 1 THEN 1 ELSE 0 END) AS hidden_rooms
      FROM apartments a LEFT JOIN rooms r ON r.apartment_id = a.id AND r.deleted_at IS NULL
      ${params.length ? 'WHERE a.id = ?' : ''} GROUP BY a.id ORDER BY a.id`, params);
    return rows.map((row: any) => ({ ...row,
      total_room_types: Number(row.total_room_types || 0), total_rooms: Number(row.total_rooms || 0),
      available_rooms: Number(row.available_rooms || 0), maintenance_rooms: Number(row.maintenance_rooms || 0),
      hidden_rooms: Number(row.hidden_rooms || 0),
    }));
  }

  async getBranchById(id: number, staff: StaffContext) {
    if (staff.role === 'manager' && staff.apartmentId !== id) {
      throw new ForbiddenException('Bạn chỉ có quyền xem chi nhánh của mình.');
    }
    const [branch] = await this.dataSource.query(`SELECT a.id, a.name, a.address, a.hotline, a.status,
      a.created_at, a.updated_at, ${branchOperationColumns('a')} FROM apartments a WHERE a.id = ?`, [id]);
    if (!branch) throw new NotFoundException(`Không tìm thấy chi nhánh #${id}.`);
    const [bookings] = await this.dataSource.query(`SELECT COUNT(*) AS active_count FROM bookings
      WHERE apartment_id = ? AND COALESCE(end_at, booked_end_time) > DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 HOUR)
        AND (${liveBookings})`, [id]);
    return { ...branch, active_future_bookings: Number(bookings.active_count) };
  }

  private details(input: Partial<CreateBranchDto>, previous?: CreateBranchDto) {
    const { name, address, hotline } = { ...previous, ...input };
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 255) {
      throw new BadRequestException('Nhập tên chi nhánh từ 1 đến 255 ký tự.');
    }
    if (typeof address !== 'string' || !address.trim() || address.trim().length > 255) {
      throw new BadRequestException('Nhập địa chỉ từ 1 đến 255 ký tự.');
    }
    if (typeof hotline !== 'string' || !/^(0|\+84)[35789][0-9]{8}$/.test(hotline.trim())) {
      throw new BadRequestException('Nhập số điện thoại Việt Nam hợp lệ.');
    }
    return { name: name.trim(), address: address.trim(), hotline: hotline.trim() };
  }

  private async assertUniqueName(manager: EntityManager, name: string, id = 0) {
    const [existing] = await manager.query('SELECT id FROM apartments WHERE LOWER(name) = LOWER(?) AND id <> ? LIMIT 1', [name, id]);
    if (existing) throw new ConflictException('Tên chi nhánh đã được sử dụng.');
  }

  async createBranch(dto: CreateBranchDto, actor: string) {
    const details = this.details(dto);
    const id = await this.dataSource.transaction(async manager => {
      await this.assertUniqueName(manager, details.name);
      const result = await manager.query('INSERT INTO apartments (name, address, hotline) VALUES (?, ?, ?)',
        [details.name, details.address, details.hotline]);
      return result.insertId;
    });
    await this.auditLogService.log({ actor, action: 'CREATE_BRANCH', entity_type: 'APARTMENT', entity_id: id, new_value: details });
    return { success: true, id, message: 'Đã thêm chi nhánh.' };
  }

  async updateBranch(id: number, dto: UpdateBranchDto, actor: string) {
    const { before, after } = await this.dataSource.transaction(async manager => {
      const [before] = await manager.query(`SELECT a.id, a.name, a.address, a.hotline, a.status,
        ${branchOperationColumns('a')} FROM apartments a WHERE a.id = ? FOR UPDATE`, [id]);
      if (!before) throw new NotFoundException(`Không tìm thấy chi nhánh #${id}.`);
      const details = this.details({ name: dto.name ?? before.name, address: dto.address ?? before.address,
        hotline: dto.hotline ?? before.hotline });
      if (details.name !== before.name) await this.assertUniqueName(manager, details.name, id);
      const schedule = this.schedule(dto, before);
      if (schedule.closure_start && (schedule.closure_start !== before.closure_start || schedule.closure_end !== before.closure_end)) {
        const [conflicts] = await manager.query(`SELECT COUNT(*) AS total FROM bookings WHERE apartment_id = ?
          AND (${liveBookings}) AND COALESCE(end_at, booked_end_time) > GREATEST(?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 HOUR))
          ${schedule.closure_end ? 'AND COALESCE(start_at, booked_start_time) < DATE_ADD(?, INTERVAL 1 DAY)' : ''}`,
          [id, schedule.closure_start, ...(schedule.closure_end ? [schedule.closure_end] : [])]);
        if (Number(conflicts.total)) throw new ConflictException(`Có ${conflicts.total} đơn còn hiệu lực trùng lịch. Hãy xử lý các đơn này trước khi lưu.`);
      }
      const status = dto.operation === undefined ? before.status : 'active';
      await manager.query(`UPDATE apartments SET name = ?, address = ?, hotline = ?, status = ?, closure_start = ?, closure_end = ? WHERE id = ?`,
        [details.name, details.address, details.hotline, status, schedule.closure_start, schedule.closure_end, id]);
      return { before, after: { ...details, ...schedule, status } };
    });
    await this.auditLogService.log({ actor, action: 'UPDATE_BRANCH', entity_type: 'APARTMENT', entity_id: id, old_value: before, new_value: after });
    return { success: true, message: 'Đã cập nhật chi nhánh.' };
  }

  private schedule(dto: UpdateBranchDto, current: { closure_start: string | null; closure_end: string | null }) {
    const { operation } = dto;
    if (operation === undefined) {
      if (dto.closure_start !== undefined || dto.closure_end !== undefined) throw new BadRequestException('Chọn trạng thái chi nhánh.');
      return { closure_start: current.closure_start, closure_end: current.closure_end };
    }
    if (operation === 'active') return { closure_start: null, closure_end: null };
    if (operation !== 'maintenance' && operation !== 'temporarily_closed') throw new BadRequestException('Trạng thái chi nhánh không hợp lệ.');
    const today = bangkokDateString(new Date());
    const start = dto.closure_start ?? (operation === 'temporarily_closed' ? today : '');
    const end = dto.closure_end ?? null;
    if (!isBangkokDateOnly(start) || (start < today && start !== current.closure_start)) {
      throw new BadRequestException('Ngày bắt đầu phải hợp lệ và từ hôm nay trở đi.');
    }
    if (operation === 'maintenance' && (!end || !isBangkokDateOnly(end) || end < start)) {
      throw new BadRequestException('Ngày kết thúc bảo trì phải bằng hoặc sau ngày bắt đầu.');
    }
    if (operation === 'temporarily_closed' && end !== null) throw new BadRequestException('Tạm đóng cửa không có ngày kết thúc.');
    return { closure_start: start, closure_end: end };
  }
}
