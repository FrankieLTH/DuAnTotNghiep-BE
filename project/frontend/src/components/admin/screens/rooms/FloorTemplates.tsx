import { useState } from 'react';
import api from '../../../../services/api';
import { Drawer } from '../../AdminUI';
import { Branch, Floor, errorText } from './PropertyUI';
import type { Grade } from './Grades';

type Item = { floor_position: number; grade_id: number; feature_ids: number[]; grade?: string };
export type FloorTemplate = {
  id: number;
  name: string;
  revision: number;
  is_default: boolean;
  room_count: number;
  floor_count: number;
  items: Item[];
};
type Draft = { id?: number; revision?: number; name: string; is_default: boolean; items: Item[] };
type Unit = {
  room_id: number;
  room_number: string;
  floor: number;
  floor_position: number | null;
  grade_id: number;
  features: string;
};
type Board = { rooms: Unit[]; floors: Floor[]; features: { id: number; name: string }[] };
export type TemplateAction = { recheck?: Floor; source?: number; positions?: boolean; reset?: Unit };
type Preview = {
  token: string;
  warning?: string;
  rooms: {
    id: number;
    number: string;
    position: number;
    floor: number;
    before: string;
    after: number;
    features: string;
    changed: boolean;
    skip?: string;
  }[];
};
const tag = (position: number) => String(position).padStart(2, '0');
const toggle = (a: number[], n: number) => (a.includes(n) ? a.filter((x) => x !== n) : [...a, n]);
const blank = (i: number): Item => ({ floor_position: i + 1, grade_id: 0, feature_ids: [] });

function Scope({
  floors,
  selected,
  change,
}: {
  floors: Floor[];
  selected: number[];
  change: (ids: number[]) => void;
}) {
  const sorted = [...floors].sort((a, b) => a.floor - b.floor);
  const [mode, setMode] = useState(selected.length === floors.length ? 'all' : 'choose');
  const [low, setLow] = useState(sorted[0]?.floor ?? 0);
  const [high, setHigh] = useState(sorted[sorted.length - 1]?.floor ?? 0);
  function range(a: number, b: number) {
    setLow(a);
    setHigh(b);
    change(sorted.filter((f) => f.floor >= a && f.floor <= b).map((f) => f.floor));
  }
  return (
    <section className="prop-panel form-stack">
      <div className="bar spread">
        <h3>Phạm vi · {selected.length} tầng</h3>
        <select
          aria-label="Phạm vi tầng"
          value={mode}
          onChange={(e) => {
            const v = e.target.value;
            setMode(v);
            if (v === 'range') range(low, high);
            else change(v === 'all' ? sorted.map((f) => f.floor) : []);
          }}
        >
          <option value="all">Tất cả tầng</option>
          <option value="range">Theo dãy tầng</option>
          <option value="choose">Chọn tầng cụ thể</option>
        </select>
      </div>
      {mode === 'range' && (
        <div className="pair">
          {['Từ tầng', 'Đến tầng'].map((label, i) => (
            <label key={i}>
              {label}
              <select
                value={i ? high : low}
                onChange={(e) => (i ? range(low, +e.target.value) : range(+e.target.value, high))}
              >
                {sorted.map((f) => (
                  <option key={f.floor} value={f.floor}>
                    {f.label}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      )}
      {mode === 'choose' && (
        <div className="bar template-scroll">
          {sorted.map((f) => (
            <button
              key={f.floor}
              aria-pressed={selected.includes(f.floor)}
              onClick={() => change(toggle(selected, f.floor))}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

export function FloorTemplates({
  branch,
  board,
  templates,
  grades,
  action,
  onClose,
  onChange,
  onPick,
}: {
  branch: Branch;
  board: Board;
  templates: FloorTemplate[];
  grades: Grade[];
  action: TemplateAction;
  onClose: () => void;
  onChange: (message: string) => void;
  onPick: (ids: number[]) => void;
}) {
  const base = '/admin/branches/' + branch.id + '/templates';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [positions, setPositions] = useState<number[]>([]);
  const [scope, setScope] = useState(
    action.recheck ? [action.recheck.floor] : board.floors.map((f) => f.floor),
  );
  const [grade, setGrade] = useState(0);
  const [features, setFeatures] = useState<number[]>([]);
  const [preview, setPreview] = useState<Preview>();
  const [chosen, setChosen] = useState(() =>
    action.recheck
      ? templates.find((t) => t.id === action.recheck?.template_id)
      : action.reset
        ? templates.find(
            (t) => t.id === board.floors.find((f) => f.floor === action.reset?.floor)?.template_id,
          )
        : undefined,
  );
  const source = board.rooms.filter((r) => r.floor === action.source);
  const [draft, setDraft] = useState<Draft | undefined>(() => {
    if (action.source === undefined) return;
    const count = Math.max(1, ...source.map((r) => r.floor_position || 0));
    return {
      name: 'Mẫu tầng ' + action.source,
      is_default: !templates.length,
      items: Array.from({ length: Math.min(count, 500) }, (_, i) => {
        const room = source.find((r) => r.floor_position === i + 1);
        return room
          ? {
              floor_position: i + 1,
              grade_id: room.grade_id || 0,
              feature_ids: room.features?.split(',').map(Number) || [],
            }
          : blank(i);
      }),
    };
  });
  const [copyFeatures, setCopyFeatures] = useState(true);
  const [mode, setMode] = useState<'save' | 'linked' | 'choose'>();
  const linked = board.floors.filter((f) => draft?.id && f.template_id === draft.id).map((f) => f.floor);
  const linkedRooms = board.rooms.filter((r) => linked.includes(r.floor)).length;
  const payload = draft && {
    ...draft,
    items: draft.items.map((x) => ({ ...x, feature_ids: copyFeatures ? x.feature_ids : [] })),
  };
  const [afterSave, setAfterSave] = useState(false);
  const positionList = Array.from(
    new Set(board.rooms.map((r) => r.floor_position).filter((p): p is number => !!p)),
  ).sort((a, b) => a - b);
  const matches = board.rooms.filter(
    (r) => scope.includes(r.floor) && r.floor_position && positions.includes(r.floor_position),
  );
  const gradeName = (id: number) => grades.find((g) => g.id === id)?.name || 'Chưa gán';
  const featureText = (ids: number[]) =>
    ids.map((id) => board.features.find((f) => f.id === id)?.name || 'Đã ẩn').join(', ');
  function edit(t?: FloorTemplate, clone = false) {
    setError('');
    setPositions([]);
    setGrade(0);
    setFeatures([]);
    setCopyFeatures(true);
    setDraft(
      t
        ? {
            id: clone ? undefined : t.id,
            revision: clone ? undefined : t.revision,
            name: t.name + (clone ? ' (bản sao)' : ''),
            is_default: !clone && !!t.is_default,
            items: t.items,
          }
        : {
            name: '',
            is_default: !templates.length,
            items: Array.from({ length: branch.rooms_per_floor || 1 }, (_, i) => blank(i)),
          },
    );
  }
  function pickPosition(i: Item) {
    if (!positions.length) {
      setGrade(i.grade_id || 0);
      setFeatures(i.feature_ids);
    }
    setPositions(toggle(positions, i.floor_position));
  }
  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (e) {
      setError(errorText(e));
      setPreview(undefined);
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!draft || !payload) return;
    const { items } = payload;
    const { data } = await api.post(base, payload);
    onChange('Đã lưu mẫu. Các phòng hiện có vẫn giữ nguyên.');
    if (draft.id) {
      onClose();
      return;
    }
    setDraft(undefined);
    setAfterSave(true);
    setChosen({
      ...draft,
      items,
      id: data.id,
      revision: data.revision,
      room_count: items.length,
      floor_count: 0,
    });
  }
  async function apply() {
    const target = mode ? payload : chosen;
    if (!target?.id) return;
    const { data } = await api.post(base + '/' + target.id + '/' + (preview ? 'confirm' : 'preview'), {
      revision: target.revision,
      ...(mode ? { draft: payload, linkedOnly: mode === 'linked' } : {}),
      floors: action.reset ? [action.reset.floor] : scope,
      reset_room: action.reset?.room_id,
      token: preview?.token,
    });
    if (!preview) {
      if (mode && payload)
        setChosen({
          ...payload,
          id: target.id,
          revision: target.revision!,
          room_count: payload.items.length,
          floor_count: linked.length,
        });
      setPreview(data);
    } else {
      onChange(
        (mode ? 'Đã lưu mẫu và cập nhật ' : 'Đã cập nhật ') +
          data.updated +
          ' phòng · Bỏ qua ' +
          data.skipped +
          ' phòng.',
      );
      onClose();
    }
  }
  const title = action.positions
    ? 'Chọn theo vị trí'
    : action.reset
      ? 'Khôi phục theo mẫu'
      : chosen
        ? 'Áp dụng mẫu tầng'
        : draft
          ? draft.id
            ? 'Chỉnh sửa mẫu tầng'
            : 'Tạo mẫu tầng'
          : 'Mẫu tầng';
  return (
    <Drawer isOpen width="max-w-3xl" title={title} onClose={() => !busy && onClose()}>
      <div className="property form-stack">
        <div className="bar spread">
          <b>{branch.name}</b>
          {!mode && (draft || chosen) && !action.reset && action.source === undefined && (
            <button
              disabled={busy}
              onClick={() => {
                setDraft(undefined);
                setChosen(undefined);
                setPreview(undefined);
                setError('');
                setAfterSave(false);
                setScope(board.floors.map((f) => f.floor));
              }}
            >
              Danh sách mẫu
            </button>
          )}
        </div>
        {action.positions ? (
          <>
            <p>
              Chọn các vị trí giống nhau trên nhiều tầng. Có thể bỏ chọn từng phòng trên sơ đồ trước khi gán
              hạng.
            </p>
            <div className="bar template-scroll">
              {positionList.map((n) => (
                <button
                  key={n}
                  aria-pressed={positions.includes(n)}
                  onClick={() => setPositions(toggle(positions, n))}
                >
                  {tag(n)}
                </button>
              ))}
            </div>
            {board.rooms.some((r) => !r.floor_position) && (
              <p>Phòng chưa có vị trí sẽ được bỏ qua. Đặt vị trí trong chi tiết phòng.</p>
            )}
            <Scope floors={board.floors} selected={scope} change={setScope} />
            <p className="template-scroll">{matches.map((r) => r.room_number).join(' · ')}</p>
            <button
              className="primary"
              disabled={!matches.length}
              onClick={() => onPick(matches.map((r) => r.room_id))}
            >
              Chọn {matches.length} phòng
            </button>
          </>
        ) : draft && !preview ? (
          <>
            <div className="pair">
              <label>
                Tên mẫu
                <input
                  maxLength={100}
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              </label>
              <label>
                Số vị trí mỗi tầng
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={draft.items.length}
                  onChange={(e) => {
                    const count = Math.max(0, Math.min(500, Math.trunc(+e.target.value)));
                    setDraft({
                      ...draft,
                      items: Array.from({ length: count }, (_, i) => draft.items[i] || blank(i)),
                    });
                    setPositions([]);
                  }}
                />
              </label>
            </div>
            {action.source !== undefined && (
              <>
                <p>Sao chép từ tầng {action.source}. Kiểm tra và gán hạng cho các vị trí còn trống.</p>
                {!!source.filter((r) => !r.floor_position || r.floor_position > 500).length && (
                  <p role="alert">
                    Không thể sao chép vị trí của{' '}
                    {source
                      .filter((r) => !r.floor_position || r.floor_position > 500)
                      .map((r) => r.room_number)
                      .join(', ')}
                    . Kiểm tra vị trí trong chi tiết phòng.
                  </p>
                )}
                <label>
                  <input
                    type="checkbox"
                    checked={copyFeatures}
                    onChange={(e) => setCopyFeatures(e.target.checked)}
                  />
                  Sao chép đặc điểm riêng
                </label>
              </>
            )}
            <div className="bar spread">
              <b>Đã chọn {positions.length} vị trí</b>
              <button
                onClick={() =>
                  setPositions(
                    positions.length === draft.items.length ? [] : draft.items.map((x) => x.floor_position),
                  )
                }
              >
                {positions.length === draft.items.length ? 'Bỏ chọn' : 'Chọn tất cả vị trí'}
              </button>
            </div>
            <div className="template-grid template-scroll">
              {draft.items.map((x) => (
                <button
                  aria-label={'Vị trí ' + tag(x.floor_position)}
                  key={x.floor_position}
                  aria-pressed={positions.includes(x.floor_position)}
                  onClick={() => pickPosition(x)}
                >
                  <strong>{tag(x.floor_position)}</strong>
                  <span>{gradeName(x.grade_id)}</span>
                  {copyFeatures && <span>{featureText(x.feature_ids)}</span>}
                </button>
              ))}
            </div>
            {positions.length > 0 && (
              <section className="prop-panel form-stack">
                <label>
                  Hạng phòng
                  <select value={grade} onChange={(e) => setGrade(+e.target.value)}>
                    <option value={0}>Chọn hạng</option>
                    {grades
                      .filter((g) => g.is_active)
                      .map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                  </select>
                </label>
                {copyFeatures && (
                  <>
                    <b>Đặc điểm riêng</b>
                    <div className="bar">
                      {board.features.map((f) => (
                        <label key={f.id}>
                          <input
                            type="checkbox"
                            checked={features.includes(f.id)}
                            onChange={() => setFeatures(toggle(features, f.id))}
                          />
                          {f.name}
                        </label>
                      ))}
                    </div>
                    <button onClick={() => setFeatures([])}>Bỏ tất cả đặc điểm</button>
                  </>
                )}
                <button
                  className="primary"
                  disabled={!grade}
                  onClick={() => {
                    setDraft({
                      ...draft,
                      items: draft.items.map((x) =>
                        positions.includes(x.floor_position)
                          ? { ...x, grade_id: grade, feature_ids: features }
                          : x,
                      ),
                    });
                    setPositions([]);
                    setFeatures([]);
                    setGrade(0);
                  }}
                >
                  Gán cho {positions.length} vị trí
                </button>
              </section>
            )}
            <label>
              <input
                type="checkbox"
                checked={draft.is_default}
                onChange={(e) => setDraft({ ...draft, is_default: e.target.checked })}
              />
              Đặt làm mẫu mặc định khi thêm tầng
            </label>
            <small>
              {draft.id
                ? 'Khi lưu, bạn có thể chọn các tầng cần cập nhật.'
                : 'Sau khi lưu, bạn có thể chọn các tầng để áp dụng.'}
            </small>
            {draft.items.some((x) => !x.grade_id) && (
              <p>Chưa gán hạng · {draft.items.filter((x) => !x.grade_id).length} vị trí</p>
            )}
            <button
              className="primary"
              disabled={
                busy ||
                !draft.name.trim() ||
                !draft.items.length ||
                draft.items.some((x) => !x.grade_id) ||
                !!positions.length
              }
              onClick={() => {
                if (!draft.id) return void run(save);
                setError('');
                setScope([]);
                setMode('save');
              }}
            >
              Lưu mẫu
            </button>
          </>
        ) : chosen ? (
          <>
            <h3>
              {chosen.name} · {chosen.room_count} vị trí
            </h3>
            {!preview && !action.reset && (
              <p>Chỉ áp dụng cho vị trí có phòng. Không tạo lại phòng đã ngừng sử dụng.</p>
            )}
            {afterSave && (
              <button disabled={busy} onClick={onClose}>
                Chỉ lưu mẫu và đóng
              </button>
            )}
            {action.reset ? (
              <p>Khôi phục hạng và đặc điểm của phòng {action.reset.room_number} theo mẫu hiện tại.</p>
            ) : (
              !preview && (
                <>
                  <Scope floors={board.floors} selected={scope} change={setScope} />
                  <p>Giữ nguyên phòng tùy chỉnh, lịch đặt, bảo trì và vệ sinh.</p>
                </>
              )
            )}
            {preview && (
              <>
                {mode && <p>Mẫu và các tầng đã chọn chỉ được cập nhật khi bạn xác nhận áp dụng.</p>}
                <b>
                  {preview.rooms.filter((r) => !r.skip && r.changed).length} thay đổi ·{' '}
                  {preview.rooms.filter((r) => r.skip).length} bỏ qua ·{' '}
                  {preview.rooms.filter((r) => !r.skip && !r.changed).length} giữ nguyên
                </b>
                <div className="template-scroll">
                  {preview.rooms.map((r) => (
                    <div key={r.id} className="template-preview">
                      <b>{r.number}</b>
                      <div>
                        {r.skip ? (
                          'Giữ nguyên · ' + r.skip
                        ) : (
                          <>
                            {r.before || 'Chưa gán'} → {gradeName(r.after)}
                            <p>
                              Đặc điểm · {featureText(r.features?.split(',').map(Number) || []) || 'Không có'}{' '}
                              → {featureText(chosen.items[r.position - 1].feature_ids) || 'Không có'}
                            </p>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                {preview.warning && <p role="alert">{preview.warning}</p>}
                <button
                  disabled={busy}
                  onClick={() => {
                    setPreview(undefined);
                  }}
                >
                  Quay lại chọn phạm vi
                </button>
              </>
            )}
            <button
              className="primary"
              disabled={busy || !scope.length || !!preview?.warning}
              onClick={() => run(apply)}
            >
              {preview ? 'Xác nhận áp dụng' : 'Kiểm tra ảnh hưởng'}
            </button>
          </>
        ) : (
          <>
            <button className="primary" onClick={() => edit()}>
              + Tạo mẫu mới
            </button>
            {!templates.length && (
              <p>Chưa có mẫu. Bạn cũng có thể chọn “Tạo mẫu từ tầng này” trên sơ đồ phòng.</p>
            )}
            {templates.map((t) => (
              <article key={t.id} className="prop-panel form-stack">
                <h3>
                  {t.name} {t.is_default ? '· Mặc định' : ''}
                </h3>
                <p>
                  {t.room_count} vị trí · Đã liên kết {t.floor_count} tầng
                </p>
                <div className="template-scroll bar">
                  {t.items.map((x) => (
                    <span key={x.floor_position}>
                      {tag(x.floor_position)} · {x.grade}
                    </span>
                  ))}
                </div>
                <div className="bar">
                  <button className="primary" disabled={busy} onClick={() => setChosen(t)}>
                    Áp dụng
                  </button>
                  <button onClick={() => edit(t)}>Chỉnh sửa</button>
                  <button onClick={() => edit(t, true)}>Nhân bản</button>
                  <button
                    disabled={busy}
                    onClick={() => {
                      if (confirm('Xóa mẫu ' + t.name + '? Các phòng hiện có giữ nguyên hạng và đặc điểm.'))
                        void run(async () => {
                          await api.post(base + '/' + t.id + '/remove', { revision: t.revision });
                          onChange('Đã xóa mẫu.');
                        });
                    }}
                  >
                    Xóa mẫu
                  </button>
                </div>
              </article>
            ))}
          </>
        )}
        {error && !mode && <p role="alert">{error}</p>}
      </div>
      {mode && draft && !preview && (
        <dialog
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          aria-labelledby="save-template-title"
          className="m-auto w-[min(94vw,34rem)] max-h-[88vh] overflow-auto rounded-2xl bg-white p-6 text-stone-800 shadow-xl backdrop:bg-stone-900/40"
          onCancel={(e) => {
            e.preventDefault();
            if (!busy) {
              setMode(undefined);
              setChosen(undefined);
              setError('');
            }
          }}
        >
          <h3 id="save-template-title" className="text-lg font-bold">
            Bạn muốn áp dụng thay đổi này như thế nào?
          </h3>
          <p className="my-3 text-sm">
            <b>{draft.name}</b> đang được sử dụng bởi {linked.length} tầng, gồm {linkedRooms} phòng.
          </p>
          <fieldset disabled={busy} className="space-y-2">
            {(
              [
                ['save', 'Chỉ cập nhật mẫu'],
                ['linked', 'Cập nhật tất cả các tầng đang sử dụng mẫu này'],
                ['choose', 'Lựa chọn tầng áp dụng'],
              ] as const
            ).map(([value, label]) => (
              <label
                key={value}
                className={
                  'flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm ' +
                  (mode === value ? 'border-orange-800 bg-orange-50' : 'border-stone-200')
                }
              >
                <input
                  type="radio"
                  name="template-scope"
                  className="accent-orange-800"
                  checked={mode === value}
                  disabled={value === 'linked' && !linked.length}
                  onChange={() => {
                    setMode(value);
                    setScope(value === 'linked' ? linked : []);
                    setError('');
                  }}
                />
                {label}
              </label>
            ))}
            <div className="property form-stack">
              {mode === 'choose' && <Scope floors={board.floors} selected={scope} change={setScope} />}
              {mode === 'linked' && (
                <p className="text-sm">
                  {board.floors
                    .filter((f) => linked.includes(f.floor))
                    .map((f) => f.label)
                    .join(' · ')}
                </p>
              )}
              <p className="text-sm">
                {mode === 'save'
                  ? 'Các phòng hiện có sẽ giữ nguyên.'
                  : 'Phòng tùy chỉnh riêng và phòng có lịch đặt cần bảo vệ sẽ được giữ nguyên.'}
              </p>
              {error && <p role="alert">{error}</p>}
              <div className="bar spread">
                <button
                  onClick={() => {
                    setMode(undefined);
                    setChosen(undefined);
                    setError('');
                  }}
                >
                  Hủy
                </button>
                <button
                  className="primary"
                  disabled={busy || (mode !== 'save' && !scope.length)}
                  onClick={() => run(mode === 'save' ? save : apply)}
                >
                  {mode === 'save' ? 'Lưu mẫu' : 'Kiểm tra ảnh hưởng'}
                </button>
              </div>
            </div>
          </fieldset>
        </dialog>
      )}
    </Drawer>
  );
}
