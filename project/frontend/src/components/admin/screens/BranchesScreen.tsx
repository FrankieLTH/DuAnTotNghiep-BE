import {
  BranchGrades,
  PriceZones,
  initialPlan,
  percent,
  roomChoice,
  type LayoutChoices,
  type GradeOption,
  type FeatureOption,
} from './rooms/BranchGrades';
import type { FloorTemplate } from './rooms/FloorTemplates';
import { useEffect, useState } from 'react';
import api from '../../../services/api';
import { isValidPhoneNumber } from '../../../services/adminService';
import { Drawer } from '../AdminUI';
import type { AdminUser } from '../AdminLayout';
import { Branch, Floor, Schedule, errorText, today, cash, when } from './rooms/PropertyUI';
import { nextRoomPrefix, roomNumberCanonicalKey } from '@shared/rooms';

interface BranchesScreenProps {
  currentUser: AdminUser;
  onShowToast: (msg: string, type?: 'success' | 'error') => void;
  onManageRooms: (id: number, tab: 'rooms' | 'types') => void;
}

type Unit = {
  room_id: number;
  room_number: string;
  floor: number;
  grade?: string;
  status: string;
  booked: boolean;
  pending: boolean;
};
type Retirement = {
  to_at?: string;
  id: number;
  room_number: string;
  floor: number;
  effective_date: string;
  created_by: string;
  created_at: string;
  retirement_state: 'scheduled' | 'retired' | 'cancelled' | 'restored';
};
type Plan = {
  token: string;
  total: number;
  impacts: Array<{
    id: number;
    source: number;
    code: string;
    start: string;
    end: string;
    status: string;
    amount: number;
    blocked?: string;
    move?: { from: string; number: string };
  }>;
};
const stageLabel = {
  scheduled: 'Đã lên lịch',
  retired: 'Đã ngừng',
  cancelled: 'Đã hủy lịch',
  restored: 'Đã khôi phục',
};
type LayoutRow = {
  template?: FloorTemplate;
  reduction: number;
  remove: string[];
  floor: number;
  label: string;
  codes?: string;
  count: number;
  hidden: boolean;
  existing: string[];
  fixed: boolean;
};
function row(floor: number, count: number): LayoutRow {
  return {
    floor,
    label: floor === 0 ? 'Tầng trệt' : 'Tầng ' + floor,
    hidden: false,
    existing: [],
    reduction: 0,
    remove: [],
    fixed: false,
    count,
  };
}

function buildFloors(rows: LayoutRow[], prefix: string, reserved: string[]) {
  const manual = rows.map((r) => r.codes?.split(/[,;\s]+/).filter(Boolean));
  const used = new Set(
    [...reserved, ...rows.flatMap((r, i) => [...r.existing, ...(manual[i] ?? [])])].map(
      roomNumberCanonicalKey,
    ),
  );
  return rows.map((r, index) => {
    const numbers = manual[index]?.slice(0, r.count) ?? [];
    if (numbers.length < r.count) {
      for (let n = 1; numbers.length < r.count; n++) {
        const code = prefix.trim() + r.floor + String(n).padStart(2, '0');
        const key = roomNumberCanonicalKey(code);
        if (used.has(key)) continue;
        used.add(key);
        numbers.push(code);
      }
    }
    return {
      floor: r.floor,
      label: r.label,
      hidden: r.hidden,
      numbers: r.hidden ? [] : numbers,
      template_id: r.template?.id ?? null,
      template_revision: r.template?.revision,
    };
  });
}

function scheduleText(b: Branch) {
  if (!b.closure_start || (b.closure_end && b.closure_end < today())) return '';
  return (
    (b.closure_start > today() ? 'Đã lên lịch ' : '') +
    (b.closure_end ? 'Bảo trì' : 'Tạm đóng') +
    ' từ ' +
    b.closure_start +
    (b.closure_end ? ' đến hết ' + b.closure_end : '')
  );
}

export function BranchesScreen({ currentUser, onShowToast, onManageRooms }: BranchesScreenProps) {
  const [zone, setZone] = useState(3);
  const [rates, setRates] = useState<number[]>([]);
  const [editingRates, editRates] = useState(false);
  const [grades, setGrades] = useState<GradeOption[]>([]);
  const [features, setFeatures] = useState<FeatureOption[]>([]);
  const [choices, setChoices] = useState<LayoutChoices>({});
  const [branches, setBranches] = useState<Branch[]>([]);
  const [modal, setModal] = useState<'add' | 'details' | 'layout' | 'schedule' | 'history'>();
  const [selected, setSelected] = useState<Branch>();
  const [form, setForm] = useState({ name: '', address: '', hotline: '', branch_code: '', room_prefix: '' });
  const [templates, setTemplates] = useState<FloorTemplate[]>([]);
  const [newTemplate, setNewTemplate] = useState(0);
  const chosenTemplate = templates.find((t) => t.id === newTemplate);
  const [rows, setRows] = useState<LayoutRow[]>([]);
  const [start, setStart] = useState(1),
    [levels, setLevels] = useState(3),
    [count, setCount] = useState(4);
  const [history, setHistory] = useState<Retirement[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [startDate, setStartDate] = useState(today());
  const [plan, setPlan] = useState<Plan>();
  const [password, setPassword] = useState('');
  const [standard, setStandard] = useState<number | null>(4);
  const [page, setPage] = useState(0);
  const [method, setMethod] = useState<'common' | 'custom'>('common');
  const [draft, setDraft] = useState<LayoutChoices>({});
  const [extra, setExtra] = useState(1);
  const [adding, setAdding] = useState<'count' | 'ask' | 'custom'>();
  const [customOffset, setCustomOffset] = useState(0);
  const [custom, setCustom] = useState<number[]>([]);
  const [review, setReview] = useState(false),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const load = () =>
    api
      .get('/admin/branches')
      .then((r) => setBranches(r.data))
      .catch((e) => setError(errorText(e)));
  useEffect(() => {
    void load();
    api
      .get('/admin/price-zones')
      .then((r) => setRates(r.data))
      .catch((e) => setError(errorText(e)));
  }, []);
  if (currentUser.role !== 'admin') return null;
  function open(mode: typeof modal, b?: Branch) {
    setZone(b?.price_zone || 3);
    setChoices({});
    if (mode === 'add' || mode === 'layout') {
      Promise.all([api.get<GradeOption[]>('/admin/grades'), api.get('/admin/room-features?onlyActive=1')])
        .then(([g, x]) => {
          setGrades(g.data.filter((t) => t.is_active));
          setFeatures(x.data);
        })
        .catch((e) => setError(errorText(e)));
    }
    setSelected(b);
    setTemplates([]);
    setNewTemplate(0);
    setHistory([]);
    setUnits([]);
    setStartDate(today());
    setPlan(undefined);
    setPassword('');
    setError('');
    setReview(false);
    setPage(0);
    setAdding(undefined);
    setStandard(mode === 'add' ? 4 : (b?.rooms_per_floor ?? null));
    setStart(1);
    setLevels(3);
    setCount(mode === 'layout' ? 1 : 12);
    setRows(mode === 'add' ? [row(1, 4), row(2, 4), row(3, 4)] : []);
    setForm({
      name: b?.name || '',
      address: b?.address || '',
      hotline: b?.hotline || '',
      branch_code: b?.branch_code || '',
      room_prefix: b?.room_prefix ?? nextRoomPrefix(branches.map((branch) => branch.room_prefix)),
    });
    setModal(mode);
  }
  async function layout(b: Branch) {
    try {
      const base = '/admin/branches/' + b.id;
      const [{ data }, past, presets] = await Promise.all([
        api.get(base + '/board'),
        api.get<Retirement[]>(base + '/retirements'),
        api.get<FloorTemplate[]>(base + '/templates'),
      ]);
      open('layout', b);
      setHistory(past.data);
      setTemplates(presets.data);
      setUnits(
        data.rooms.map((u: Unit) => ({
          ...u,
          booked: data.slots.some((s: { room_id: number }) => s.room_id === u.room_id),
          pending: data.blocks.some(
            (x: { room_id: number; retirement_state?: string }) =>
              x.room_id === u.room_id && x.retirement_state === 'scheduled',
          ),
        })),
      );
      setRows(
        data.floors.map((f: Floor) => ({
          ...row(f.floor, 0),
          fixed: true,
          label: f.label,
          hidden: !!f.is_hidden,
          existing: data.rooms
            .filter((r: { floor: number }) => r.floor === f.floor)
            .map((r: { room_number: string }) => r.room_number),
        })),
      );
    } catch (e) {
      onShowToast(errorText(e), 'error');
    }
  }
  async function showHistory(b: Branch) {
    try {
      const res = await api.get<Retirement[]>('/admin/branches/' + b.id + '/retirements');
      open('history', b);
      setHistory(res.data);
    } catch (e) {
      onShowToast(errorText(e), 'error');
    }
  }
  async function restore(entry: Retirement) {
    const title = entry.retirement_state === 'scheduled' ? 'Hủy lịch ngừng' : 'Khôi phục';
    if (!confirm(title + ' phòng ' + entry.room_number + '? Các đơn đã chuyển hoặc hoàn tiền sẽ giữ nguyên.'))
      return;
    setBusy(true);
    try {
      await api.put('/admin/branches/' + selected!.id + '/retirements/' + entry.id + '/restore', {});
      done('Đã cập nhật phòng ' + entry.room_number + '.');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  function resize(i: number, total: number) {
    const r = rows[i];
    const diff = Math.min(500, Math.max(0, Math.trunc(total))) - r.existing.length;
    const reduction = Math.max(0, -diff);
    const candidates = units
      .filter((u) => u.floor === r.floor && !u.pending)
      .sort(
        (a, b) =>
          Number(a.booked) - Number(b.booked) ||
          b.room_number.localeCompare(a.room_number, 'vi', { numeric: true }),
      );
    const remove = [...new Set([...r.remove, ...candidates.map((u) => u.room_number)])].slice(0, reduction);
    update(i, {
      count: Math.max(0, diff),
      reduction,
      remove,
      codes: diff <= 0 || r.codes === undefined ? undefined : floors[i].numbers.slice(0, diff).join(', '),
    });
  }
  function editRows(next: LayoutRow[]) {
    if (modal === 'layout') {
      setChoices((old) => {
        const nextChoices: LayoutChoices = {};
        if (old.common && next.some((r) => !r.fixed)) nextChoices.common = old.common;
        for (const r of next) {
          if (r.fixed || r.hidden || !old[r.floor]) continue;
          nextChoices[r.floor] = Object.fromEntries(
            Object.entries(old[r.floor]).filter(([pos]) => +pos <= r.count),
          );
        }
        return nextChoices;
      });
    }
    if (modal === 'add') {
      setCount(next.reduce((sum, r) => sum + (r.hidden ? 0 : r.count), 0));
      setLevels(next.length);
    }
    setRows(next);
  }
  function changeFloor(i: number, input: HTMLInputElement) {
    const previous = rows[i].floor;
    const next = input.valueAsNumber;
    if (next === previous) return;
    if (!Number.isInteger(next) || Math.abs(next) > 999 || rows.some((r) => r.floor === next)) {
      input.value = String(previous);
      setError('Số tầng không hợp lệ hoặc đã tồn tại. Đã giữ lại tầng cũ.');
      return;
    }
    const updated = rows
      .map((r, k) => (i === k ? { ...r, floor: next, label: row(next, 0).label } : r))
      .sort((a, b) => a.floor - b.floor);
    setChoices((old) => {
      if (!old[previous]) return old;
      const copy: LayoutChoices = { ...old, [next]: old[previous] };
      delete copy[previous];
      return copy;
    });
    setRows(updated);
    setPage(Math.floor(updated.findIndex((r) => r.floor === next) / 30));
    setError('');
  }
  function update(i: number, delta: Partial<LayoutRow>) {
    editRows(rows.map((r, k) => (i === k ? { ...r, ...delta } : r)));
  }
  function done(msg: string) {
    setModal(undefined);
    setError('');
    onShowToast(msg, 'success');
    void load();
    window.dispatchEvent(new Event('branches-updated'));
  }
  const floors = buildFloors(
    rows,
    form.room_prefix,
    history.filter((r) => r.retirement_state === 'retired').map((r) => r.room_number),
  );
  const newFloors = floors
    .flatMap((f, i) =>
      rows[i].fixed || f.hidden || !f.numbers.length ? [] : [{ ...f, preset: rows[i].template?.items }],
    )
    .sort((a, b) => a.floor - b.floor);
  const configuredFloors = floors.map((f, i) => {
    if (rows[i].fixed || f.hidden) return f;
    const assignments = f.numbers.flatMap((_, j) => {
      const item = roomChoice(choices, String(f.floor), j + 1);
      return item ? [{ ...item, floor_position: j + 1 }] : [];
    });
    return { ...f, assignments };
  });
  const removed = rows.flatMap((r) => r.remove);
  const reducing = rows.some((r) => r.reduction > 0);
  const requiresPassword = plan?.impacts.some((x) => !x.move);
  const retirePayload = {
    start: startDate,
    room_ids: units.filter((u) => removed.includes(u.room_number)).map((u) => u.room_id),
    inventory: units
      .map((u) => ({ id: u.room_id, number: u.room_number, floor: u.floor }))
      .sort((a, b) => a.id - b.id),
    floors: configuredFloors,
    rooms_per_floor: standard,
  };
  function distribute(first: number, n: number, total: number) {
    setStart(first);
    setLevels(n);
    setCount(total);
    setError('');
    if (
      ![first, n, total].every(Number.isInteger) ||
      first < -999 ||
      first + n - 1 > 999 ||
      n < 1 ||
      n > 100 ||
      total < 1 ||
      total > 500
    ) {
      setRows([]);
      return;
    }
    setStandard(Math.ceil(total / n));
    setPage(0);
    setRows(
      Array.from({ length: n }, (_, i) => row(first + i, Math.floor(total / n) + (i < total % n ? 1 : 0))),
    );
  }
  function generate() {
    if (count * levels > 500) return setError('Mỗi chi nhánh có tối đa 500 phòng.');
    const next = modal === 'layout' ? [...rows] : [];
    for (let floor = start; floor < start + levels; floor++) {
      const i = next.findIndex((r) => r.floor === floor);
      if (i < 0 && modal === 'layout')
        return setError('Dãy này có tầng chưa tồn tại. Dùng nút + Thêm tầng để tạo tầng mới.');
      if (i < 0) next.push(row(floor, count));
      else if (!next[i].hidden) next[i] = { ...next[i], count, codes: undefined, remove: [], reduction: 0 };
    }
    if (next.reduce((n, r) => n + r.existing.length + r.count - r.reduction, 0) > 500)
      return setError('Mỗi chi nhánh có tối đa 500 phòng.');
    if (next.length > 100) return setError('Tối đa 100 tầng.');
    setError('');

    setPage(0);
    setRows(next);
  }
  const numbers = floors.flatMap((f, i) => [...rows[i].existing, ...f.numbers]);
  const remaining = numbers.length - rows.reduce((n, r) => n + r.reduction, 0);
  const overLimit = (reducing && startDate > today() ? numbers.length : remaining) > 500;
  const firstNew = Math.max(0, ...rows.map((r) => r.floor)) + 1;
  const pageCount = Math.ceil(rows.length / 30);
  const offset = 30 * Math.min(page, Math.max(0, pageCount - 1));
  const pager = pageCount > 1 && (
    <div className="bar spread">
      <button disabled={!offset} onClick={() => setPage(offset / 30 - 1)}>
        Trang trước
      </button>
      <b>
        Trang {offset / 30 + 1} / {pageCount}
      </b>
      <button disabled={offset + 30 >= rows.length} onClick={() => setPage(offset / 30 + 1)}>
        Trang sau
      </button>
    </div>
  );
  const validExtra =
    Number.isInteger(extra) && extra > 0 && rows.length + extra <= 100 && firstNew + extra <= 1000;
  const customizing = method === 'custom';
  const draftRows =
    modal === 'layout' && adding && validExtra
      ? Array.from({ length: extra }, (_, i) => {
          const n = customizing ? custom[i] : (chosenTemplate?.room_count ?? standard);
          return {
            ...row(firstNew + i, n ?? 0),
            template: n === chosenTemplate?.room_count ? chosenTemplate : undefined,
          };
        })
      : [];
  const tooMany = remaining + draftRows.reduce((n, r) => n + r.count, 0) > 500;
  const ready =
    draftRows.length > 0 && !tooMany && draftRows.every((r) => r.count > 0 && Number.isInteger(r.count));
  const draftFloors = ready
    ? buildFloors(draftRows, form.room_prefix, [...numbers, ...history.map((r) => r.room_number)]).map(
        (f) => ({ ...f, preset: chosenTemplate?.items }),
      )
    : [];
  function acceptDraft() {
    if (!ready) return;
    // Scope shared choices to the floors in this batch only.
    const next: LayoutChoices = {};
    for (const f of [...newFloors, ...draftFloors]) {
      const fresh = f.floor >= firstNew;
      const values: LayoutChoices[string] = {};
      f.numbers.forEach((_, i) => {
        const item = fresh
          ? customizing
            ? (roomChoice(draft, String(f.floor), i + 1) ?? (!f.template_id ? f.preset?.[i] : undefined))
            : undefined
          : roomChoice(choices, String(f.floor), i + 1);
        if (item) values[i + 1] = item;
      });
      if (Object.keys(values).length) next[f.floor] = values;
    }
    editRows([...rows, ...draftRows]);
    setChoices(next);
    setPage(Math.floor(rows.length / 30));
    setAdding(undefined);
    setError('');
    requestAnimationFrame(() =>
      document.getElementById('new-floor-grades')?.scrollIntoView({ block: 'nearest' }),
    );
  }
  function appendFloors(counts: number[]) {
    if (remaining + counts.reduce((sum, n) => sum + n, 0) > 500)
      return setError('Vượt giới hạn 500 phòng. Hãy giảm số tầng hoặc tùy chỉnh số phòng.');
    setPage(Math.floor(rows.length / 30));
    editRows([...rows, ...counts.map((n, i) => row(firstNew + i, n))]);
    setAdding(undefined);
    setError('');
  }
  async function save() {
    if (busy || (reducing && review && !plan)) return;
    setError('');
    if (
      modal !== 'layout' &&
      (!form.name.trim() || !form.address.trim() || !isValidPhoneNumber(form.hotline.trim()))
    )
      return setError('Kiểm tra tên, địa chỉ và hotline.');
    if (modal !== 'details') {
      if (overLimit) return setError('Mỗi chi nhánh có tối đa 500 phòng.');
      if (!rows.length || new Set(rows.map((r) => r.floor)).size !== rows.length)
        return setError('Tạo ít nhất một tầng và kiểm tra số tầng trùng.');
      if (
        floors.some(
          (f) =>
            f.numbers.length > 500 ||
            !Number.isInteger(f.floor) ||
            Math.abs(f.floor) > 999 ||
            !f.label.trim(),
        )
      )
        return setError('Kiểm tra tên tầng, số tầng và giới hạn 500 phòng mỗi chi nhánh.');
      if (new Set(numbers.map(roomNumberCanonicalKey)).size !== numbers.length)
        return setError('Có mã phòng trùng.');
      if (!review) {
        if (reducing) {
          if (rows.some((r) => r.remove.length !== r.reduction))
            return setError('Hãy chọn đủ số phòng cần ngừng ở từng tầng.');
          if (!startDate || startDate < today()) return setError('Kiểm tra ngày ngừng sử dụng.');
          setBusy(true);
          try {
            const { data } = await api.post<Plan>(
              '/admin/branches/' + selected!.id + '/retirements/preview',
              retirePayload,
            );
            setPlan(data);
          } catch (e) {
            setError(errorText(e));
            return;
          } finally {
            setBusy(false);
          }
        }
        setPage(0);
        setReview(true);
        return;
      }
    }
    setBusy(true);
    try {
      if (modal === 'add') {
        const { data } = await api.post('/admin/branches', {
          ...form,
          floors,
          rooms_per_floor: standard,
          price_zone: zone,
          initial_plan: initialPlan(floors, choices),
        });
        done('Đã tạo chi nhánh và lưu sơ đồ phòng. Kiểm tra trước khi mở bán.');
        onManageRooms(data.id, 'rooms');
      } else if (modal === 'layout' && reducing && plan) {
        const { data } = await api.post('/admin/branches/' + selected!.id + '/retirements/confirm', {
          ...retirePayload,
          token: plan.token,
          password,
        });
        done(
          (startDate > today() ? 'Đã lên lịch ngừng ' : 'Đã ngừng ') +
            removed.length +
            ' phòng. Đã chuyển ' +
            data.moved +
            ' lượt phòng, hủy ' +
            data.count +
            ' đơn, hoàn ' +
            cash(data.total) +
            '.',
        );
      } else if (modal === 'layout') {
        await api.put('/admin/branches/' + selected!.id + '/configuration', {
          floors: configuredFloors,
          rooms_per_floor: standard,
        });
        done('Đã cập nhật cấu trúc.');
      } else {
        await api.put('/admin/branches/' + selected!.id, {
          name: form.name,
          address: form.address,
          hotline: form.hotline,
          price_zone: zone,
        });
        done('Đã cập nhật chi nhánh.');
      }
    } catch (e) {
      setError(errorText(e));
      if (reducing) {
        setReview(false);
        setPlan(undefined);
      }
    } finally {
      setPassword('');
      setBusy(false);
    }
  }
  async function change(b: Branch, action: 'active' | 'hidden' | 'reopen') {
    if (
      !confirm(
        (action === 'hidden'
          ? 'Ẩn khỏi lượt đặt mới'
          : action === 'reopen'
            ? 'Kết thúc hoặc hủy lịch đóng'
            : 'Mở bán') +
          ' · ' +
          b.name +
          '?',
      )
    )
      return;
    try {
      await api.put(
        '/admin/branches/' + b.id + (action === 'reopen' ? '' : '/configuration'),
        action === 'reopen' ? { operation: 'active' } : { visibility: action },
      );
      done('Đã cập nhật trạng thái.');
    } catch (e) {
      onShowToast(errorText(e), 'error');
    }
  }
  return (
    <div className="property form-stack">
      <div className="bar spread">
        <h3>
          {branches.length} chi nhánh · {branches.reduce((n, b) => n + Number(b.total_rooms), 0)} phòng vật lý
        </h3>
        <div className="bar">
          <button disabled={!rates.length} onClick={() => editRates(true)}>
            Tùy chỉnh khu vực
          </button>
          <button className="primary" disabled={!rates.length} onClick={() => open('add')}>
            + Thêm chi nhánh
          </button>
        </div>
      </div>
      {editingRates && (
        <PriceZones
          rates={rates}
          close={() => editRates(false)}
          saved={(values) => {
            setRates(values);
            editRates(false);
            onShowToast('Đã cập nhật tỷ lệ khu vực.', 'success');
          }}
        />
      )}
      {error && !modal && <p role="alert">{error}</p>}
      <div className="cards">
        {branches.map((b) => (
          <article key={b.id} className="prop-card form-stack">
            <div className="bar spread">
              <small>{b.branch_code}</small>
              <b className={'legend ' + (b.status === 'active' ? 'free' : 'off')}>
                {b.status === 'active'
                  ? 'Đã mở bán'
                  : b.status === 'under_construction'
                    ? 'Đang thiết lập'
                    : 'Đã ẩn'}
              </b>
            </div>
            <div>
              <h3>{b.name}</h3>
              <p>
                Tiền tố phòng · <b>{b.room_prefix || 'Chưa có'}</b>
              </p>
              {!!rates.length && (
                <b>
                  Khu vực {b.price_zone} · {percent(rates[b.price_zone - 1])}
                </b>
              )}
              <p>
                {b.address} · {b.hotline}
              </p>
            </div>
            <div>
              <b>
                {b.floor_count} tầng · {b.total_rooms} phòng
              </b>
              <p>
                {b.assigned_rooms} đã gán hạng · {b.hidden_rooms} đã ẩn
              </p>
            </div>
            {scheduleText(b) && <p role="alert">{scheduleText(b)}</p>}
            <div className="bar">
              <button className="primary" onClick={() => onManageRooms(b.id, 'rooms')}>
                Sơ đồ phòng
              </button>
              <button onClick={() => layout(b)}>Điều chỉnh phòng / sửa tầng</button>
              <button onClick={() => showHistory(b)}>Lịch sử ngừng phòng</button>
              <button onClick={() => open('details', b)}>Sửa thông tin</button>
              {!scheduleText(b) && <button onClick={() => open('schedule', b)}>Lịch vận hành</button>}
              {scheduleText(b) && <button onClick={() => change(b, 'reopen')}>Gỡ lịch đóng</button>}
              <button onClick={() => change(b, b.status === 'active' ? 'hidden' : 'active')}>
                {b.status === 'active' ? 'Ẩn chi nhánh' : 'Mở bán'}
              </button>
            </div>
          </article>
        ))}
      </div>
      {modal === 'schedule' && selected && (
        <Schedule branch={selected} close={() => setModal(undefined)} done={done} />
      )}
      {modal === 'history' && selected && (
        <Drawer
          isOpen
          title={'Lịch sử ngừng phòng · ' + selected.name}
          onClose={() => !busy && setModal(undefined)}
        >
          <div className="property form-stack">
            {!history.length && <p>Chưa có phòng ngừng sử dụng.</p>}
            {history.map((entry) => (
              <article className="prop-panel form-stack" key={entry.id}>
                <b>
                  {entry.room_number} · Tầng {entry.floor} · {stageLabel[entry.retirement_state]}
                </b>
                <p>
                  Ngày hiệu lực {entry.effective_date} · {entry.created_by} · {when(entry.created_at)}
                </p>
                {entry.to_at && (
                  <p>
                    {stageLabel[entry.retirement_state]} · {when(entry.to_at)}
                  </p>
                )}
                {['scheduled', 'retired'].includes(entry.retirement_state) && (
                  <button disabled={busy} onClick={() => restore(entry)}>
                    {entry.retirement_state === 'scheduled' ? 'Hủy lịch ngừng' : 'Khôi phục phòng'}
                  </button>
                )}
              </article>
            ))}
            {error && <p role="alert">{error}</p>}
          </div>
        </Drawer>
      )}
      <Drawer
        isOpen={!!modal && modal !== 'schedule' && modal !== 'history'}
        onClose={() => !busy && setModal(undefined)}
        title={
          review
            ? 'Xác nhận sơ đồ'
            : modal === 'add'
              ? 'Thêm chi nhánh'
              : modal === 'layout'
                ? 'Cấu trúc tầng'
                : 'Sửa thông tin'
        }
        width="max-w-2xl"
      >
        <div className="property form-stack">
          {review ? (
            <>
              <h3>{form.name}</h3>
              {modal === 'add' && (
                <>
                  <p>
                    Khu vực {zone} · {percent(rates[zone - 1])}
                  </p>
                  <p>
                    {initialPlan(floors, choices).common.every(Boolean)
                      ? 'Lưu quy ước chung làm mẫu mặc định cho các tầng thêm sau.'
                      : 'Quy ước chung chưa đủ hạng cho mọi vị trí. Các phòng chưa gán vẫn được tạo. Chưa lưu thành mẫu mặc định.'}
                  </p>
                </>
              )}
              {pager}
              {floors.slice(offset, offset + 30).map((f, index) => (
                <div className="prop-panel" key={f.floor}>
                  <b>
                    {f.label} {f.hidden ? '· Ẩn' : ''}
                  </b>
                  {!!rows[offset + index].existing.length && (
                    <p>Hiện có · {rows[offset + index].existing.join(' · ')}</p>
                  )}
                  {!!rows[offset + index].remove.length && (
                    <b>Ngừng sử dụng · {rows[offset + index].remove.join(', ')}</b>
                  )}
                  {rows[offset + index].template && <p>Mẫu · {rows[offset + index].template?.name}</p>}
                  {modal === 'add' || !rows[offset + index].fixed ? (
                    <div className="template-grid">
                      {f.numbers.map((code, i) => {
                        const choice =
                          roomChoice(choices, String(f.floor), i + 1) ??
                          rows[offset + index].template?.items[i];
                        const grade = grades.find((g) => g.id === choice?.grade_id);
                        return (
                          <div key={code} className="rounded-lg border p-2 text-xs">
                            <b>{code}</b>
                            <p>{grade?.name || 'Chưa gán'}</p>
                            {grade && (
                              <b>
                                {cash(Math.round((Number(grade.base_price) * (100 + rates[zone - 1])) / 100))}
                              </b>
                            )}
                            <p>
                              {features
                                .filter((x) => choice?.feature_ids.includes(x.id))
                                .map((x) => x.name)
                                .join(', ')}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p>Thêm mới · {f.numbers.join(' · ') || 'Không có'}</p>
                  )}
                </div>
              ))}
              {pager}
              {plan && (
                <>
                  <h3>
                    Ngừng từ {startDate} · {removed.join(', ')}
                  </h3>
                  <p>
                    Đã kiểm tra đơn và số chỗ đã bán chưa phân phòng. Việc chuyển hoặc hủy đơn sẽ thực hiện
                    ngay khi xác nhận.
                  </p>
                  <b>
                    {plan.impacts.filter((x) => x.move).length} lượt chuyển ·{' '}
                    {plan.impacts.filter((x) => !x.move && !x.blocked).length} đơn đề xuất hủy
                  </b>
                  {!plan.impacts.length && <b>Không có đơn cần chuyển hoặc hoàn tiền.</b>}
                  {plan.impacts.map((x) => (
                    <article key={x.id + '-' + x.source} className="prop-panel">
                      <b>
                        {x.code} · Phòng {units.find((u) => u.room_id === x.source)?.room_number} ·{' '}
                        {when(x.start)} → {when(x.end)}
                      </b>
                      {x.move ? (
                        <p>
                          Chuyển {x.move.from} → {x.move.number} cùng hạng và gửi email.
                          {x.status === 'checked_in' && ' Chỉ xác nhận khi khách đã sẵn sàng chuyển.'}
                        </p>
                      ) : (
                        !x.blocked && (
                          <p role="alert">
                            Hết phòng cùng hạng. Hủy đơn và hoàn {cash(x.amount)} vào ví, gửi email thông báo.
                          </p>
                        )
                      )}
                      {x.blocked && <p role="alert">{x.blocked}</p>}
                    </article>
                  ))}
                  {requiresPassword && !plan.impacts.some((x) => x.blocked) && (
                    <label>
                      Mật khẩu Admin tổng · Tổng hoàn {cash(plan.total)}
                      <input
                        type="password"
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                    </label>
                  )}
                </>
              )}
              <button
                disabled={busy}
                onClick={() => {
                  setReview(false);
                  setPlan(undefined);
                  setPassword('');
                }}
              >
                Quay lại chỉnh sửa
              </button>
            </>
          ) : (
            <>
              {modal !== 'layout' && (
                <div className="pair">
                  {Object.entries({
                    name: 'Tên chi nhánh',
                    address: 'Địa chỉ',
                    hotline: 'Hotline',
                    ...(modal === 'add'
                      ? { branch_code: 'Mã chi nhánh', room_prefix: 'Tiền tố mã phòng tự động' }
                      : {}),
                  }).map(([key, title]) => (
                    <label key={key}>
                      {title}
                      <input
                        readOnly={key === 'room_prefix'}
                        value={form[key as keyof typeof form]}
                        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                      />
                    </label>
                  ))}
                  <label>
                    Khu vực
                    <select aria-label="Khu vực" value={zone} onChange={(e) => setZone(+e.target.value)}>
                      {rates.map((v, i) => (
                        <option key={i} value={i + 1}>
                          Khu vực {i + 1} · {percent(v)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
              {modal !== 'details' && (
                <>
                  {modal === 'add' && (
                    <>
                      <div className="pair">
                        {['Tầng bắt đầu', 'Số tầng', 'Tổng số phòng'].map((title, i) => (
                          <label key={title}>
                            {title}
                            <input
                              type="number"
                              min={[-999, 1, 1][i]}
                              max={[999, 100, 500][i]}
                              value={[start, levels, count][i]}
                              onChange={(e) =>
                                distribute(
                                  i === 0 ? +e.target.value : start,
                                  i === 1 ? +e.target.value : levels,
                                  i === 2 ? +e.target.value : count,
                                )
                              }
                            />
                          </label>
                        ))}
                      </div>
                      {!rows.length ? (
                        <p role="alert">Nhập 1–100 tầng và 1–500 phòng.</p>
                      ) : (
                        <>
                          <small>
                            Chia đều theo tầng, phòng dư vào các tầng đầu. Thay đổi dãy tầng hoặc tổng số
                            phòng sẽ tạo lại mã phòng.
                          </small>
                          {!overLimit && (
                            <BranchGrades
                              key={rows.map((r) => r.floor + '-' + r.count + '-' + r.hidden).join(',')}
                              floors={floors}
                              choices={choices}
                              grades={grades}
                              features={features}
                              rate={rates[zone - 1]}
                              setChoices={setChoices}
                            />
                          )}
                        </>
                      )}
                    </>
                  )}
                  <details open={modal === 'layout'}>
                    <summary className="cursor-pointer font-semibold">
                      Điều chỉnh số phòng, mã phòng và ẩn tầng
                    </summary>
                    <fieldset disabled={!!adding || busy} className="form-stack">
                      {modal === 'layout' && (
                        <>
                          <h3>Thêm phòng theo dãy tầng</h3>
                          <div className="bar">
                            {['Tầng bắt đầu', 'Số tầng', 'Phòng mới mỗi tầng'].map((label, i) => (
                              <label key={label}>
                                {label}
                                <input
                                  type="number"
                                  min={[-999, 1, 0][i]}
                                  max={[999, 100, 500][i]}
                                  value={[start, levels, count][i]}
                                  onChange={(e) => [setStart, setLevels, setCount][i](+e.target.value)}
                                />
                              </label>
                            ))}
                          </div>
                          <button
                            disabled={
                              !Number.isInteger(start) ||
                              !Number.isInteger(levels) ||
                              !Number.isInteger(count) ||
                              start < -999 ||
                              start + levels - 1 > 999 ||
                              levels < 1 ||
                              levels > 100 ||
                              count < 0 ||
                              count > 500
                            }
                            onClick={generate}
                          >
                            Áp dụng số phòng mới cho dãy tầng
                          </button>
                          <p>
                            Áp dụng sẽ thay các mã dự kiến trong phạm vi trên. Phòng hiện có được giữ nguyên.
                          </p>
                        </>
                      )}
                      <h3>Điều chỉnh từng tầng</h3>
                      <p>
                        Quy ước của chi nhánh ·{' '}
                        {standard === null ? 'Chưa thiết lập' : standard + ' phòng/tầng'}
                      </p>
                      {pager}
                      {rows.slice(offset, offset + 30).map((r, index) => {
                        const i = offset + index;
                        const codes = floors[i].numbers;
                        return (
                          <section className="prop-panel form-stack" key={i}>
                            <div className="bar spread">
                              <div>
                                <b>
                                  {r.label} · {r.existing.length} hiện có
                                </b>
                                <label>
                                  <input
                                    type="checkbox"
                                    checked={r.hidden}
                                    onChange={(e) =>
                                      update(
                                        i,
                                        e.target.checked
                                          ? {
                                              hidden: true,
                                              count: 0,
                                              template: undefined,
                                              codes: undefined,
                                              reduction: 0,
                                              remove: [],
                                            }
                                          : { hidden: false },
                                      )
                                    }
                                  />
                                  Ẩn tầng ngoài lưu trú
                                </label>
                                {r.hidden && (
                                  <small>Giữ phòng hiện có, ngừng bán và ẩn khỏi sơ đồ vận hành.</small>
                                )}
                                <p>
                                  {r.reduction
                                    ? 'Giảm ' + r.reduction + ' phòng'
                                    : codes.length
                                      ? codes.length > 3
                                        ? codes[0] + ' … ' + codes[codes.length - 1]
                                        : codes.join(', ')
                                      : 'Chưa thêm phòng'}
                                </p>
                              </div>
                              <label>
                                {r.fixed ? 'Tổng số phòng mong muốn' : 'Phòng mới'}
                                <input
                                  type="number"
                                  min={0}
                                  max={500}
                                  style={{ width: 90 }}
                                  disabled={r.hidden || !!r.template}
                                  aria-label={(r.fixed ? 'Tổng số phòng ' : 'Phòng mới ') + r.label}
                                  value={r.existing.length + codes.length - r.reduction}
                                  onChange={(e) => resize(i, +e.target.value)}
                                />
                              </label>
                            </div>
                            {!r.fixed && !r.hidden && !!templates.length && (
                              <label>
                                Mẫu áp dụng · {r.label}
                                <select
                                  value={r.template?.id || 0}
                                  onChange={(e) => {
                                    const next = templates.find((t) => t.id === +e.target.value);
                                    update(i, {
                                      template: next,
                                      count: next?.room_count ?? r.count,
                                      codes: undefined,
                                    });
                                  }}
                                >
                                  <option value={0}>Tùy chỉnh, chưa gán hạng</option>
                                  {templates.map((t) => (
                                    <option key={t.id} value={t.id}>
                                      {t.name} · {t.room_count} phòng
                                    </option>
                                  ))}
                                </select>
                              </label>
                            )}
                            {!!r.reduction && (
                              <>
                                <b>
                                  Chọn phòng ngừng sử dụng · {r.remove.length}/{r.reduction}
                                </b>
                                <div className="bar">
                                  {units
                                    .filter((u) => u.floor === r.floor)
                                    .map((u) => {
                                      const checked = r.remove.includes(u.room_number);
                                      return (
                                        <button
                                          key={u.room_id}
                                          aria-pressed={checked}
                                          disabled={u.pending}
                                          onClick={() =>
                                            update(i, {
                                              remove: checked
                                                ? r.remove.filter((n) => n !== u.room_number)
                                                : [...r.remove.slice(0, r.reduction - 1), u.room_number],
                                            })
                                          }
                                        >
                                          {checked ? '✓ ' : ''}
                                          {u.room_number} ·{' '}
                                          {u.pending
                                            ? 'Đã lên lịch'
                                            : u.booked
                                              ? 'Có đơn'
                                              : u.grade || 'Chưa gán'}
                                        </button>
                                      );
                                    })}
                                </div>
                              </>
                            )}
                            <details>
                              <summary style={{ cursor: 'pointer' }}>
                                Chỉnh tầng và mã phòng{r.hidden ? ' · Đang ẩn' : ''}
                              </summary>
                              <div className="pair">
                                <label>
                                  Tầng
                                  <input
                                    type="number"
                                    disabled={r.fixed}
                                    key={r.floor}
                                    defaultValue={r.floor}
                                    onBlur={(e) => changeFloor(i, e.currentTarget)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') e.currentTarget.blur();
                                    }}
                                  />
                                </label>
                                <label>
                                  Tên tầng
                                  <input
                                    value={r.label}
                                    onChange={(e) => update(i, { label: e.target.value })}
                                  />
                                </label>
                              </div>
                              {!!r.existing.length && <p>{r.existing.join(', ')}</p>}
                              <label>
                                {r.fixed ? 'Mã phòng bổ sung' : 'Danh sách phòng'}
                                <textarea
                                  disabled={r.hidden || !!r.reduction || !!r.template}
                                  value={r.codes ?? codes.join(', ')}
                                  onChange={(e) =>
                                    update(i, {
                                      codes: e.target.value,
                                      count: e.target.value.split(/[,;\s]+/).filter(Boolean).length,
                                    })
                                  }
                                />
                                <small>
                                  Phân cách mã bằng dấu phẩy. Khi giảm số lượng, các mã cuối danh sách dự kiến
                                  sẽ được bỏ.
                                </small>
                                {r.codes !== undefined && (
                                  <button
                                    onClick={() =>
                                      update(i, { codes: undefined, count: Math.min(500, codes.length) })
                                    }
                                  >
                                    Dùng lại mã tự động
                                  </button>
                                )}
                              </label>
                              {!r.fixed && (
                                <button onClick={() => editRows(rows.filter((_, j) => i !== j))}>
                                  Bỏ dòng dự kiến
                                </button>
                              )}
                            </details>
                          </section>
                        );
                      })}
                      {pager}
                    </fieldset>
                  </details>
                  {modal === 'layout' && !!newFloors.length && !adding && !overLimit && (
                    <details id="new-floor-grades" className="prop-panel">
                      <summary className="cursor-pointer">Xem và chỉnh hạng phòng các tầng vừa thêm</summary>
                      <BranchGrades
                        adding
                        key={newFloors
                          .map((f) => [f.floor, f.numbers.length, f.template_id].join('-'))
                          .join(',')}
                        floors={newFloors}
                        grades={grades}
                        features={features}
                        choices={choices}
                        setChoices={setChoices}
                        rate={rates[zone - 1] ?? 0}
                      />
                    </details>
                  )}
                  {!adding ? (
                    <button
                      disabled={rows.length >= 100}
                      onClick={() => {
                        setExtra(1);
                        const preset = templates.find((t) => t.is_default);
                        setNewTemplate(preset?.id || 0);
                        setMethod(preset || standard ? 'common' : 'custom');
                        setCustom([preset?.room_count ?? (standard || 1)]);
                        setCustomOffset(0);
                        setDraft({});
                        requestAnimationFrame(() =>
                          document.getElementById('add-floor-panel')?.scrollIntoView({ block: 'start' }),
                        );
                        setAdding('count');
                        setError('');
                      }}
                    >
                      + Thêm tầng
                    </button>
                  ) : (
                    <section
                      id="add-floor-panel"
                      className="prop-panel form-stack bg-white"
                      role="group"
                      aria-label="Thêm tầng"
                    >
                      {modal === 'layout' && (
                        <>
                          <h3>Thêm tầng · {selected?.name}</h3>
                          <label>
                            Cách gán hạng phòng
                            <select
                              value={method}
                              onChange={(e) => {
                                if (e.target.value === 'common')
                                  setNewTemplate(templates.find((t) => t.is_default)?.id || 0);
                                setMethod(e.target.value === 'common' ? 'common' : 'custom');
                              }}
                            >
                              <option
                                value="common"
                                disabled={!templates.some((t) => t.is_default) && !standard}
                              >
                                Chọn theo mẫu chung của chi nhánh
                              </option>
                              <option value="custom">Tùy chỉnh phòng</option>
                            </select>
                          </label>
                          <div className="pair">
                            <label>
                              Số tầng cần thêm
                              <input
                                type="number"
                                min={1}
                                max={100 - rows.length}
                                value={extra || ''}
                                onChange={(e) => {
                                  const n = +e.target.value;
                                  setExtra(n);
                                  setCustomOffset(0);
                                  if (Number.isInteger(n) && n > 0 && n <= 100)
                                    setCustom((old) =>
                                      Array.from(
                                        { length: n },
                                        (_, i) => old[i] ?? chosenTemplate?.room_count ?? (standard || 1),
                                      ),
                                    );
                                }}
                              />
                            </label>
                            {validExtra && customizing && extra === 1 && (
                              <label>
                                Số phòng tầng {firstNew}
                                <input
                                  type="number"
                                  min={1}
                                  max={500}
                                  value={custom[0] || ''}
                                  onChange={(e) => setCustom([+e.target.value])}
                                />
                              </label>
                            )}
                          </div>
                          {customizing && templates.some((t) => !t.is_default) && (
                            <label>
                              Mẫu ban đầu
                              <select
                                value={newTemplate}
                                onChange={(e) => {
                                  const id = +e.target.value;
                                  const base = templates.find((t) => t.id === id);
                                  setNewTemplate(id);
                                  setCustom(custom.map(() => base?.room_count ?? (standard || 1)));
                                }}
                              >
                                <option value={0}>Không dùng mẫu</option>
                                {templates.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.name} · {t.room_count} phòng
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}
                          {!chosenTemplate && !templates.some((t) => t.is_default) && (
                            <p>
                              Chi nhánh chưa có mẫu hạng phòng.{' '}
                              {standard
                                ? 'Quy ước chung chỉ đặt số phòng mỗi tầng.'
                                : 'Hãy tùy chỉnh phòng cho tầng mới.'}
                            </p>
                          )}
                          {validExtra && customizing && extra > 1 && (
                            <details>
                              <summary className="cursor-pointer">
                                Số phòng từng tầng · {draftRows.reduce((sum, r) => sum + r.count, 0)} phòng
                              </summary>
                              <div className="pair">
                                {custom.slice(customOffset, customOffset + 30).map((n, i) => (
                                  <label key={i}>
                                    Số phòng tầng {firstNew + customOffset + i}
                                    <input
                                      type="number"
                                      min={1}
                                      max={500}
                                      value={n || ''}
                                      onChange={(e) =>
                                        setCustom(
                                          custom.map((v, j) =>
                                            j === customOffset + i ? +e.target.value : v,
                                          ),
                                        )
                                      }
                                    />
                                  </label>
                                ))}
                              </div>
                              {extra > 30 && (
                                <div className="bar">
                                  <button
                                    disabled={!customOffset}
                                    onClick={() => setCustomOffset(customOffset - 30)}
                                  >
                                    Trang trước
                                  </button>
                                  <button
                                    disabled={customOffset + 30 >= extra}
                                    onClick={() => setCustomOffset(customOffset + 30)}
                                  >
                                    Trang sau
                                  </button>
                                </div>
                              )}
                            </details>
                          )}
                          {!ready ? (
                            <p role="alert">
                              {tooMany
                                ? 'Mỗi chi nhánh có tối đa 500 phòng.'
                                : 'Nhập số tầng và số phòng hợp lệ.'}
                            </p>
                          ) : customizing ? (
                            <BranchGrades
                              adding
                              key={[newTemplate, ...draftRows.map((r) => r.count)].join(',')}
                              floors={draftFloors}
                              grades={grades}
                              features={features}
                              choices={draft}
                              setChoices={setDraft}
                              onAccept={acceptDraft}
                              rate={rates[zone - 1] ?? 0}
                            />
                          ) : (
                            <p>
                              {chosenTemplate?.name || 'Quy ước chung'} · {extra} tầng × {draftRows[0].count}{' '}
                              phòng
                            </p>
                          )}
                          {!customizing && (
                            <button className="primary" disabled={!ready} onClick={acceptDraft}>
                              Thêm tầng vào sơ đồ
                            </button>
                          )}
                        </>
                      )}
                      {modal !== 'layout' && adding === 'count' && (
                        <>
                          <label>
                            Số tầng cần thêm
                            <input
                              type="number"
                              min={1}
                              max={100 - rows.length}
                              value={extra}
                              onChange={(e) => setExtra(+e.target.value)}
                            />
                          </label>
                          <button
                            disabled={standard === null || !validExtra}
                            onClick={() => setAdding('ask')}
                          >
                            Tiếp tục
                          </button>
                        </>
                      )}
                      {adding === 'ask' && (
                        <>
                          <h3>Bạn có muốn tùy chỉnh số phòng từng tầng mới?</h3>
                          <p>
                            Thêm {extra} tầng từ tầng {firstNew}. Quy ước chung là {standard} phòng/tầng.
                          </p>
                          <button onClick={() => appendFloors(Array(extra).fill(standard))}>
                            Không, dùng quy ước chung
                          </button>
                          <button
                            onClick={() => {
                              setCustomOffset(0);
                              setCustom(Array(extra).fill(standard));
                              setAdding('custom');
                              setError('');
                            }}
                          >
                            Có, tùy chỉnh
                          </button>
                        </>
                      )}
                      {adding === 'custom' && (
                        <>
                          {custom.length > 30 && (
                            <div className="bar">
                              <button
                                disabled={!customOffset}
                                onClick={() => setCustomOffset(customOffset - 30)}
                              >
                                30 tầng trước
                              </button>
                              Trang {customOffset / 30 + 1} / {Math.ceil(custom.length / 30)}
                              <button
                                disabled={customOffset + 30 >= custom.length}
                                onClick={() => setCustomOffset(customOffset + 30)}
                              >
                                30 tầng sau
                              </button>
                            </div>
                          )}
                          {custom.slice(customOffset, customOffset + 30).map((n, i) => (
                            <label key={customOffset + i}>
                              Số phòng tầng {firstNew + customOffset + i}
                              <input
                                type="number"
                                min={0}
                                max={500}
                                value={n}
                                onChange={(e) =>
                                  setCustom(
                                    custom.map((v, j) =>
                                      j === customOffset + i
                                        ? Math.min(500, Math.max(0, Math.trunc(+e.target.value)))
                                        : v,
                                    ),
                                  )
                                }
                              />
                            </label>
                          ))}
                          <button onClick={() => appendFloors(custom)}>Áp dụng tầng mới</button>
                        </>
                      )}
                      <button
                        onClick={() => {
                          setAdding(undefined);
                          setError('');
                        }}
                      >
                        Hủy thêm tầng
                      </button>
                    </section>
                  )}
                </>
              )}
            </>
          )}
          {reducing && !review && (
            <label>
              Ngày ngừng sử dụng
              <input
                type="date"
                min={today()}
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
              <small>
                Chọn hôm nay để ngừng ngay hoặc chọn ngày tương lai. Các phòng thêm mới được tạo ngay.
              </small>
            </label>
          )}
          {modal !== 'details' && (
            <b>
              {rows.length} tầng · {remaining} phòng · +{floors.reduce((n, f) => n + f.numbers.length, 0)}{' '}
              phòng mới {reducing && '· Giảm ' + (numbers.length - remaining) + ' phòng'}
            </b>
          )}
          {overLimit && (
            <p role="alert">
              Mỗi chi nhánh có tối đa 500 phòng. Phòng hẹn ngừng vẫn được tính đến ngày hiệu lực.
            </p>
          )}
          {error && <p role="alert">{error}</p>}
          <button
            className="primary"
            onClick={save}
            disabled={
              busy ||
              !!adding ||
              (modal === 'add' && (!rows.length || !remaining)) ||
              overLimit ||
              !!plan?.impacts.some((x) => x.blocked) ||
              !!(requiresPassword && !password)
            }
          >
            {reducing
              ? review
                ? 'Xác nhận ngừng phòng và xử lý đơn'
                : 'Kiểm tra ảnh hưởng'
              : review || modal === 'details'
                ? 'Xác nhận lưu'
                : 'Xem trước sơ đồ'}
          </button>
        </div>
      </Drawer>
    </div>
  );
}
