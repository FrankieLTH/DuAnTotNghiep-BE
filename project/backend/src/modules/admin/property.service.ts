import { bedCapacity } from '@shared/occupancy';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { normalizeRoomNumber, roomNumberCanonicalKey } from '@shared/rooms';
import { StaffContext } from '../../common/config/permissions.config';
import { storeRoomImageUploads, UploadedRoomImage } from '../rooms/room-image-files';

export type FloorInput = {
  floor: number;
  label: string;
  numbers: string[];
  hidden?: boolean;
  template_id?: number | null;
  template_revision?: number;
  assignments?: TemplateItem[];
};
export const liveStay = `(b.booking_status IN ('confirmed','checked_in') OR
  (b.booking_status IN ('pending_payment','draft') AND (b.hold_expires_at IS NULL OR b.hold_expires_at > NOW())))`;

function check(valid: unknown, message: string) {
  if (!valid) throw new BadRequestException(message);
}
function ids(values: number[]) {
  check(
    Array.isArray(values) && values.every((v) => Number.isSafeInteger(v) && v > 0),
    'Mã danh mục không hợp lệ.',
  );
  return [...new Set(values)];
}
export async function record(
  m: EntityManager,
  actor: string,
  action: string,
  kind: string,
  id: number,
  before: unknown,
  after: unknown,
) {
  await m.query(
    'INSERT INTO audit_logs(actor,action,entity_type,entity_id,old_value,new_value) VALUES(?,?,?,?,?,?)',
    [actor, action, kind, id, JSON.stringify(before), JSON.stringify(after)],
  );
}

export function validateFloorDefault(count: number) {
  check(Number.isInteger(count) && count >= 0 && count <= 500, 'Quy ước phải từ 0 đến 500 phòng mỗi tầng.');
}

export async function ensureGradeLink(m: EntityManager, branch: number, grade_id: number): Promise<number> {
  let typeId: number;
  check(Number.isSafeInteger(grade_id) && grade_id > 0, 'Mã hạng không hợp lệ.');
  const [grade] = await m.query('SELECT * FROM room_grades WHERE id=? AND is_active=1 FOR UPDATE', [
    grade_id,
  ]);
  check(grade, 'Hạng đã ẩn hoặc không tồn tại.');
  const [link] = await m.query('SELECT id FROM room_type_links WHERE grade_id=? AND apartment_id=?', [
    grade_id,
    branch,
  ]);
  if (link) typeId = link.id;
  else {
    const res = await m.query(
      `INSERT INTO room_type_links(grade_id,apartment_id,name,base_price,max_occupancy)
            SELECT id,?,name,base_price,max_occupancy FROM room_grades WHERE id=?`,
      [branch, grade_id],
    );
    typeId = res.insertId;
    await syncMedia(m, typeId, grade.images, grade.amenity_ids);
  }
  return typeId;
}

export type TemplateItem = { floor_position: number; grade_id: number; feature_ids: number[] };
export async function templateItems(m: EntityManager, branch: number, id: number, revision: number) {
  const [template] = await m.query('SELECT * FROM floor_templates WHERE id=? AND apartment_id=? FOR UPDATE', [
    id,
    branch,
  ]);
  if (!template || template.revision !== revision)
    throw new ConflictException('Mẫu tầng đã thay đổi. Hãy mở lại danh sách.');
  const items: TemplateItem[] = await m.query(
    'SELECT * FROM floor_template_items WHERE template_id=? ORDER BY floor_position',
    [id],
  );
  await validateTemplateItems(m, items);
  return items;
}

export async function validateTemplateItems(m: EntityManager, items: TemplateItem[]) {
  check(
    Array.isArray(items) &&
      items.length > 0 &&
      items.length <= 500 &&
      items.every((x, i) => x?.floor_position === i + 1 && Array.isArray(x.feature_ids)),
    'Mẫu cần từ 1 đến 500 vị trí liên tiếp.',
  );
  const grades = ids(items.map((x) => x.grade_id));
  const features = ids(items.flatMap((x) => x.feature_ids));
  check(
    (await m.query('SELECT id FROM room_grades WHERE id IN (?) AND is_active=1 FOR SHARE', [grades]))
      .length === grades.length,
    'Có vị trí chưa gán hạng hoặc hạng đã ẩn.',
  );
  if (features.length)
    check(
      (await m.query('SELECT id FROM room_features WHERE id IN (?) AND is_active=1 FOR SHARE', [features]))
        .length === features.length,
      'Đặc điểm không còn hoạt động. Hãy cập nhật mẫu.',
    );
}

export async function setRoomFeatures(m: EntityManager, id: number, features: number[]) {
  await m.query('UPDATE physical_room_features SET enabled=0 WHERE room_id=?', [id]);
  if (features.length)
    await m.query(
      'INSERT INTO physical_room_features(room_id,feature_id) VALUES ? ON DUPLICATE KEY UPDATE enabled=1',
      [[...new Set(features)].map((fid) => [id, fid])],
    );
}

type InitialChoice = { grade_id: number; feature_ids: number[] };
export type InitialPlan = {
  common: (InitialChoice | null)[];
  overrides: Record<string, Record<string, InitialChoice>>;
};

// Only called inside the creation transaction, before any room can be booked.
export async function assignNewBranch(m: EntityManager, branch: number, plan: InitialPlan, actor: string) {
  const { common, overrides } = plan;
  check(
    Array.isArray(common) && common.length <= 500 && overrides && typeof overrides === 'object',
    'Quy ước tầng không hợp lệ.',
  );
  const rooms = await m.query(
    'SELECT room_id,floor,floor_position FROM rooms WHERE apartment_id=? ORDER BY floor,floor_position FOR UPDATE',
    [branch],
  );
  const choices = common.filter(Boolean);
  for (const [floor, positions] of Object.entries(overrides)) {
    check(positions && typeof positions === 'object', 'Thiếu vị trí phòng.');
    for (const [pos, item] of Object.entries(positions)) {
      check(
        item && rooms.some((r) => String(r.floor) === floor && String(r.floor_position) === pos),
        'Vị trí tùy chỉnh không tồn tại.',
      );
      choices.push(item);
    }
  }
  if (!choices.length) return;
  const normalized = choices.map((item, i) => ({
    grade_id: item.grade_id,
    feature_ids: item.feature_ids,
    floor_position: i + 1,
  }));
  for (let i = 0; i < normalized.length; i += 500)
    await validateTemplateItems(
      m,
      normalized.slice(i, i + 500).map((x, j) => ({ ...x, floor_position: j + 1 })),
    );
  const links = new Map<number, number>();
  for (const id of ids(choices.map((x) => x.grade_id))) links.set(id, await ensureGradeLink(m, branch, id));
  const features: number[][] = [];
  for (const r of rooms) {
    const custom = overrides[r.floor]?.[r.floor_position];
    const item = custom ?? common[r.floor_position - 1];
    if (!item) continue;
    await m.query('UPDATE rooms SET room_type_id=?,is_customized=? WHERE room_id=?', [
      links.get(item.grade_id),
      !!custom,
      r.room_id,
    ]);
    for (const fid of ids(item.feature_ids)) features.push([r.room_id, fid]);
  }
  if (features.length)
    await m.query('INSERT INTO physical_room_features(room_id,feature_id) VALUES ?', [features]);
  if (common.length && common.every(Boolean)) {
    const { insertId } = await m.query(
      "INSERT INTO floor_templates(name,room_count,is_default,apartment_id) VALUES('Quy ước chung',?,1,?)",
      [common.length, branch],
    );
    await m.query(
      'INSERT INTO floor_template_items(template_id,floor_position,grade_id,feature_ids) VALUES ?',
      [
        common.map((x, i) => [
          insertId,
          i + 1,
          x.grade_id,
          JSON.stringify(ids(x.feature_ids).sort((a, b) => a - b)),
        ]),
      ],
    );
    await m.query(
      'UPDATE branch_floors SET template_id=?,template_revision=1 WHERE apartment_id=? AND is_hidden=0',
      [insertId, branch],
    );
  }
  await record(m, actor, 'INITIAL_ROOM_GRADES', 'APARTMENT', branch, null, plan);
}

export async function applyFloors(
  m: EntityManager,
  branch: number,
  floors: FloorInput[],
  actor: string,
  ordered = false,
) {
  check(Array.isArray(floors) && floors.length && floors.length <= 100, 'Cần từ 1 đến 100 tầng.');
  const existing = await m.query(
    'SELECT room_number,deleted_at,floor,floor_position FROM rooms WHERE apartment_id=? FOR UPDATE',
    [branch],
  );
  const used = new Set(existing.map((r) => roomNumberCanonicalKey(r.room_number)));
  let total = existing.filter((r) => !r.deleted_at).length;
  const [defaultTemplate] = floors.some((f) => f && f.template_id === undefined)
    ? await m.query('SELECT id,revision FROM floor_templates WHERE apartment_id=? AND is_default=1', [branch])
    : [];
  const links = new Map<number, number>();
  const seen = new Set<number>();
  for (const f of floors) {
    check(
      f &&
        Number.isInteger(f.floor) &&
        Math.abs(f.floor) <= 999 &&
        !seen.has(f.floor) &&
        typeof f.label === 'string' &&
        f.label.trim() &&
        f.label.length <= 80 &&
        Array.isArray(f.numbers) &&
        f.numbers.length <= 500 &&
        (f.hidden === undefined || typeof f.hidden === 'boolean'),
      'Kiểm tra tên, số tầng trùng hoặc số phòng (tối đa 500 mỗi chi nhánh).',
    );
    total += f.numbers.length;
    check(total <= 500, 'Mỗi chi nhánh có tối đa 500 phòng, bao gồm phòng đang ẩn.');
    seen.add(f.floor);
    const [prior] = await m.query('SELECT * FROM branch_floors WHERE apartment_id=? AND floor=?', [
      branch,
      f.floor,
    ]);
    const hidden = f.hidden ?? !!prior?.is_hidden;
    await m.query(
      `INSERT INTO branch_floors(apartment_id,floor,label,is_hidden) VALUES(?,?,?,?)
      ON DUPLICATE KEY UPDATE label=VALUES(label),is_hidden=VALUES(is_hidden)`,
      [branch, f.floor, f.label.trim(), hidden],
    );
    if (prior && hidden !== !!prior.is_hidden) {
      const rows = await m.query(
        'SELECT * FROM rooms WHERE apartment_id=? AND floor=? AND deleted_at IS NULL FOR UPDATE',
        [branch, f.floor],
      );
      if (hidden) await protectInventory(m, branch, rows);
      await m.query('UPDATE rooms SET is_hidden=(hidden_direct OR ?) WHERE apartment_id=? AND floor=?', [
        hidden,
        branch,
        f.floor,
      ]);
    }
    const templateId = f.template_id === undefined && !prior ? defaultTemplate?.id : f.template_id;
    const revision = f.template_id === undefined ? defaultTemplate?.revision : f.template_revision;
    if (templateId != null && prior)
      throw new ConflictException('Tầng đã tồn tại. Áp dụng mẫu trong Quản lý phòng.');
    const items = templateId != null ? await templateItems(m, branch, templateId, revision) : [];
    const edits = f.assignments ?? [];
    check(Array.isArray(edits) && edits.length <= f.numbers.length, 'Danh sách gán phòng không hợp lệ.');
    if (edits.length) {
      if (prior) throw new ConflictException('Chỉ được tùy chỉnh phòng của tầng mới. Hãy tải lại sơ đồ.');
      const positions = new Set(edits.map((x) => x?.floor_position));
      check(
        positions.size === edits.length &&
          [...positions].every((n) => Number.isInteger(n) && n > 0 && n <= f.numbers.length),
        'Vị trí phòng trùng hoặc nằm ngoài tầng mới.',
      );
      await validateTemplateItems(
        m,
        edits.map((x, i) => ({ ...x, floor_position: i + 1 })),
      );
    }
    if (items.length) {
      check(items.length === f.numbers.length, 'Số phòng tầng mới không khớp với mẫu.');
      await m.query(
        'UPDATE branch_floors SET template_id=?,template_revision=? WHERE apartment_id=? AND floor=?',
        [templateId, revision, branch, f.floor],
      );
    }
    const edited = new Map(edits.map((item) => [item.floor_position, item]));
    const effective = f.numbers.map((_, i) => edited.get(i + 1) ?? items[i]);
    for (const x of effective)
      if (x && !links.has(x.grade_id)) links.set(x.grade_id, await ensureGradeLink(m, branch, x.grade_id));
    const positions = new Set(existing.filter((r) => r.floor === f.floor).map((r) => r.floor_position));
    let next = 1;
    const additions = f.numbers.map((raw, i) => {
      const number = normalizeRoomNumber(raw);
      check(typeof raw === 'string' && number && number.length <= 40, 'Mã phòng không hợp lệ.');
      const key = roomNumberCanonicalKey(number);
      if (used.has(key))
        throw new ConflictException('Trùng mã phòng ' + number + '. Kiểm tra cả phòng đang ẩn.');
      used.add(key);
      // Infer only at creation. Never renumber remaining rooms after a rename or retirement.
      const suffix = number.match(/(\d{2})$/);
      const inferred =
        suffix && number.slice(0, -2).replace(/^[A-Z]+/, '') === String(f.floor) ? Number(suffix[1]) : 0;
      while (positions.has(next)) next++;
      const position =
        ordered || items.length || edits.length
          ? i + 1
          : inferred && !positions.has(inferred)
            ? inferred
            : next;
      positions.add(position);
      const item = effective[i];
      const original = items[i];
      const customized =
        !!original &&
        (item.grade_id !== original.grade_id ||
          ids(item.feature_ids)
            .sort((a, b) => a - b)
            .join() !== original.feature_ids.join());
      return [branch, f.floor, number, hidden, position, item ? links.get(item.grade_id) : null, customized];
    });
    if (additions.length)
      await m.query(
        'INSERT INTO rooms(apartment_id,floor,room_number,is_hidden,floor_position,room_type_id,is_customized) VALUES ?',
        [additions],
      );
    if (effective.some((x) => x?.feature_ids.length)) {
      const created = await m.query(
        'SELECT room_id,floor_position FROM rooms WHERE apartment_id=? AND floor=?',
        [branch, f.floor],
      );
      for (const r of created)
        if (effective[r.floor_position - 1]?.feature_ids.length)
          await setRoomFeatures(m, r.room_id, effective[r.floor_position - 1].feature_ids);
    }
    await record(m, actor, 'CONFIGURE_FLOOR', 'APARTMENT', branch, prior || null, f);
  }
}

// Check all affected slots together, including sold capacity without a room number.
export async function protectInventory(
  m: EntityManager,
  branch: number,
  removed: any[],
  from?: string,
  until?: string,
  plan?: Array<{ id: number; source: number; move?: { id: number } }>,
) {
  if (!removed.length) return;
  const excluded = new Set(removed.map((r) => r.room_id));
  const types = [...new Set(removed.map((r) => r.room_type_id).filter(Boolean))];
  if (!types.length) return;
  const current = await m.query(
    `SELECT b.id booking_id,COALESCE(br.room_id,IF(br.id IS NULL,b.room_id,NULL)) rid,
    COALESCE(br.room_types_id,b.room_type_id) tid,COALESCE(b.start_at,b.booked_start_time) s,
    COALESCE(b.end_at,b.booked_end_time) e,b.booking_code
    FROM bookings b LEFT JOIN booking_rooms br ON br.bookings_id=b.id WHERE b.apartment_id=? AND ${liveStay}
    AND (b.booking_status='checked_in' OR COALESCE(b.end_at,b.booked_end_time)>NOW())
    AND (? IS NULL OR COALESCE(b.end_at,b.booked_end_time)>?) AND (? IS NULL OR COALESCE(b.start_at,b.booked_start_time)<?)
    FOR UPDATE`,
    [branch, from || null, from || null, until || null, until || null],
  );
  const slots = plan
    ? current.flatMap((s) => {
        const change = plan.find((p) => p.id === s.booking_id && p.source === s.rid);
        if (!change) return [s];
        return change.move ? [{ ...s, rid: change.move.id }] : [];
      })
    : current;
  for (const s of slots)
    if (excluded.has(s.rid)) throw new ConflictException('Phòng đang gắn với đơn ' + s.booking_code + '.');
  const available = await m.query(
    `SELECT room_id,room_type_id FROM rooms WHERE apartment_id=? AND room_type_id IN (?)
    AND is_hidden=0 AND deleted_at IS NULL AND status NOT IN ('maintenance','inactive') FOR UPDATE`,
    [branch, types],
  );
  const blocks = await m.query(
    `SELECT rb.* FROM room_blocks rb JOIN rooms r ON r.room_id=rb.room_id WHERE r.apartment_id=? AND (rb.to_at IS NULL OR rb.to_at>NOW())`,
    [branch],
  );
  for (const slot of slots.filter((s) => !s.rid && types.includes(s.tid))) {
    const overlap = slots.filter((s) => s.tid === slot.tid && s.s < slot.e && s.e > slot.s);
    const free = available.filter(
      (r) =>
        r.room_type_id === slot.tid &&
        !excluded.has(r.room_id) &&
        !overlap.some((s) => s.rid === r.room_id) &&
        !blocks.some((b) => b.room_id === r.room_id && b.from_at < slot.e && (!b.to_at || b.to_at > slot.s)),
    );
    const peak = Math.max(
      ...overlap.map((point) => overlap.filter((s) => !s.rid && s.s <= point.s && s.e > point.s).length),
    );
    if (free.length < peak)
      throw new ConflictException(
        'Không đủ phòng cho các đơn chưa phân phòng, gồm ' + slot.booking_code + '.',
      );
  }
}

async function syncMedia(m: EntityManager, link: number, images: string[], amenities: number[]) {
  // Preserve detached rows. Room-specific media are independent.
  await m.query('UPDATE room_images SET room_types_id=NULL WHERE room_types_id=? AND room_id IS NULL', [
    link,
  ]);
  await m.query('UPDATE room_amenities SET room_types_id=NULL WHERE room_types_id=? AND room_id IS NULL', [
    link,
  ]);
  if (images.length)
    await m.query('INSERT INTO room_images(room_types_id,image_url) VALUES ?', [
      images.map((url) => [link, url]),
    ]);
  if (amenities.length)
    await m.query('INSERT INTO room_amenities(room_types_id,amenity_id) VALUES ?', [
      amenities.map((id) => [link, id]),
    ]);
}

@Injectable()
export class PropertyService {
  constructor(private db: DataSource) {}

  grades() {
    return this.db.query(`SELECT g.*, COUNT(r.room_id) total_rooms,COUNT(DISTINCT r.apartment_id) branches
      FROM room_grades g LEFT JOIN room_type_links l ON l.grade_id=g.id
      LEFT JOIN rooms r ON r.room_type_id=l.id AND r.deleted_at IS NULL GROUP BY g.id ORDER BY g.is_active DESC,g.name`);
  }

  gradeRooms(id: number) {
    return this.db.query(
      `SELECT a.id AS branch_id, a.name AS branch_name, a.branch_code,
              r.room_id, r.room_number, r.floor, f.label AS floor_label, r.is_hidden
       FROM room_type_links l
       JOIN rooms r ON r.room_type_id=l.id AND r.deleted_at IS NULL
       JOIN apartments a ON a.id=r.apartment_id
       LEFT JOIN branch_floors f ON f.apartment_id=r.apartment_id AND f.floor=r.floor
       WHERE l.grade_id=?
       ORDER BY a.name, a.id, r.floor, r.floor_position, r.room_number, r.room_id`,
      [id],
    );
  }

  amenities() {
    return this.db.query(
      'SELECT id,name,category,is_active FROM amenities ORDER BY is_active DESC,category,name,id',
    );
  }

  async saveAmenity(data: { name?: string; category?: string | null }, actor: string, id?: number) {
    const name = typeof data.name === 'string' ? data.name.trim() : '';
    const category =
      typeof data.category === 'string' ? data.category.trim() || null : (data.category ?? null);
    check(name && name.length <= 255, 'Tên tiện ích phải có từ 1 đến 255 ký tự.');
    check(
      category === null || (typeof category === 'string' && category.length <= 255),
      'Nhóm tiện ích không hợp lệ.',
    );
    return this.db.transaction(async (m) => {
      const [old] = id ? await m.query('SELECT * FROM amenities WHERE id=? FOR UPDATE', [id]) : [];
      if (id && !old) throw new NotFoundException('Không tìm thấy tiện ích.');
      const [duplicate] = await m.query(
        'SELECT id FROM amenities WHERE LOWER(TRIM(name))=LOWER(?) AND id<>? LIMIT 1 FOR UPDATE',
        [name, id || 0],
      );
      if (duplicate) throw new ConflictException('Tên tiện ích đã tồn tại.');
      const result = old
        ? await m.query('UPDATE amenities SET name=?,category=? WHERE id=?', [name, category, id])
        : await m.query('INSERT INTO amenities(name,category) VALUES(?,?)', [name, category]);
      const saved = { id: id || result.insertId, name, category, is_active: old ? !!old.is_active : true };
      await record(
        m,
        actor,
        old ? 'UPDATE_AMENITY' : 'CREATE_AMENITY',
        'AMENITIES',
        saved.id,
        old || null,
        saved,
      );
      return saved;
    });
  }

  async setAmenityVisibility(id: number, isActive: boolean, actor: string) {
    check(typeof isActive === 'boolean', 'Trạng thái tiện ích không hợp lệ.');
    return this.db.transaction(async (m) => {
      const [old] = await m.query('SELECT * FROM amenities WHERE id=? FOR UPDATE', [id]);
      if (!old) throw new NotFoundException('Không tìm thấy tiện ích.');
      const saved = { ...old, is_active: isActive };
      if (!!old.is_active !== isActive) {
        await m.query('UPDATE amenities SET is_active=? WHERE id=?', [isActive, id]);
        await record(m, actor, isActive ? 'SHOW_AMENITY' : 'HIDE_AMENITY', 'AMENITIES', id, old, saved);
      }
      return saved;
    });
  }

  async grade(data: any, files: UploadedRoomImage[], actor: string) {
    if (data.single_beds !== undefined || data.double_beds !== undefined) {
      const capacity = bedCapacity(data.single_beds, data.double_beds);
      check(!!capacity, 'Nhập số giường nguyên không âm, tổng ít nhất một giường.');
      Object.assign(data, capacity);
    }
    const { id, code, name, bed_config, description = '', is_active, revision } = data;
    check(
      typeof code === 'string' &&
        /^[a-z0-9_-]{1,32}$/i.test(code) &&
        typeof name === 'string' &&
        name.trim() &&
        name.length <= 255 &&
        typeof bed_config === 'string' &&
        bed_config.trim() &&
        bed_config.length <= 255 &&
        typeof description === 'string' &&
        description.length <= 12000 &&
        typeof is_active === 'boolean',
      'Kiểm tra mã, tên, mô tả và thông tin giường.',
    );
    const columns = [
      'base_price',
      'max_occupancy',
      'child_capacity',
      'max_extra_beds',
      'extra_bed_price',
      'child_surcharge',
      'area',
    ];
    for (const [i, k] of columns.entries())
      check(
        Number.isSafeInteger(data[k]) &&
          data[k] >= ([0, 1, 6].includes(i) ? 1 : 0) &&
          data[k] <= ([0, 4, 5].includes(i) ? 9999999999 : 10000),
        'Giá, diện tích và sức chứa phải là số nguyên hợp lệ.',
      );
    const amenities = ids(data.amenity_ids);
    check(
      Array.isArray(data.images) &&
        data.images.every(
          (v) =>
            typeof v === 'string' && v.length <= 255 && /^(https?:\/\/[^\s]+|\/(?!\/)[^\s\\]+)$/i.test(v),
        ),
      'Đường dẫn ảnh không hợp lệ.',
    );
    const images = [...new Set<string>([...data.images, ...files.map((f) => f.url)])];
    return this.db.transaction(async (m) => {
      check(id === undefined || (Number.isInteger(id) && id > 0), 'Mã hạng không hợp lệ.');
      const [old] = id ? await m.query('SELECT * FROM room_grades WHERE id=? FOR UPDATE', [id]) : [];
      if (id && (!old || old.revision !== revision))
        throw new ConflictException('Hạng đã thay đổi. Vui lòng tải lại.');
      if ((await m.query('SELECT id FROM room_grades WHERE code=? AND id<>?', [code, id || 0])).length)
        throw new ConflictException('Trùng mã hạng phòng.');
      if (amenities.length) {
        const allowed: { id: number; is_active: number }[] = await m.query(
          'SELECT id,is_active FROM amenities WHERE id IN (?) FOR SHARE',
          [amenities],
        );
        const existing: number[] = old?.amenity_ids ?? [];
        check(
          allowed.length === amenities.length && allowed.every((a) => a.is_active || existing.includes(a.id)),
          'Tiện ích đã ẩn hoặc không tồn tại. Vui lòng tải lại danh mục.',
        );
      }
      const values = {
        code: code.toUpperCase(),
        name: name.trim(),
        bed_config,
        description,
        is_active,
        ...Object.fromEntries(columns.map((k) => [k, data[k]])),
        images: JSON.stringify(images),
        amenity_ids: JSON.stringify(amenities),
      };
      await storeRoomImageUploads(m, files);
      const fields = Object.keys(values)
        .map((k) => k + '=?')
        .join(',');
      const result = old
        ? await m.query('UPDATE room_grades SET ' + fields + ',revision=revision+1 WHERE id=?', [
            ...Object.values(values),
            id,
          ])
        : await m.query('INSERT INTO room_grades SET ' + fields, Object.values(values));
      if (
        old &&
        (JSON.stringify(old.images) !== values.images ||
          JSON.stringify(old.amenity_ids) !== values.amenity_ids)
      ) {
        for (const link of await m.query('SELECT id FROM room_type_links WHERE grade_id=?', [id]))
          await syncMedia(m, link.id, images, amenities);
      }
      await record(
        m,
        actor,
        old ? 'UPDATE_GRADE' : 'CREATE_GRADE',
        'GRADE',
        id || result.insertId,
        old || null,
        values,
      );
      return { id: id || result.insertId };
    });
  }

  async board(branch: number, staff: StaffContext) {
    if (staff.role !== 'admin' && staff.apartmentId !== branch) throw new ForbiddenException();
    const q = (sql: string) => this.db.query(sql, [branch]);
    const [floors, rooms, slots, blocks, history, features] = await Promise.all([
      q('SELECT * FROM branch_floors WHERE apartment_id=? ORDER BY floor ASC'),
      q(`SELECT r.*,t.grade_id,t.name grade,t.base_price,t.max_occupancy,t.child_capacity,t.bed_config,t.area,t.is_active,
        (SELECT GROUP_CONCAT(f.name SEPARATOR ', ') FROM room_amenities ra JOIN amenities f ON f.id=ra.amenity_id AND f.is_active=1 WHERE ra.room_types_id=t.id) common_features,
        (SELECT GROUP_CONCAT(feature_id) FROM room_feature_map WHERE room_id=r.room_id) features
        FROM rooms r LEFT JOIN room_types t ON t.id=r.room_type_id WHERE r.apartment_id=? AND r.deleted_at IS NULL ORDER BY r.room_number`),
      q(`SELECT b.booking_code,b.booking_status,b.booking_type,COALESCE(b.start_at,b.booked_start_time) start_at,COALESCE(b.end_at,b.booked_end_time) end_at,
        IF(br.id IS NULL,b.room_id,br.room_id) room_id,t.name grade FROM bookings b LEFT JOIN booking_rooms br ON br.bookings_id=b.id
        LEFT JOIN room_types t ON t.id=COALESCE(br.room_types_id,b.room_type_id) WHERE b.apartment_id=? AND ${liveStay} ORDER BY start_at`),
      q(
        `SELECT rb.* FROM room_blocks rb JOIN rooms r ON r.room_id=rb.room_id WHERE r.apartment_id=? AND (rb.to_at IS NULL OR rb.to_at>NOW()) ORDER BY rb.from_at`,
      ),
      q(`SELECT l.actor,l.action,l.created_at,l.entity_id,l.old_value,l.new_value FROM audit_logs l JOIN rooms r ON r.room_id=l.entity_id
        WHERE r.apartment_id=? AND l.entity_type='ROOMS' ORDER BY l.id DESC LIMIT 300`),
      this.db.query('SELECT id,name FROM room_features WHERE is_active=1 ORDER BY name'),
    ]);
    return { floors, rooms, slots, blocks, history, features };
  }

  async configure(branch: number, data: any, actor: string) {
    return this.db.transaction(async (m) => {
      const [a] = await m.query('SELECT * FROM apartments WHERE id=? FOR UPDATE', [branch]);
      check(
        [data.rooms, data.floors, data.visibility].filter((v) => v !== undefined).length === 1,
        'Chọn một thao tác cấu hình.',
      );
      if (!a) throw new NotFoundException();
      if (data.floors) {
        if (data.rooms_per_floor != null && a.rooms_per_floor == null) {
          validateFloorDefault(data.rooms_per_floor);
          await m.query('UPDATE apartments SET rooms_per_floor=? WHERE id=?', [data.rooms_per_floor, branch]);
        }
        await applyFloors(m, branch, data.floors, actor);
      }
      if (data.visibility !== undefined) {
        check(['active', 'hidden'].includes(data.visibility), 'Trạng thái không hợp lệ.');
        if (data.visibility === 'active')
          check(
            (
              await m.query(
                `SELECT r.room_id FROM rooms r JOIN room_types t ON t.id=r.room_type_id
          WHERE r.apartment_id=? AND t.is_active=1 AND r.is_hidden=0 AND r.deleted_at IS NULL AND r.status='available' AND t.base_price>0 LIMIT 1`,
                [branch],
              )
            ).length,
            'Cần ít nhất một phòng đã gán hạng có thể mở bán.',
          );
        await m.query('UPDATE apartments SET status=? WHERE id=?', [data.visibility, branch]);
        await record(m, actor, 'BRANCH_VISIBILITY', 'APARTMENT', branch, a.status, data.visibility);
      }
      if (!data.rooms) return { success: true };
      check(Array.isArray(data.rooms) && data.rooms.length, 'Chọn phòng.');
      const selected = ids(data.rooms.map((r) => r?.id));
      const rows = await m.query(
        'SELECT * FROM rooms WHERE apartment_id=? AND room_id IN (?) AND deleted_at IS NULL ORDER BY room_id FOR UPDATE',
        [branch, selected],
      );
      check(rows.length === data.rooms.length, 'Có phòng ngoài chi nhánh hoặc bị trùng.');
      for (const row of rows)
        if (!data.rooms.some((r) => r.id === row.room_id && r.version === row.updated_at.toISOString()))
          throw new ConflictException('Phòng đã thay đổi, vui lòng tải lại.');
      const { grade_id, hidden, feature_ids, room_number, note, floor } = data;
      check(hidden === undefined || typeof hidden === 'boolean', 'Trạng thái ẩn không hợp lệ.');
      let typeId: number | undefined;
      if (grade_id !== undefined) {
        typeId = await ensureGradeLink(m, branch, grade_id);
      }
      const features = feature_ids === undefined ? undefined : ids(feature_ids);
      if (features?.length)
        check(
          (await m.query('SELECT id FROM room_features WHERE id IN (?) AND is_active=1', [features]))
            .length === features.length,
          'Tiện ích không hợp lệ.',
        );
      const targetFloor =
        floor === undefined
          ? null
          : (
              await m.query('SELECT * FROM branch_floors WHERE apartment_id=? AND floor=?', [branch, floor])
            )[0];
      if (floor !== undefined) check(targetFloor && Number.isInteger(floor), 'Tầng không tồn tại.');
      await protectInventory(
        m,
        branch,
        rows.filter((r) => hidden || targetFloor?.is_hidden || (typeId && typeId !== r.room_type_id)),
      );
      for (const row of rows) {
        const changes: any = {};
        if (typeId) changes.room_type_id = typeId;
        if (note !== undefined) {
          check(typeof note === 'string' && note.length <= 2000, 'Ghi chú quá dài.');
          changes.note = note;
        }
        if (room_number !== undefined) {
          check(
            rows.length === 1 &&
              typeof room_number === 'string' &&
              normalizeRoomNumber(room_number) &&
              room_number.length <= 40,
            'Kiểm tra mã phòng.',
          );
          const others = await m.query('SELECT room_number FROM rooms WHERE apartment_id=? AND room_id<>?', [
            branch,
            row.room_id,
          ]);
          if (
            others.some((o) => roomNumberCanonicalKey(o.room_number) === roomNumberCanonicalKey(room_number))
          )
            throw new ConflictException('Trùng số phòng.');
          changes.room_number = normalizeRoomNumber(room_number);
        }
        if (targetFloor) changes.floor = floor;
        const prior = await m.query(
          'SELECT feature_id FROM room_feature_map WHERE room_id=? ORDER BY feature_id',
          [row.room_id],
        );
        if (data.floor_position !== undefined || (targetFloor && floor !== row.floor)) {
          const position = data.floor_position === undefined ? row.floor_position : data.floor_position;
          check(
            rows.length === 1 &&
              (position === null || (Number.isInteger(position) && position > 0 && position <= 65535)),
            'Vị trí phòng không hợp lệ.',
          );
          if (
            position &&
            (
              await m.query(
                'SELECT room_id FROM rooms WHERE apartment_id=? AND floor=? AND floor_position=? AND room_id<>?',
                [branch, floor ?? row.floor, position, row.room_id],
              )
            ).length
          )
            throw new ConflictException('Vị trí đã được dùng trên tầng này, kể cả phòng đã ngừng.');
          changes.floor_position = position;
        }
        const [owner] = await m.query(
          'SELECT template_id FROM branch_floors WHERE apartment_id=? AND floor=?',
          [branch, floor ?? row.floor],
        );
        if (data.customized === false && !owner?.template_id && row.is_customized)
          changes.is_customized = false;
        if (
          data.customized === true ||
          (owner?.template_id &&
            ((typeId && typeId !== row.room_type_id) ||
              (features &&
                prior.map((x) => x.feature_id).join() !== [...features].sort((a, b) => a - b).join()) ||
              (floor !== undefined && floor !== row.floor) ||
              (data.floor_position !== undefined && data.floor_position !== row.floor_position)))
        )
          changes.is_customized = true;
        if (hidden !== undefined) changes.hidden_direct = hidden;
        const [layer] = await m.query(
          'SELECT is_hidden FROM branch_floors WHERE apartment_id=? AND floor=?',
          [branch, floor ?? row.floor],
        );
        changes.is_hidden = !!(layer.is_hidden || (hidden ?? row.hidden_direct));
        await m.query(
          'UPDATE rooms SET ' +
            Object.keys(changes)
              .map((k) => k + '=?')
              .join(',') +
            ',updated_at=NOW(6) WHERE room_id=?',
          [...Object.values(changes), row.room_id],
        );
        if (features) await setRoomFeatures(m, row.room_id, features);
        await record(
          m,
          actor,
          'CONFIGURE_ROOM',
          'ROOMS',
          row.room_id,
          {
            ...Object.fromEntries(Object.keys(changes).map((k) => [k, row[k]])),
            features: prior.map((f) => f.feature_id),
          },
          { ...changes, features },
        );
      }
      return { success: true };
    });
  }
}
