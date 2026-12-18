import { GradeRooms } from './rooms/GradeRooms';
import { FloorTemplates, type FloorTemplate, type TemplateAction } from './rooms/FloorTemplates';
import { formatDate } from '../../../utils/dateDisplay';
import { DateInput } from '../../ui/DateInput';
import { useEffect, useState } from 'react';
import api from '../../../services/api';
import { AdminUser } from '../AdminLayout';
import { Drawer } from '../AdminUI';
import { Branch, Floor, Schedule, cash, errorText, when, today } from './rooms/PropertyUI';
import { Grades, Grade } from './rooms/Grades';
import { RoomCatalogModal, type CatalogItem } from './rooms/RoomCatalogModal';

interface Props {
  currentUser: AdminUser;
  selectedBranchId: number;
  initialTab?: 'rooms' | 'types';
  onBranchChange: (id: number) => void;
  onBooking: (code: string) => void;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}
type Room = {
  floor_position: number | null;
  is_customized: number;
  room_id: number;
  room_number: string;
  floor: number;
  grade: string;
  grade_id: number;
  status: string;
  housekeeping: string;
  updated_at: string;
  is_hidden: number;
  hidden_direct: number;
  is_active: number;
  features: string;
  common_features: string;
  note: string;
  area: number;
  bed_config: string;
  base_price: number;
  max_occupancy: number;
  child_capacity: number;
};
type Slot = {
  room_id: number | null;
  grade: string;
  booking_status: string;
  booking_type: string;
  booking_code: string;
  start_at: string;
  end_at: string;
};
type Block = {
  retirement_state?: string;
  room_id: number;
  id: number;
  from_at: string;
  to_at: string | null;
  reason: string;
};
type Board = {
  floors: Floor[];
  rooms: Room[];
  features: { id: number; name: string }[];
  slots: Slot[];
  blocks: Block[];
  history: {
    entity_id: number;
    actor: string;
    created_at: string;
    action: string;
    old_value: string;
    new_value: string;
  }[];
};
const states = {
  busy: 'Đang ở',
  stop: 'Bảo trì / Tạm đóng',
  off: 'Đã ẩn',
  empty: 'Chưa gán hạng',
  dirty: 'Cần dọn',
  soon: 'Sắp nhận',
  free: 'Sẵn sàng',
};
type State = keyof typeof states;
const readFeatures = (room: Room) => room.features?.split(',').map(Number) || [];

export function RoomsScreen({
  currentUser,
  selectedBranchId,
  initialTab,
  onShowToast,
  onBranchChange,
  onBooking,
}: Props) {
  const admin = currentUser.role === 'admin';
  const [types, setTypes] = useState(admin && initialTab === 'types');
  const setup = admin;
  const [branches, setBranches] = useState<Branch[]>([]);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [featureList, setFeatureList] = useState<CatalogItem[]>([]);
  const [manage, setManage] = useState(false);
  const [revision, bump] = useState(0);
  const [error, setError] = useState('');
  const refresh = () => bump((n) => n + 1);
  useEffect(() => {
    let live = true;
    Promise.all([
      api.get('/admin/branches'),
      ...(admin ? [api.get('/admin/grades'), api.get<CatalogItem[]>('/admin/room-features')] : []),
    ])
      .then(([b, g, f]) => {
        if (!live) return;
        setBranches(b.data);
        if (admin) {
          setGrades(g.data);
          setFeatureList(f.data);
        }
      })
      .catch((e) => setError(errorText(e)));
    return () => {
      live = false;
    };
  }, [revision, admin]);
  const id = admin ? selectedBranchId : currentUser.branchId;
  const branch = branches.find((b) => b.id === id);
  return (
    <div className="property form-stack">
      <div className="bar spread">
        <div className="bar">
          {admin && (
            <button
              aria-pressed={types}
              onClick={() => {
                setTypes(true);
              }}
            >
              Loại phòng · Toàn hệ thống
            </button>
          )}
          <button aria-pressed={!types} onClick={() => setTypes(false)}>
            Phòng · Theo tầng
          </button>
        </div>
        {!types && <b>{setup ? 'Thiết lập' : 'Vận hành'}</b>}
      </div>
      {error && <p role="alert">{error}</p>}
      {types ? (
        <Grades grades={grades} refresh={refresh} />
      ) : (
        <>
          {!branch ? (
            <>
              <h3>Chọn chi nhánh để mở sơ đồ</h3>
              <div className="cards">
                {branches.map((b) => (
                  <article className="prop-card form-stack" key={b.id}>
                    <h3>{b.name}</h3>
                    <p>
                      {b.floor_count} tầng · {b.total_rooms} phòng · {b.assigned_rooms} đã gán hạng
                    </p>
                    <button onClick={() => onBranchChange(b.id)}>Mở sơ đồ</button>
                  </article>
                ))}
              </div>
            </>
          ) : (
            <RoomBoard
              key={branch.id + '-' + setup}
              branch={branch}
              setup={setup}
              grades={grades}
              revision={revision}
              refresh={refresh}
              manage={() => setManage(true)}
              toast={onShowToast}
              onBooking={onBooking}
              canMaintain
            />
          )}
          {manage && admin && (
            <RoomCatalogModal
              kind="room-features"
              onClose={() => setManage(false)}
              items={featureList}
              onChange={async () => {
                setFeatureList((await api.get<CatalogItem[]>('/admin/room-features')).data);
                refresh();
              }}
            />
          )}
        </>
      )}
    </div>
  );
}

function RoomBoard({
  branch,
  setup,
  grades,
  revision,
  refresh,
  manage,
  toast,
  onBooking,
  canMaintain,
}: {
  branch: Branch;
  setup: boolean;
  grades: Grade[];
  revision: number;
  refresh: () => void;
  manage: () => void;
  toast: Props['onShowToast'];
  onBooking: Props['onBooking'];
  canMaintain: boolean;
}) {
  const [templates, setTemplates] = useState<FloorTemplate[]>([]);
  const [templateAction, setTemplateAction] = useState<TemplateAction>();
  const [position, setPosition] = useState('');
  const [customized, setCustomized] = useState(false);
  const [board, setBoard] = useState<Board>();
  const [selected, select] = useState<number[]>([]);
  const [detail, show] = useState<Room>();
  const [closing,setClosing]=useState(false);
  const [schedule, scheduleRoom] = useState<Room[]>();
  const [multi, setMulti] = useState(false);
  const [status, filter] = useState(''),
    [floor, level] = useState(''),
    [grade, setGrade] = useState(''),
    [term, search] = useState('');
  const [at, setAt] = useState('');
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const [destination, assign] = useState(0);
  const [note, setNote] = useState(''),
    [number, setNumber] = useState(''),
    [targetFloor, setTargetFloor] = useState(0);
  const [features, choose] = useState<number[]>([]);
  const base = '/admin/branches/' + branch.id;
  useEffect(() => {
    let live = true;
    if (setup)
      api
        .get<FloorTemplate[]>(base + '/templates')
        .then((res) => {
          if (live) setTemplates(res.data);
        })
        .catch((e) => {
          if (live) setError(errorText(e));
        });
    return () => {
      live = false;
    };
  }, [base, setup, revision]);
  useEffect(() => {
    let live = true;
    const load = () =>
      api
        .get<Board>(base + '/board')
        .then((r) => {
          if (live) {
            setBoard(r.data);
            setError('');
          }
        })
        .catch((e) => {
          if (live) setError(errorText(e));
        });
    void load();
    const timer = window.setInterval(() => {
      if (!setup && !detail && !schedule) void load();
    }, 30000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [base, revision, detail, schedule, setup]);
  if (!board) return <p role="status">{error || 'Đang tải sơ đồ…'}</p>;
  const data = board;
  const now = at ? Date.parse(at + ':00+07:00') : Date.now();
  const date = at.slice(0, 10) || today();
  const closed =
    branch.closure_start &&
    branch.closure_start <= date &&
    (!branch.closure_end || branch.closure_end >= date);
  const activeBlock = (r: Room, time = now) =>
    data.blocks.find(
      (b) =>
        b.room_id === r.room_id && Date.parse(b.from_at) <= time && (!b.to_at || Date.parse(b.to_at) > time),
    );
  const inMaintenance = (r: Room) => r.status === 'maintenance' || Boolean(activeBlock(r, Date.now()));
  const slots = (r: Room) => data.slots.filter((b) => b.room_id === r.room_id);
  function state(r: Room): State {
    const list = slots(r);
    if (
      (!at && r.status === 'occupied') ||
      list.some(
        (b) =>
          b.booking_status === 'checked_in' &&
          (!at || (Date.parse(b.start_at) <= now && Date.parse(b.end_at) > now)),
      )
    )
      return 'busy';
    if (closed || activeBlock(r) || ['maintenance', 'inactive'].includes(r.status)) return 'stop';
    if (r.is_hidden || branch.status === 'hidden' || (r.grade_id && !r.is_active)) return 'off';
    if (!r.grade_id) return 'empty';
    if (branch.status !== 'active') return 'off';
    if (r.housekeeping === 'dirty' || r.status === 'cleaning') return 'dirty';
    if (list.some((b) => Date.parse(b.end_at) > now && Date.parse(b.start_at) < now + 6 * 3600000))
      return 'soon';
    return 'free';
  }
  const hiddenFloors = new Set(data.floors.filter(f=>f.is_hidden).map(f=>f.floor));
  const shownRooms = setup ? data.rooms : data.rooms.filter(r=>!hiddenFloors.has(r.floor));
  const visible = shownRooms.filter(
    (r) =>
      (!status || state(r) === status) &&
      (!floor || String(r.floor) === floor) &&
      (!grade || r.grade === grade) &&
      r.room_number.toLowerCase().includes(term.toLowerCase()),
  );
  const chosen = shownRooms.filter((r) => selected.includes(r.room_id));
  const ending = chosen.filter(r => r.status === 'maintenance' || data.blocks.some(block =>
    block.room_id === r.room_id && !block.retirement_state && Date.parse(block.from_at) <= now &&
    (!block.to_at || Date.parse(block.to_at) > now)));
  function finishSelected() {
    const names = ending.map(r=>r.room_number).join(', ');
    if (!ending.length || !confirm('Kết thúc bảo trì ' + names + '? Lịch tương lai và lịch đóng chi nhánh vẫn giữ nguyên.')) return;
    void send(base+'/maintenance/end', { room_ids: ending.map(r=>r.room_id) }, 'Đã kết thúc bảo trì ' + ending.length + ' phòng.');
  }
  const target = grades.find((g) => g.id === destination);
  function pick(list: Room[]) {
    const keys = list.map((r) => r.room_id);
    select(
      keys.every((k) => selected.includes(k))
        ? selected.filter((k) => !keys.includes(k))
        : [...new Set([...selected, ...keys])],
    );
  }
  function open(r: Room) {
    setError('');
    show(r);
    setNote(r.note || '');
    setNumber(r.room_number);
    setPosition(r.floor_position ? String(r.floor_position) : '');
    setCustomized(!!r.is_customized);
    setTargetFloor(r.floor);
    choose(readFeatures(r));
  }
  function done(message: string) {
    select([]);
    setMulti(false);
    show(undefined);
    setClosing(false);
    scheduleRoom(undefined);
    setError('');
    assign(0);
    toast(message, 'success');
    refresh();
  }
  async function send(path: string, body: object, message = 'Đã cập nhật phòng.') {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await api.put(path, body);
      done(message);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  function configure(list: Room[], changes: object, action: string) {
    if (
      !list.length ||
      !confirm(action + '\n' + list.map((r) => r.room_number + ' · ' + (r.grade || 'Chưa gán')).join('\n'))
    )
      return;
    void send(base + '/configuration', {
      rooms: list.map((r) => ({ id: r.room_id, version: r.updated_at })),
      ...changes,
    });
  }
  const pending = data.slots.filter((s) => !s.room_id);
  return (
    <>
      <div className="prop-card form-stack">
        <div className="bar spread">
          <div>
            <h3>{branch.name}</h3>
            <p>
              {data.floors.length-(setup?0:hiddenFloors.size)} tầng · {shownRooms.length} phòng ·{' '}
              {setup ? 'Bấm vào phòng để xem chi tiết' : 'Tự cập nhật mỗi 30 giây'}
            </p>
          </div>
          <div className="bar">
            {!setup && (branch.closure_start && (!branch.closure_end || branch.closure_end>=today()) ?
              <button disabled={busy} onClick={()=>{if(confirm('Gỡ lịch đóng chi nhánh? Các đơn đã hủy không tự khôi phục.'))void send(base+'/reopen',{},'Đã gỡ lịch đóng chi nhánh.')}}>Gỡ lịch đóng · {branch.closure_start}</button> :
              <button onClick={()=>setClosing(true)}>Tạm đóng chi nhánh</button>)}
            {setup && (
              <button className="primary" onClick={() => setTemplateAction({})}>
                Mẫu tầng
              </button>
            )}
            {setup && <button onClick={manage}>Đặc điểm riêng</button>}
            <button
              onClick={() => {
                select([]);
                refresh();
              }}
            >
              Làm mới
            </button>
          </div>
        </div>
        {branch.status !== 'active' && (
          <p role="alert">
            {branch.status === 'hidden'
              ? 'Chi nhánh đã ẩn'
              : 'Đang thiết lập. Gán hạng rồi mở bán tại Quản lý chi nhánh.'}
          </p>
        )}
        {branch.closure_start && (!branch.closure_end || branch.closure_end >= today()) && (
          <p role="alert">
            Ngừng nhận khách từ {formatDate(branch.closure_start)}{' '}
            {branch.closure_end ? 'đến hết ' + formatDate(branch.closure_end) : 'đến khi mở lại'}
          </p>
        )}
        <div className="bar">
          <input
            aria-label="Tìm mã phòng"
            placeholder="Tìm mã phòng"
            value={term}
            onChange={(e) => search(e.target.value)}
          />
          <select aria-label="Tầng" value={floor} onChange={(e) => level(e.target.value)}>
            <option value="">Tất cả tầng</option>
            {data.floors.filter(f=>setup || !f.is_hidden).map((f) => (
              <option key={f.floor} value={f.floor}>
                {f.label}
              </option>
            ))}
          </select>
          <select aria-label="Hạng" value={grade} onChange={(e) => setGrade(e.target.value)}>
            <option value="">Tất cả hạng</option>
            {[...new Set(shownRooms.map((r) => r.grade).filter(Boolean))].map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
          <select aria-label="Trạng thái" value={status} onChange={(e) => filter(e.target.value)}>
            <option value="">Tất cả trạng thái</option>
            {Object.entries(states).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          {!setup && (
            <>
              {!multi && (
                <DateInput
                  withTime
                  aria-label="Tra lịch dự kiến"
                  value={at}
                  onValueChange={(dateValue) => setAt(dateValue)}
                />
              )}
              {at && <button onClick={() => setAt('')}>Về hiện tại</button>}
            </>
          )}
        </div>
        <div className="bar">
          {Object.entries(states).map(([key, label]) => (
            <span key={key} className={'legend ' + key}>
              {label} · {shownRooms.filter((r) => state(r) === key).length}
            </span>
          ))}
        </div>
        {!!pending.length && (
          <p>
            Chờ phân phòng ·{' '}
            {[...new Set(pending.map((x) => x.grade))]
              .map((g) => g + ' × ' + pending.filter((x) => x.grade === g).length)
              .join(' · ')}
          </p>
        )}
        {at && <small>Lịch dự kiến theo giờ Việt Nam. Vệ sinh và cấu hình theo dữ liệu hiện tại.</small>}
      </div>
      {error && !detail && <p role="alert">{error}</p>}
      <div className={canMaintain && !at ? 'room-layout' : ''}>
        {canMaintain && !at && (
          <aside className="selection form-stack">
            <h3>{setup ? 'Gán hạng phòng' : 'Bảo trì phòng'}</h3>
            <button
              aria-pressed={multi}
              onClick={() => {
                setMulti(!multi);
                select([]);
                assign(0);
              }}
            >
              {multi ? 'Thoát chọn nhiều' : 'Chọn nhiều phòng'}
            </button>
            {setup && (
              <button onClick={() => setTemplateAction({ positions: true })}>Chọn theo vị trí</button>
            )}
            {multi && (
              <>
                <b>{chosen.length} phòng đã chọn</b>
                <button disabled={!visible.length} onClick={() => pick(visible)}>
                  {visible.length && visible.every((r) => selected.includes(r.room_id))
                    ? 'Bỏ chọn tất cả'
                    : 'Chọn tất cả'}{' '}
                  ({visible.length})
                </button>
                {setup && (
                  <button
                    disabled={!visible.some((r) => !r.grade_id)}
                    onClick={() => pick(visible.filter((r) => !r.grade_id))}
                  >
                    Chọn chưa gán
                  </button>
                )}
                {!!chosen.length && (
                  <>
                    {setup && (
                      <>
                        <select
                          aria-label="Hạng mới"
                          value={destination}
                          onChange={(e) => assign(+e.target.value)}
                        >
                          <option value={0}>Chọn hạng mới</option>
                          {grades
                            .filter((g) => g.is_active)
                            .map((g) => (
                              <option key={g.id} value={g.id}>
                                {g.name} · {cash(g.base_price)}
                              </option>
                            ))}
                        </select>
                        <button
                          className="primary"
                          disabled={!target || busy}
                          onClick={() =>
                            configure(
                              chosen,
                              { grade_id: destination },
                              'Gán ' +
                                target?.name +
                                ' · ' +
                                cash(target!.base_price) +
                                ' cho các phòng sau?',
                            )
                          }
                        >
                          Gán hạng
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => configure(chosen, { hidden: true }, 'Ẩn các phòng sau?')}
                        >
                          Ẩn
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => configure(chosen, { hidden: false }, 'Hiện lại các phòng sau?')}
                        >
                          Hiện lại
                        </button>
                      </>
                    )}
                    <button disabled={busy} onClick={() => scheduleRoom(chosen)}>
                      Bảo trì tất cả
                    </button>
                    {!setup && <button disabled={busy || !ending.length} onClick={finishSelected}>
                      Kết thúc bảo trì ({ending.length}/{chosen.length} phòng)
                    </button>}
                    <button onClick={() => select([])}>Bỏ chọn</button>
                    <small className="room-summary">{chosen.map((r) => r.room_number).join(' · ')}</small>
                  </>
                )}
              </>
            )}
          </aside>
        )}
        <div className="prop-panel">
          {!visible.length && <p>Không có phòng phù hợp.</p>}
          {data.floors.map((f) => {
            const list = visible.filter((r) => r.floor === f.floor);
            if (!list.length) return null;
            const template = setup && templates.find(t=>t.id===f.template_id);
            const units = data.rooms.filter(r=>r.floor===f.floor);
            const mismatch = (r:Room) => {
              if (!template || r.is_customized) return false;
              const item=template.items.find(i=>i.floor_position===r.floor_position);
              return !item || item.grade_id!==r.grade_id || item.feature_ids.join()!==(r.features||'').split(',').sort((a,b)=>+a-+b).join();
            };
            const exceptions = units.filter(r=>r.is_customized).length;
            const pending = units.filter(mismatch);

            return (
              <section className="level" key={f.floor}>
                <div>
                  <b>{f.label}</b>
                  <p>
                    {list.length} phòng {f.is_hidden ? '· Ẩn' : ''}
                  </p>
                  {template && <div className="space-y-1 text-xs">
                    <b>{template.name}</b>
                    {(f.template_revision ?? 0) < template.revision && (
                      <div><span className="inline-block rounded-md bg-amber-100 px-2 py-1 font-semibold text-amber-900">
                        Mẫu đã có phiên bản mới
                      </span></div>
                    )}
                    <p>{units.length-exceptions-pending.length}/{units.length} đúng mẫu · {exceptions} tùy chỉnh</p>
                    {!!pending.length && <details><summary className="text-amber-800 cursor-pointer">{pending.length} chờ xử lý</summary>
                      {pending.map(r=><p key={r.room_id}>{r.room_number} · {!r.floor_position ? 'Thiếu vị trí' : !template.items.some(i=>i.floor_position===r.floor_position) ? 'Ngoài mẫu' : slots(r).length ? 'Kiểm tra lịch đặt' : 'Khác hạng hoặc đặc điểm'}</p>)}</details>}
                    {!multi && <button onClick={()=>setTemplateAction({recheck:f})}>Kiểm tra và áp dụng lại</button>}
                  </div>}
                  {setup && !multi && (
                    <button onClick={() => setTemplateAction({ source: f.floor })}>
                      Tạo mẫu từ tầng này
                    </button>
                  )}
                  {multi && <button onClick={() => pick(list)}>Chọn tầng</button>}
                </div>
                <div className="units">
                  {list.map((r) => {
                    const key = state(r);
                    const next =
                      slots(r).find((s) => !at && s.booking_status === 'checked_in') ??
                      slots(r).find((s) => Date.parse(s.end_at) > now);
                    return (
                      <div key={r.room_id} className="form-stack" style={{ gap: 4 }}>
                        <button
                          className={'unit ' + key}
                          aria-pressed={multi ? selected.includes(r.room_id) : undefined}
                          onClick={() => (multi ? pick([r]) : open(r))}
                        >
                          <strong>
                            {multi && selected.includes(r.room_id) ? '✓ ' : ''}
                            {r.room_number}
                          </strong>
                          {!at && slots(r).some(b=>b.booking_status==='checked_in' && Date.parse(b.end_at)<Date.now()) && <strong>Quá giờ · Kiểm tra khách</strong>}
                          <span>{r.grade || 'Chưa gán hạng'}</span>
                          <span className="text-xs font-semibold tabular-nums" title={'Giá hạng phòng tại khu vực '+branch.price_zone}>
                            {r.grade_id && r.base_price!=null ? cash(Number(r.base_price)) : 'Chưa định giá'}
                          </span>
                          {setup && (
                            <small>
                              {r.floor_position
                                ? 'Vị trí ' + String(r.floor_position).padStart(2, '0')
                                : 'Chưa có vị trí'}
                              {r.is_customized ? ' · Tùy chỉnh riêng' : mismatch(r) ? ' · Lệch mẫu' : ''}
                            </small>
                          )}
                          <em>
                            {states[key]}
                            {key === 'busy' && (activeBlock(r) || closed) ? ' · Trùng lịch' : ''}
                          </em>
                          {next && (
                            <em>
                              {next.booking_status === 'checked_in'
                                ? next.booking_type === 'hourly'
                                  ? 'Dự kiến trả ' + when(next.end_at)
                                  : 'Trả ' + when(next.end_at)
                                : 'Nhận ' + when(next.start_at)}
                            </em>
                          )}
                        </button>
                        {!multi && canMaintain && !at && (
                          <div className="bar">
                            <button
                              aria-label={`Bảo trì phòng ${r.room_number}`}
                              onClick={() => {
                                open(r);
                                if (!inMaintenance(r) && !data.blocks.some((b) => b.room_id === r.room_id))
                                  scheduleRoom([r]);
                              }}
                            >
                              Bảo trì
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>
      {closing && !setup && <Schedule branch={branch} close={()=>setClosing(false)} done={done}/>}
      {schedule && (
        <Schedule branch={branch} rooms={schedule} close={() => scheduleRoom(undefined)} done={done} />
      )}
      {setup && templateAction && (
        <FloorTemplates
          branch={branch}
          board={data}
          templates={templates}
          grades={grades}
          action={templateAction}
          onClose={() => setTemplateAction(undefined)}
          onChange={(message) => {
            refresh();
            toast(message, 'success');
            select([]);
            setMulti(false);
          }}
          onPick={(keys) => {
            setTemplateAction(undefined);
            select(keys);
            setMulti(true);
            filter('');
            level('');
            setGrade('');
            search('');
          }}
        />
      )}
      {detail && !schedule && (
        <Drawer isOpen title={'Phòng ' + detail.room_number} onClose={() => !busy && show(undefined)}>
          <div className="property form-stack">
            <div>
              <h3>{branch.name}</h3>
              <p>
                {detail.grade || 'Chưa gán hạng'} {detail.grade && '· ' + cash(detail.base_price) + '/đêm'}
              </p>
              {detail.grade && (
                <p>
                  {detail.area} m² · {detail.bed_config} · {detail.max_occupancy} người lớn,{' '}
                  {detail.child_capacity} trẻ em
                </p>
              )}
              <p>Tiện ích chung · {detail.common_features || 'Chưa khai báo'}</p>
            </div>
            {setup && !!detail.grade_id && (
              <GradeRooms key={detail.grade_id} gradeId={detail.grade_id} currentRoom={detail.room_id} />
            )}
            {setup ? (
              <>
                <div className="pair">
                  <label>
                    Mã phòng
                    <input value={number} onChange={(e) => setNumber(e.target.value)} />
                  </label>
                  <label>
                    Tầng
                    <select value={targetFloor} onChange={(e) => setTargetFloor(+e.target.value)}>
                      {data.floors.map((f) => (
                        <option key={f.floor} value={f.floor}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <label>
                  Vị trí trên tầng
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={position}
                    onChange={(e) => setPosition(e.target.value)}
                    placeholder="Chưa xác định"
                  />
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={customized}
                    disabled={
                      !!detail.is_customized &&
                      data.floors.some((f) => f.floor === detail.floor && !!f.template_id)
                    }
                    onChange={(e) => setCustomized(e.target.checked)}
                  />
                  Giữ tùy chỉnh riêng khi áp dụng mẫu
                </label>
                {detail.is_customized &&
                data.floors.some(
                  (f) =>
                    f.floor === detail.floor &&
                    f.template_id &&
                    templates.some((t) => t.id === f.template_id),
                ) ? (
                  <button
                    onClick={() => {
                      show(undefined);
                      setTemplateAction({ reset: detail });
                    }}
                  >
                    Khôi phục theo mẫu
                  </button>
                ) : null}
                <h3>Đặc điểm riêng · Không phụ thu</h3>
                <div className="bar">
                  {data.features.map((f) => (
                    <label key={f.id}>
                      <input
                        type="checkbox"
                        checked={features.includes(f.id)}
                        onChange={(e) =>
                          choose(
                            e.target.checked ? [...features, f.id] : features.filter((id) => id !== f.id),
                          )
                        }
                      />
                      {f.name}
                    </label>
                  ))}
                </div>
                <label>
                  Ghi chú nội bộ
                  <textarea value={note} onChange={(e) => setNote(e.target.value)} />
                </label>
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() =>
                    configure(
                      [detail],
                      {
                        room_number: number,
                        note,
                        feature_ids: features,
                        floor: targetFloor,
                        floor_position: position === '' ? null : Number(position),
                        customized,
                      },
                      'Lưu chi tiết phòng?',
                    )
                  }
                >
                  Lưu phòng
                </button>
              </>
            ) : (
              <>
                <p>
                  Đặc điểm riêng ·{' '}
                  {data.features
                    .filter((f) => features.includes(f.id))
                    .map((f) => f.name)
                    .join(', ') || 'Chưa có'}
                </p>
                <p>{detail.note}</p>
                <h3>Vận hành</h3>
                <div className="bar">
                  <button
                    disabled={busy || !!at}
                    onClick={() =>
                      send('/admin/rooms/' + detail.room_id + '/housekeeping', {
                        housekeeping:
                          detail.housekeeping === 'dirty' || detail.status === 'cleaning' ? 'clean' : 'dirty',
                      })
                    }
                  >
                    {detail.housekeeping === 'dirty' || detail.status === 'cleaning'
                      ? 'Xác nhận đã dọn'
                      : 'Đánh dấu cần dọn'}
                  </button>
                </div>
              </>
            )}
            {error && <p role="alert">{error}</p>}
            <h3>Bảo trì phòng</h3>
            {closed && (
              <p>
                Chi nhánh đang có lịch đóng. Phòng còn chịu lịch đóng của chi nhánh sau khi kết thúc bảo trì
                riêng.
              </p>
            )}
            {detail.status === 'inactive' && (
              <p>Phòng đang ngừng hoạt động. Kiểm tra cấu hình phòng và chi nhánh.</p>
            )}
            {inMaintenance(detail) && <p role="status">Phòng đang bảo trì.</p>}
            {canMaintain && !at && (
              <div className="bar">
                <button disabled={busy} onClick={() => scheduleRoom([detail])}>
                  Lên lịch bảo trì
                </button>
                {!setup && inMaintenance(detail) && (
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() =>
                      send(
                        '/admin/rooms/' + detail.room_id + '/maintenance',
                        { enabled: false },
                        'Đã kết thúc bảo trì phòng ' + detail.room_number + '.',
                      )
                    }
                  >
                    Kết thúc bảo trì
                  </button>
                )}
              </div>
            )}
            {data.blocks
              .filter((b) => b.room_id === detail.room_id)
              .map((b) => (
                <p key={b.id}>
                  {b.retirement_state ? (
                    'Ngừng sử dụng từ ' + when(b.from_at)
                  ) : (
                    <>
                      Bảo trì · {when(b.from_at)} – {b.to_at ? when(b.to_at) : 'chưa xác định'} · {b.reason}
                    </>
                  )}
                  {!setup && !b.retirement_state && canMaintain && !at && Date.parse(b.from_at) > Date.now() && (
                    <button
                      disabled={busy}
                      onClick={() => {
                        if (confirm('Gỡ lịch bảo trì này? Đơn đã hủy sẽ không tự khôi phục.'))
                          void send('/admin/rooms/' + detail.room_id + '/blocks/' + b.id + '/end', {});
                      }}
                    >
                      Gỡ lịch
                    </button>
                  )}
                </p>
              ))}
            <h3>Lịch sử dụng</h3>
            {slots(detail).map((s) => (
              <button key={s.booking_code} onClick={() => onBooking(s.booking_code)}>
                {s.booking_code} · {when(s.start_at)} → {when(s.end_at)}
              </button>
            ))}
            {!slots(detail).length && <p>Chưa có đơn gắn với phòng.</p>}
            <h3>Lịch sử thay đổi</h3>
            {data.history
              .filter((h) => h.entity_id === detail.room_id)
              .map((h, i) => (
                <details key={i}>
                  <summary>
                    {when(h.created_at)} · {h.actor} · {h.action}
                  </summary>
                  <p>
                    {h.old_value} → {h.new_value}
                  </p>
                </details>
              ))}
          </div>
        </Drawer>
      )}
    </>
  );
}
