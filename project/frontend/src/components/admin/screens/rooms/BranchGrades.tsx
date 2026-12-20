import { useState } from 'react';
import api from '../../../../services/api';
import { Drawer } from '../../AdminUI';
import { cash, errorText } from './PropertyUI';

export type GradeOption = { id: number; name: string; base_price: number; is_active: boolean };
export type FeatureOption = { id: number; name: string };
type Choice = { grade_id: number; feature_ids: number[] };
type Floor = { floor: number; label: string; numbers: string[]; preset?: Choice[] };
export type LayoutChoices = Record<string, Record<number, Choice>>;
export const percent = (value: number) =>
  value > 0 ? '+' + value + '%' : value === 0 ? 'Giá gốc' : value + '%';
export function roomChoice(choices: LayoutChoices, floor: string, pos: number) {
  return choices[floor]?.[pos] ?? choices.common?.[pos];
}

export function initialPlan(floors: Floor[], choices: LayoutChoices) {
  const length = Math.max(0, ...floors.map((r) => r.numbers.length));
  const common = Array.from({ length }, (_, i) => choices.common?.[i + 1] ?? null);
  const overrides: LayoutChoices = {};
  for (const f of floors) {
    const values = Object.entries(choices[f.floor] || {}).filter(([k]) => +k <= f.numbers.length);
    if (values.length) overrides[f.floor] = Object.fromEntries(values);
  }
  return { common, overrides };
}

export function BranchGrades({
  floors,
  grades,
  features,
  choices,
  setChoices,
  rate,
  adding = false,
  onAccept,
}: {
  adding?: boolean;
  onAccept?: () => void;
  floors: Floor[];
  grades: GradeOption[];
  features: FeatureOption[];
  choices: LayoutChoices;
  setChoices: (next: LayoutChoices) => void;
  rate: number;
}) {
  const [tab, setTab] = useState('common');
  const [page, setPage] = useState(0);
  const [selected, select] = useState<number[]>([]);
  const [grade, setGrade] = useState(0);
  const [extras, setExtras] = useState<number[]>([]);
  const floor = floors.find((f) => String(f.floor) === tab);
  const scope = floor ? tab : 'common';
  const length = floor?.numbers.length ?? Math.max(0, ...floors.map((f) => f.numbers.length));
  const positions = Array.from({ length }, (_, i) => i + 1);
  const picked = selected.filter((n) => n <= length);
  const offset = Math.min(page, Math.max(0, Math.ceil(floors.length / 30) - 1)) * 30;
  const setScope = (key: string) => {
    setTab(key);
    select([]);
    setExtras([]);
    setGrade(0);
  };
  const valueAt = (f: Floor, pos: number) => roomChoice(choices, String(f.floor), pos) ?? f.preset?.[pos - 1];
  const button = (pos: number) => {
    if (floor) return valueAt(floor, pos);
    const candidates = floors.filter((f) => f.numbers.length >= pos).map((f) => f.preset?.[pos - 1]);
    return choices.common?.[pos] ?? candidates[0];
  };
  const mixed = (pos: number) =>
    !floor &&
    !choices.common?.[pos] &&
    new Set(floors.filter((f) => f.numbers.length >= pos).map((f) => JSON.stringify(f.preset?.[pos - 1])))
      .size > 1;
  function apply(reset = false) {
    const values = { ...choices[scope] };
    for (const pos of picked) {
      if (reset) delete values[pos];
      else values[pos] = { grade_id: grade, feature_ids: extras };
    }
    setChoices({ ...choices, [scope]: values });
    select([]);
    setExtras([]);
    setGrade(0);
  }
  function pick(next: number[]) {
    if (!picked.length && next.length) {
      const entry = mixed(next[0]) ? undefined : button(next[0]);
      setGrade(entry?.grade_id ?? 0);
      setExtras(entry?.feature_ids ?? []);
    }
    select(next);
  }
  const totals = new Map<number, number>();
  for (const f of floors)
    f.numbers.forEach((_, i) => {
      const id = valueAt(f, i + 1)?.grade_id || 0;
      totals.set(id, (totals.get(id) || 0) + 1);
    });
  return (
    <section className="form-stack">
      <h3>{adding ? 'Tùy chỉnh phòng tầng mới' : 'Loại phòng theo tầng'}</h3>
      <div className="bar">
        <button aria-pressed={!floor} onClick={() => setScope('common')}>
          {adding ? 'Tất cả tầng mới' : 'Mặc định'}
        </button>
        {floors.slice(offset, offset + 30).map((f) => (
          <button
            key={f.floor}
            aria-pressed={floor === f}
            disabled={!f.numbers.length}
            onClick={() => setScope(String(f.floor))}
          >
            {f.label}
            {Object.keys(choices[f.floor] || {}).length ? ' · Riêng' : ''}
          </button>
        ))}
      </div>
      {floors.length > 30 && (
        <div className="bar">
          <button disabled={!offset} onClick={() => setPage(offset / 30 - 1)}>
            Trang trước
          </button>
          {offset / 30 + 1} / {Math.ceil(floors.length / 30)}
          <button disabled={offset + 30 >= floors.length} onClick={() => setPage(offset / 30 + 1)}>
            Trang sau
          </button>
        </div>
      )}
      <p>
        {floor
          ? 'Chỉ thay đổi các phòng được chọn ở ' + floor.label + '.'
          : 'Áp dụng theo vị trí trên các tầng đang tạo, trừ phòng đã chỉnh riêng.'}
      </p>
      <div className="bar spread">
        <b>Đã chọn {picked.length} vị trí</b>
        <button disabled={!length} onClick={() => pick(picked.length === length ? [] : positions)}>
          {picked.length === length ? 'Bỏ chọn' : 'Chọn tất cả vị trí'}
        </button>
      </div>
      <div className="template-grid template-scroll">
        {positions.map((n) => {
          const x = button(n);
          const code = floor?.numbers[n - 1] ?? String(n).padStart(2, '0');
          return (
            <button
              key={n}
              aria-pressed={picked.includes(n)}
              aria-label={(floor ? 'Phòng ' : 'Vị trí ') + code}
              onClick={() => pick(picked.includes(n) ? picked.filter((k) => k !== n) : [...picked, n])}
            >
              <strong>{code}</strong>
              <span>
                {mixed(n) ? 'Nhiều cấu hình' : grades.find((g) => g.id === x?.grade_id)?.name || 'Chưa gán'}
              </span>
              {!mixed(n) && !!x?.feature_ids.length && (
                <span>
                  {features
                    .filter((f) => x.feature_ids.includes(f.id))
                    .map((f) => f.name)
                    .join(', ')}
                </span>
              )}
              {floor && choices[scope]?.[n] && <span>Đã chỉnh riêng</span>}
            </button>
          );
        })}
      </div>
      {!!picked.length && (
        <section className="prop-panel form-stack">
          <label>
            Hạng phòng
            <select aria-label="Hạng phòng" value={grade} onChange={(e) => setGrade(+e.target.value)}>
              <option value={0}>Chọn hạng</option>
              {grades.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} · {cash(Math.round((Number(g.base_price) * (100 + rate)) / 100))}
                </option>
              ))}
            </select>
          </label>
          <b>Đặc điểm riêng</b>
          <div className="bar">
            {features.map((f) => (
              <label key={f.id}>
                <input
                  type="checkbox"
                  checked={extras.includes(f.id)}
                  onChange={(e) =>
                    setExtras(e.target.checked ? [...extras, f.id] : extras.filter((id) => id !== f.id))
                  }
                />{' '}
                {f.name}
              </label>
            ))}
          </div>
          <button onClick={() => setExtras([])}>Bỏ tất cả đặc điểm</button>
          <button className="primary" disabled={!grade} onClick={() => apply()}>
            Gán cho {picked.length} vị trí
          </button>
          <button onClick={() => apply(true)}>
            {floor ? 'Dùng lại quy ước chung' : adding ? 'Bỏ tùy chỉnh chung' : 'Xóa gán tại vị trí đã chọn'}
          </button>
        </section>
      )}
      <div className="rounded-lg bg-stone-50 p-3 text-sm">
        <b>
          {adding ? 'Đang thêm' : 'Toàn chi nhánh'} · {floors.length} tầng ·{' '}
          {floors.reduce((n, f) => n + f.numbers.length, 0)} phòng
        </b>
        <p>
          {[...totals]
            .map(([id, n]) => (grades.find((g) => g.id === id)?.name || 'Chưa gán') + ' × ' + n)
            .join(' · ')}
        </p>
      </div>
      {onAccept &&
        (picked.length ? (
          <p>Gán hạng hoặc bỏ chọn các vị trí trước khi thêm tầng vào sơ đồ.</p>
        ) : (
          <button className="primary" onClick={onAccept}>
            Thêm tầng vào sơ đồ
          </button>
        ))}
    </section>
  );
}

export function PriceZones({
  rates,
  close,
  saved,
}: {
  rates: number[];
  close: () => void;
  saved: (values: number[]) => void;
}) {
  const [draft, setDraft] = useState(rates.map(String));
  const [error, warn] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true);
    try {
      const { data } = await api.put('/admin/price-zones', { previous: rates, rates: draft.map(Number) });
      saved(data);
    } catch (e) {
      warn(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Drawer isOpen title="Tùy chỉnh khu vực" onClose={() => !busy && close()}>
      <div className="property form-stack">
        <p>
          Nhập số dương để tăng giá, số âm để giảm. Thay đổi áp dụng cho tất cả chi nhánh trong khu vực. Giữ
          nguyên giá đơn đã đặt.
        </p>
        {draft.map((v, i) => (
          <div className="prop-panel pair" key={i}>
            <label>
              Khu vực {i + 1} (%)
              <input
                type="number"
                min="-99.99"
                step="0.01"
                value={v}
                onChange={(e) => setDraft(draft.map((n, k) => (k === i ? e.target.value : n)))}
              />
            </label>
            <div>
              <small>Ví dụ giá gốc 1.000.000đ</small>
              <h3>{v ? cash(Math.round(10000 * (100 + Number(v)))) : '—'}</h3>
            </div>
          </div>
        ))}
        {error && <p role="alert">{error}</p>}
        <button type="button" disabled={busy||draft.length>=255} onClick={()=>setDraft([...draft,'0'])}>+ Thêm khu vực mới</button>
        {draft.length>rates.length&&<button type="button" disabled={busy} onClick={()=>setDraft(draft.slice(0,-1))}>Bỏ khu vực vừa thêm</button>}
        <button
          className="primary"
          disabled={busy || draft.some((v) => !v || Number(v) <= -100)}
          onClick={submit}
        >
          Lưu tỷ lệ khu vực
        </button>
      </div>
    </Drawer>
  );
}
