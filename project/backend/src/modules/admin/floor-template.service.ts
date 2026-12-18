import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import {
  ensureGradeLink,
  liveStay,
  protectInventory,
  record,
  setRoomFeatures,
  templateItems,
  TemplateItem,
  validateTemplateItems,
} from './property.service';

interface Draft {
  id?: number;
  revision?: number;
  name: string;
  is_default: boolean;
  items: TemplateItem[];
}
interface Selection {
  draft?: Draft;
  linkedOnly?: boolean;
  revision: number;
  floors: number[];
  reset_room?: number;
  token?: string;
}

@Injectable()
export class FloorTemplateService {
  constructor(private db: DataSource) {}
  async list(branch: number) {
    const templates = await this.db.query(
      `SELECT t.*,(SELECT COUNT(*) FROM branch_floors f WHERE f.template_id=t.id) floor_count
      FROM floor_templates t WHERE apartment_id=? ORDER BY is_default DESC,name`,
      [branch],
    );
    const items = await this.db.query(
      `SELECT i.*,g.name grade FROM floor_template_items i JOIN room_grades g ON g.id=i.grade_id
      JOIN floor_templates t ON t.id=i.template_id WHERE t.apartment_id=? ORDER BY i.floor_position`,
      [branch],
    );
    return templates.map((t) => ({ ...t, items: items.filter((i) => i.template_id === t.id) }));
  }
  private async lock(m: EntityManager, branch: number) {
    if (!(await m.query('SELECT id FROM apartments WHERE id=? FOR UPDATE', [branch])).length)
      throw new NotFoundException('Không tìm thấy chi nhánh.');
  }
  async save(branch: number, data: Draft, actor: string) {
    return this.db.transaction(async (m) => {
      await this.lock(m, branch);
      return this.saveLocked(m, branch, data, actor, false);
    });
  }
  private async saveLocked(m: EntityManager, branch: number, data: Draft, actor: string, preview: boolean) {
    const name = typeof data?.name === 'string' ? data.name.trim() : '';
    if (
      !name ||
      name.length > 100 ||
      typeof data.is_default !== 'boolean' ||
      (data.id !== undefined && (!Number.isSafeInteger(data.id) || data.id <= 0))
    )
      throw new BadRequestException('Kiểm tra tên mẫu và thông tin mặc định.');
    await validateTemplateItems(m, data.items);
    const [old] = data.id
      ? await m.query('SELECT * FROM floor_templates WHERE apartment_id=? AND id=? FOR UPDATE', [
          branch,
          data.id,
        ])
      : [];
    if (data.id && (!old || old.revision !== data.revision))
      throw new ConflictException('Mẫu đã thay đổi. Tải lại danh sách.');
    if (
      (
        await m.query('SELECT id FROM floor_templates WHERE apartment_id=? AND name=? AND id<>?', [
          branch,
          name,
          data.id || 0,
        ])
      ).length
    )
      throw new ConflictException('Tên mẫu đã có trong chi nhánh.');
    if (preview) return { id: data.id, revision: old.revision + 1 };
    if (data.is_default)
      await m.query(
        'UPDATE floor_templates SET is_default=0,revision=revision+1 WHERE apartment_id=? AND is_default=1 AND id<>?',
        [branch, data.id || 0],
      );
    const values = [name, data.items.length, data.is_default];
    let id = data.id;
    if (old) {
      await m.query(
        'UPDATE floor_templates SET name=?,room_count=?,is_default=?,revision=revision+1 WHERE id=?',
        [...values, id],
      );
      await m.query('DELETE FROM floor_template_items WHERE template_id=?', [id]);
    } else {
      id = (
        await m.query(
          'INSERT INTO floor_templates(name,room_count,is_default,apartment_id) VALUES(?,?,?,?)',
          [...values, branch],
        )
      ).insertId;
    }
    await m.query(
      'INSERT INTO floor_template_items(template_id,floor_position,grade_id,feature_ids) VALUES ?',
      [
        data.items.map((i) => [
          id,
          i.floor_position,
          i.grade_id,
          JSON.stringify([...new Set(i.feature_ids)].sort((a, b) => a - b)),
        ]),
      ],
    );
    await record(m, actor, 'SAVE_FLOOR_TEMPLATE', 'APARTMENT', branch, old || null, {
      id,
      name,
      count: data.items.length,
    });
    return { id, revision: (old?.revision ?? 0) + 1 };
  }
  async remove(branch: number, id: number, revision: number, actor: string) {
    return this.db.transaction(async (m) => {
      await this.lock(m, branch);
      const [old] = await m.query(
        'SELECT * FROM floor_templates WHERE apartment_id=? AND id=? AND revision=? FOR UPDATE',
        [branch, id, revision],
      );
      if (!old) throw new ConflictException('Mẫu đã thay đổi. Tải lại danh sách.');
      await m.query('UPDATE branch_floors SET template_id=NULL,template_revision=NULL WHERE template_id=?', [
        id,
      ]);
      await m.query('DELETE FROM floor_templates WHERE id=?', [id]);
      await record(m, actor, 'DELETE_FLOOR_TEMPLATE', 'APARTMENT', branch, old, null);
      return { success: true };
    });
  }
  async apply(branch: number, id: number, data: Selection, actor: string, confirm: boolean) {
    const floors = data?.floors;
    if (
      !Array.isArray(floors) ||
      !floors.length ||
      !floors.every(Number.isInteger) ||
      new Set(floors).size !== floors.length ||
      (data.reset_room !== undefined && (!Number.isSafeInteger(data.reset_room) || data.reset_room < 1))
    )
      throw new BadRequestException('Chọn tầng hợp lệ.');
    return this.db.transaction(async (m) => {
      await this.lock(m, branch);
      const draft = data.draft;
      if (draft && (data.reset_room !== undefined || draft.id !== id || draft.revision !== data.revision))
        throw new BadRequestException('Mẫu chỉnh sửa không hợp lệ.');
      const revision = draft
        ? (await this.saveLocked(m, branch, draft, actor, !confirm)).revision
        : data.revision;
      const items = draft
        ? draft.items.map((i) => ({
            floor_position: i.floor_position,
            grade_id: i.grade_id,
            feature_ids: [...new Set(i.feature_ids)].sort((a, b) => a - b),
          }))
        : await templateItems(m, branch, id, data.revision);
      if (data.linkedOnly) {
        const linked = await m.query(
          'SELECT floor FROM branch_floors WHERE apartment_id=? AND template_id=? FOR UPDATE',
          [branch, id],
        );
        if (linked.length !== floors.length || linked.some((f) => !floors.includes(f.floor)))
          throw new ConflictException('Danh sách tầng dùng mẫu đã thay đổi. Hãy tải lại sơ đồ.');
      }
      const levels = await m.query(
        'SELECT * FROM branch_floors WHERE apartment_id=? AND floor IN (?) ORDER BY floor FOR UPDATE',
        [branch, floors],
      );
      if (levels.length !== floors.length) throw new BadRequestException('Tầng không thuộc chi nhánh.');
      const rooms = await m.query(
        `SELECT r.*,t.grade_id,t.name grade,
        (SELECT GROUP_CONCAT(feature_id ORDER BY feature_id) FROM room_feature_map WHERE room_id=r.room_id) features,
        EXISTS(SELECT 1 FROM room_blocks b WHERE b.room_id=r.room_id AND b.retirement_state='scheduled') pending
        FROM rooms r LEFT JOIN room_types t ON t.id=r.room_type_id
        WHERE r.apartment_id=? AND r.floor IN (?) AND r.deleted_at IS NULL ORDER BY r.floor,r.floor_position,r.room_id FOR UPDATE`,
        [branch, floors],
      );
      if (
        data.reset_room &&
        (levels.length !== 1 ||
          levels[0].template_id !== id ||
          !rooms.some((r) => r.room_id === data.reset_room))
      )
        throw new ConflictException('Phòng không thuộc tầng đang dùng mẫu.');
      const assigned = await m.query(
        `SELECT IF(d.id IS NULL,b.room_id,d.room_id) rid,b.booking_code FROM bookings b LEFT JOIN booking_rooms d ON d.bookings_id=b.id
        WHERE b.apartment_id=? AND ${liveStay} AND (b.booking_status='checked_in' OR COALESCE(b.end_at,b.booked_end_time)>NOW()) FOR UPDATE`,
        [branch],
      );
      const changes = [];
      const preview = [];
      for (const room of rooms) {
        if (data.reset_room && room.room_id !== data.reset_room) continue;
        const item = items[room.floor_position - 1];
        const booking = assigned.find((s) => s.rid === room.room_id);
        const different =
          item && (room.grade_id !== item.grade_id || (room.features || '') !== item.feature_ids.join());
        const skip = !room.floor_position
          ? 'Chưa xác định vị trí'
          : !item
            ? 'Ngoài mẫu'
            : Number(room.pending) === 1
              ? 'Đã lên lịch ngừng'
              : room.is_customized && !data.reset_room
                ? 'Tùy chỉnh riêng'
                : different && (room.status === 'occupied' || booking)
                  ? booking
                    ? 'Đơn ' + booking.booking_code
                    : 'Đang có khách'
                  : null;
        preview.push({
          id: room.room_id,
          number: room.room_number,
          floor: room.floor,
          position: room.floor_position,
          before: room.grade,
          features: room.features,
          after: item?.grade_id,
          skip,
          changed: !!different,
          version: room.updated_at,
        });
        if (!skip && (different || data.reset_room)) changes.push({ room, item });
      }
      if (data.reset_room && !changes.length)
        throw new ConflictException(preview[0]?.skip || 'Không thể khôi phục.');
      const displaced = changes.filter((c) => c.room.grade_id !== c.item.grade_id).map((c) => c.room);
      let warning: string | undefined;
      try {
        await protectInventory(m, branch, displaced);
      } catch (e) {
        if (confirm || !(e instanceof ConflictException)) throw e;
        warning = e.message;
      }
      const token = createHash('sha256')
        .update(
          JSON.stringify([
            actor,
            branch,
            id,
            revision,
            draft?.name,
            draft?.is_default,
            data.linkedOnly,
            levels,
            items,
            preview,
            data.reset_room,
            warning,
          ]),
        )
        .digest('hex');
      if (!confirm) return { token, rooms: preview, warning };
      if (data.token !== token)
        throw new ConflictException('Dữ liệu đã thay đổi. Kiểm tra lại trước khi áp dụng.');
      const links = new Map<number, number>();
      for (const { room, item } of changes) {
        if (!links.has(item.grade_id))
          links.set(item.grade_id, await ensureGradeLink(m, branch, item.grade_id));
        await m.query('UPDATE rooms SET room_type_id=?,is_customized=0,updated_at=NOW(6) WHERE room_id=?', [
          links.get(item.grade_id),
          room.room_id,
        ]);
        await setRoomFeatures(m, room.room_id, item.feature_ids);
        await record(
          m,
          actor,
          'APPLY_FLOOR_TEMPLATE',
          'ROOMS',
          room.room_id,
          { grade_id: room.grade_id, features: room.features },
          { template_id: id, ...item },
        );
      }
      if (!data.reset_room) {
        await m.query(
          'UPDATE branch_floors SET template_id=?,template_revision=? WHERE apartment_id=? AND floor IN (?)',
          [id, revision, branch, floors],
        );
        await record(m, actor, 'LINK_FLOOR_TEMPLATE', 'APARTMENT', branch, null, {
          id,
          floors,
          revision,
        });
      }
      return { updated: changes.length, skipped: preview.filter((p) => p.skip).length };
    });
  }
}
