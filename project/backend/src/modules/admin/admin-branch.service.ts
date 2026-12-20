import { Policy, validate } from '@shared/night-pricing';
import { policy } from '../rooms/night-policy';
import { nextRoomPrefix } from '@shared/rooms';
import {
  record,
  assignNewBranch,
  InitialPlan,
  applyFloors,
  FloorInput,
  validateFloorDefault,
} from './property.service';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { StaffContext } from '../../common/config/permissions.config';
import { bangkokDateString, isBangkokDateOnly } from '../../common/utils/bangkok-date';
import { branchOperationColumns } from '../rooms/branch-availability';
import { AuditLogService } from './audit-log.service';

export interface CreateBranchDto {
  name: string;
  address: string;
  hotline: string;
  price_zone?: number;
  initial_plan?: InitialPlan;
  floors?: FloorInput[];
  branch_code?: string;
  room_prefix?: string;
  rooms_per_floor?: number;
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
  constructor(
    private readonly dataSource: DataSource,
    private readonly auditLogService: AuditLogService,
  ) {}

  async campaignData(){
    const rooms=await this.dataSource.query('SELECT t.id,t.name,t.apartment_id branch,t.base_price base,a.name location FROM room_types t JOIN apartments a ON a.id=t.apartment_id WHERE t.is_active=1 ORDER BY a.name,t.name');
    const current=await policy(this.dataSource.manager);
    const affected:Record<string,number>={};
    for(const c of current.campaigns){
      const [result]=await this.dataSource.query(
        'SELECT COUNT(*) AS total FROM bookings WHERE ('+liveBookings+') AND (?=0 OR apartment_id=?) AND booked_start_time < DATE_ADD(?,INTERVAL 1 DAY) AND booked_end_time >= DATE_ADD(?,INTERVAL 1 DAY)',
        [c.branch,c.branch,c.until,c.from]);
      affected[c.id]=Number(result.total);
    }
    return {policy:current,rooms,affected};
  }
  async saveCampaigns(p:Policy,actor:string){
    const error=validate(p);
    if(error)throw new BadRequestException(error);
    return this.dataSource.transaction(async m=>{
      const old=await policy(m,true);
      if(old.revision!==p.revision)throw new ConflictException('Dữ liệu đã thay đổi, vui lòng tải lại.');
      const config={campaigns:p.campaigns,weekend:p.weekend,round:p.round};
      await m.query('UPDATE nightly_policy SET config=?,revision=revision+1 WHERE id=1',[JSON.stringify(config)]);
      await record(m,actor,'UPDATE_NIGHTLY_POLICY','NIGHTLY_POLICY',1,old,config);
      return {...config,revision:old.revision+1};
    });
  }
  private async zone(id: number,m:EntityManager) {
    if (!Number.isInteger(id) || id < 1 || id > 255 || !(await m.query('SELECT id FROM price_zones WHERE id=?',[id])).length) throw new BadRequestException('Khu vực không tồn tại.');
    return id;
  }

  async prices() {
    const rows = await this.dataSource.query('SELECT percent_change FROM price_zones ORDER BY id');
    return rows.map((r) => Number(r.percent_change));
  }

  async setPrices(rates: number[], previous: number[], actor: string) {
    if (
      !Array.isArray(rates) ||
      rates.length < 4 || rates.length > 255 ||
      rates.some((n) => !Number.isFinite(n) || n <= -100 || n > 99999.99 || Number(n.toFixed(2)) !== n)
    )
      throw new BadRequestException('Nhập tỷ lệ lớn hơn -100%, tối đa hai chữ số thập phân.');
    return this.dataSource.transaction(async (m) => {
      const old = (await m.query('SELECT percent_change FROM price_zones ORDER BY id FOR UPDATE')).map((r) =>
        Number(r.percent_change),
      );
      if (JSON.stringify(old) !== JSON.stringify(previous))
        throw new ConflictException('Tỷ lệ đã thay đổi. Vui lòng tải lại trang.');
      if (rates.length < old.length) throw new BadRequestException('Không thể xóa khu vực đã tạo.');
      for (let i=old.length;i<rates.length;i++)
        await m.query('INSERT INTO price_zones (id,percent_change) VALUES (?,?)',[i+1,rates[i]]);
      for (let i = 0; i < old.length; i++)
        await m.query('UPDATE price_zones SET percent_change=? WHERE id=?', [rates[i], i + 1]);
      await record(m, actor, 'UPDATE_PRICE_ZONES', 'PRICE_ZONES', 1, old, rates);
      return rates;
    });
  }

  async getBranches(staff: StaffContext) {
    const params = staff.role !== 'admin' ? [staff.apartmentId || 0] : [];
    const rows = await this.dataSource.query(
      `SELECT a.id, a.price_zone, a.branch_code, a.room_prefix, a.rooms_per_floor, a.name, a.address, a.hotline, a.status,
      a.created_at, a.updated_at, ${branchOperationColumns('a')},
      (SELECT COUNT(*) FROM room_types t WHERE t.apartment_id = a.id AND t.is_active = 1) AS total_room_types,
      (SELECT COUNT(*) FROM branch_floors f WHERE f.apartment_id=a.id) AS floor_count, COUNT(r.room_type_id) assigned_rooms, COUNT(r.room_id) AS total_rooms,
      SUM(CASE WHEN r.status = 'available' AND r.is_hidden = 0 THEN 1 ELSE 0 END) AS available_rooms,
      SUM(CASE WHEN r.status = 'maintenance' AND r.is_hidden = 0 THEN 1 ELSE 0 END) AS maintenance_rooms,
      SUM(CASE WHEN r.is_hidden = 1 THEN 1 ELSE 0 END) AS hidden_rooms
      FROM apartments a LEFT JOIN rooms r ON r.apartment_id = a.id AND r.deleted_at IS NULL
      ${params.length ? 'WHERE a.id = ?' : ''} GROUP BY a.id ORDER BY a.id`,
      params,
    );
    return rows.map((row: any) => ({
      ...row,
      total_room_types: Number(row.total_room_types || 0),
      total_rooms: Number(row.total_rooms || 0),
      available_rooms: Number(row.available_rooms || 0),
      maintenance_rooms: Number(row.maintenance_rooms || 0),
      hidden_rooms: Number(row.hidden_rooms || 0),
    }));
  }

  async getBranchById(id: number, staff: StaffContext) {
    if (staff.role !== 'admin' && staff.apartmentId !== id) {
      throw new ForbiddenException('Bạn chỉ có quyền xem chi nhánh của mình.');
    }
    const [branch] = await this.dataSource.query(
      `SELECT a.id, a.price_zone, a.name, a.address, a.hotline, a.status,
      a.created_at, a.updated_at, ${branchOperationColumns('a')} FROM apartments a WHERE a.id = ?`,
      [id],
    );
    if (!branch) throw new NotFoundException(`Không tìm thấy chi nhánh #${id}.`);
    const [bookings] = await this.dataSource.query(
      `SELECT COUNT(*) AS active_count FROM bookings
      WHERE apartment_id = ? AND COALESCE(end_at, booked_end_time) > DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 HOUR)
        AND (${liveBookings})`,
      [id],
    );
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
    const [existing] = await manager.query(
      'SELECT id FROM apartments WHERE LOWER(name) = LOWER(?) AND id <> ? LIMIT 1',
      [name, id],
    );
    if (existing) throw new ConflictException('Tên chi nhánh đã được sử dụng.');
  }

  async createBranch(dto: CreateBranchDto, actor: string) {
    const details = this.details(dto);
    const {id, prefix} = await this.dataSource.transaction(async (manager) => {
      await this.assertUniqueName(manager, details.name);
      const code = dto.branch_code?.trim().toUpperCase();
      const prefixes = await manager.query('SELECT room_prefix FROM apartments ORDER BY id FOR UPDATE');
      const prefix = nextRoomPrefix(prefixes.map(row => row.room_prefix));
      if (dto.room_prefix && dto.room_prefix.trim().toUpperCase() !== prefix)
        throw new ConflictException('Tiền tố đã thay đổi. Vui lòng tải lại danh sách và tạo sơ đồ với tiền tố ' + prefix + '.');
      if (!code || !/^[A-Z0-9_-]{1,32}$/.test(code) || !/^[A-Z0-9_-]{0,12}$/.test(prefix))
        throw new BadRequestException('Kiểm tra mã chi nhánh và tiền tố.');
      if ((await manager.query('SELECT id FROM apartments WHERE branch_code=?', [code])).length)
        throw new ConflictException('Trùng mã chi nhánh.');
      if (dto.rooms_per_floor != null) {
        validateFloorDefault(dto.rooms_per_floor);
      }
      const result = await manager.query(
        "INSERT INTO apartments(name,address,hotline,branch_code,room_prefix,rooms_per_floor,price_zone,status) VALUES(?,?,?,?,?,?,?,'under_construction')",
        [
          details.name,
          details.address,
          details.hotline,
          code,
          prefix,
          dto.rooms_per_floor ?? null,
          await this.zone(dto.price_zone ?? 3,manager),
        ],
      );
      await applyFloors(manager, result.insertId, dto.floors, actor, !!dto.initial_plan);
      if (dto.initial_plan) await assignNewBranch(manager, result.insertId, dto.initial_plan, actor);
      return { id: result.insertId, prefix };
    });
    await this.auditLogService.log({
      actor,
      action: 'CREATE_BRANCH',
      entity_type: 'APARTMENT',
      entity_id: id,
      new_value: { ...details, room_prefix: prefix, price_zone: dto.price_zone ?? 3 },
    });
    return { success: true, id, room_prefix: prefix, message: 'Đã thêm chi nhánh.' };
  }

  async updateBranch(id: number, dto: UpdateBranchDto, actor: string) {
    const { before, after } = await this.dataSource.transaction(async (manager) => {
      const [before] = await manager.query(
        `SELECT a.id, a.price_zone, a.name, a.address, a.hotline, a.status,
        ${branchOperationColumns('a')} FROM apartments a WHERE a.id = ? FOR UPDATE`,
        [id],
      );
      if (!before) throw new NotFoundException(`Không tìm thấy chi nhánh #${id}.`);
      const details = this.details({
        name: dto.name ?? before.name,
        address: dto.address ?? before.address,
        hotline: dto.hotline ?? before.hotline,
      });
      if (details.name !== before.name) await this.assertUniqueName(manager, details.name, id);
      const schedule = this.schedule(dto, before);
      if (
        schedule.closure_start &&
        (schedule.closure_start !== before.closure_start || schedule.closure_end !== before.closure_end)
      ) {
        const [conflicts] = await manager.query(
          `SELECT COUNT(*) AS total FROM bookings WHERE apartment_id = ?
          AND (${liveBookings}) AND COALESCE(end_at, booked_end_time) > GREATEST(?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 HOUR))
          ${schedule.closure_end ? 'AND COALESCE(start_at, booked_start_time) < DATE_ADD(?, INTERVAL 1 DAY)' : ''}`,
          [id, schedule.closure_start, ...(schedule.closure_end ? [schedule.closure_end] : [])],
        );
        if (Number(conflicts.total))
          throw new ConflictException(
            `Có ${conflicts.total} đơn còn hiệu lực trùng lịch. Hãy xử lý các đơn này trước khi lưu.`,
          );
      }
      const status = before.status;
      const price_zone = await this.zone(dto.price_zone ?? before.price_zone,manager);
      await manager.query(
        `UPDATE apartments SET price_zone=?, name = ?, address = ?, hotline = ?, status = ?, closure_start = ?, closure_end = ? WHERE id = ?`,
        [
          price_zone,
          details.name,
          details.address,
          details.hotline,
          status,
          schedule.closure_start,
          schedule.closure_end,
          id,
        ],
      );
      return { before, after: { ...details, ...schedule, status, price_zone } };
    });
    await this.auditLogService.log({
      actor,
      action: 'UPDATE_BRANCH',
      entity_type: 'APARTMENT',
      entity_id: id,
      old_value: before,
      new_value: after,
    });
    return { success: true, message: 'Đã cập nhật chi nhánh.' };
  }

  private schedule(
    dto: UpdateBranchDto,
    current: { closure_start: string | null; closure_end: string | null },
  ) {
    const { operation } = dto;
    if (operation === undefined) {
      if (dto.closure_start !== undefined || dto.closure_end !== undefined)
        throw new BadRequestException('Chọn trạng thái chi nhánh.');
      return { closure_start: current.closure_start, closure_end: current.closure_end };
    }
    if (operation === 'active') return { closure_start: null, closure_end: null };
    if (operation !== 'maintenance' && operation !== 'temporarily_closed')
      throw new BadRequestException('Trạng thái chi nhánh không hợp lệ.');
    const today = bangkokDateString(new Date());
    const start = dto.closure_start ?? (operation === 'temporarily_closed' ? today : '');
    const end = dto.closure_end ?? null;
    if (!isBangkokDateOnly(start) || (start < today && start !== current.closure_start)) {
      throw new BadRequestException('Ngày bắt đầu phải hợp lệ và từ hôm nay trở đi.');
    }
    if (operation === 'maintenance' && (!end || !isBangkokDateOnly(end) || end < start)) {
      throw new BadRequestException('Ngày kết thúc bảo trì phải bằng hoặc sau ngày bắt đầu.');
    }
    if (operation === 'temporarily_closed' && end !== null)
      throw new BadRequestException('Tạm đóng cửa không có ngày kết thúc.');
    return { closure_start: start, closure_end: end };
  }
}
