import { useState, useEffect } from 'react';
import { Campaign, Policy, Rate, night, validate, plus, todayVN } from '@shared/night-pricing';
import { Drawer } from './admin/AdminUI';
import api from '../services/api';
import './pricing.css';

type Room = { id: number; name: string; location: string; branch: number; base: number };
const cash = (n: number) => Number(n).toLocaleString('vi-VN') + 'đ';
const label = (r: Rate) => '+' + (r.mode === 'percent' ? r.value + '%' : cash(r.value));
const date = (s: string) => s.split('-').reverse().join('/');
const days = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const states = ['Tất cả', 'Đang áp dụng', 'Sắp diễn ra', 'Đã kết thúc', 'Bản nháp', 'Tạm ngưng'];
const state = (c: Campaign) =>
  c.state === 'draft' ? 4 : c.state === 'paused' ? 5 : c.until < todayVN() ? 3 : c.from > todayVN() ? 2 : 1;
const uid = () => crypto.randomUUID();
function RateInputs({ r, change }: { r: Rate; change: (r: Rate) => void }) {
  return (
    <div className="pc-pair">
      <label>
        Hình thức
        <select
          value={r.mode}
          onChange={(e) =>
            change(
              e.target.value === 'percent'
                ? { mode: 'percent', value: 20 }
                : { mode: 'fixed', value: 100000 },
            )
          }
        >
          <option value="percent">Theo phần trăm</option>
          <option value="fixed">Số tiền cố định</option>
        </select>
      </label>
      <label>
        Mức tăng ({r.mode === 'percent' ? '%' : 'đ'})
        <input
          type="number"
          min={0}
          value={r.value || ''}
          placeholder="0"
          onChange={(e) => change({ ...r, value: +e.target.value })}
        />
      </label>
    </div>
  );
}
export function Campaigns({ initial = 0 }: { initial?: number }) {
  const [affected, A] = useState<Record<string, number>>({});
  const [p, set] = useState<Policy>(),
    [rooms, setRooms] = useState<Room[]>([]),
    [tab, T] = useState(initial),
    [q, Q] = useState(''),
    [filter, F] = useState(0),
    [branch, B] = useState(0),
    [draft, D] = useState<Campaign>(),
    [warn, W] = useState(''),
    [busy, S] = useState(false),
    [message, M] = useState(''),
    [month, H] = useState(todayVN().slice(0, 7)),
    [rid, R] = useState(0),
    [settings, U] = useState<Policy>();
  useEffect(() => {
    api
      .get('/admin/nightly-policy')
      .then(({ data }) => {
        A(data.affected || {});
        set(data.policy);
        U(data.policy);
        setRooms(data.rooms);
        R(data.rooms[0]?.id);
      })
      .catch(() => W('Không tải được cấu hình giá. Kiểm tra phiên đăng nhập và API.'));
  }, []);
  if (!p || !settings) return <p>{warn || 'Đang tải bảng giá…'}</p>;
  const list = p.campaigns;
  const branches = new Map(rooms.map((r) => [r.branch, r.location]));
  const match = list.filter(
    (c) =>
      (!filter || filter === state(c)) &&
      (!branch || !c.branch || c.branch === branch) &&
      c.name.toLowerCase().includes(q.trim().toLowerCase()),
  );
  const current = rooms.find((x) => x.id === rid);
  const first = month + '-01',
    offset = (new Date(first).getUTCDay() + 6) % 7;
  const shift = (n: number) => {
    const d = new Date(first);
    d.setUTCMonth(d.getUTCMonth() + n);
    return d.toISOString().slice(0, 7);
  };
  const existing = draft && list.find((x) => x.id === draft.id);
  function open(c?: Campaign, d = todayVN()) {
    W('');
    M('');
    D(
      c ?? {
        id: uid(),
        name: '',
        branch,
        from: d,
        until: d,
        state: 'active',
        mode: 'percent',
        value: 20,
        prices: {},
      },
    );
  }
  async function save(next: Policy) {
    const err = validate(next);
    if (err) {
      W(err);
      return;
    }
    W('');
    S(true);
    try {
      const { data } = await api.put('/admin/nightly-policy', next);
      set(data);
      U(data);
      D(undefined);
      api
        .get('/admin/nightly-policy')
        .then((r) => A(r.data.affected || {}))
        .catch(() => A({}));
      M('Đã lưu thay đổi. Đơn đã chốt giữ nguyên giá.');
      F(0);
      Q('');
      B(0);
    } catch (e: any) {
      W(e.response?.data?.message || 'Không thể lưu, hãy kiểm tra kết nối.');
    } finally {
      S(false);
    }
  }
  const submit = (c: Campaign) =>
    save({ ...p, campaigns: existing ? list.map((x) => (x.id === c.id ? c : x)) : [c, ...list] });
  const scope = (value: number, onChange: (n: number) => void) => (
    <select aria-label="Chi nhánh" value={value} onChange={(e) => onChange(+e.target.value)}>
      <option value={0}>Tất cả chi nhánh</option>
      {[...branches].map(([id, name]) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </select>
  );
  return (
    <div className="pc">
      <div className="pc-head">
        <nav>
          {['Chiến dịch', 'Lịch giá', 'Giá cuối tuần'].map((name, i) => (
            <button
              key={name}
              aria-pressed={tab === i}
              onClick={() => {
                T(i);
                W('');
                M('');
                U(p);
              }}
            >
              {name}
            </button>
          ))}
        </nav>
        <button className="pc-primary" onClick={() => open()}>
          ＋ Tạo chiến dịch
        </button>
      </div>
      {message && <p role="status">{message}</p>}
      {warn && !draft && <p role="alert">{warn}</p>}
      {tab === 0 && (
        <>
          <div className="pc-stats">
            {states.slice(0, 4).map((s, i) => (
              <button
                key={s}
                onClick={() => {
                  F(i);
                  B(0);
                  Q('');
                }}
                aria-pressed={filter === i}
              >
                <span className={'pc-mark s' + i} />
                {i ? s : 'Tổng chiến dịch'}
                <strong>{list.filter((c) => !i || state(c) === i).length}</strong>
              </button>
            ))}
          </div>
          <section>
            <div className="pc-tools">
              <input
                type="search"
                aria-label="Tìm chiến dịch"
                placeholder="Tìm tên chiến dịch…"
                value={q}
                onChange={(e) => Q(e.target.value)}
              />
              {scope(branch, B)}
              <select aria-label="Trạng thái" value={filter} onChange={(e) => F(+e.target.value)}>
                {states.map((s, i) => (
                  <option key={s} value={i}>
                    {i ? s : 'Tất cả trạng thái'}
                  </option>
                ))}
              </select>
            </div>
            <div className="pc-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Chiến dịch</th>
                    <th>Đêm áp dụng</th>
                    <th>Mức tăng</th>
                    <th>Trạng thái</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {match.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <button className="pc-title" onClick={() => open(c)}>
                          {c.name}
                        </button>
                        <small>{c.branch ? branches.get(c.branch) : 'Tất cả chi nhánh'}</small>
                      </td>
                      <td>
                        {date(c.from)} – {date(c.until)}
                        <small>{1 + (Date.parse(c.until) - Date.parse(c.from)) / 86400000} đêm</small>
                      </td>
                      <td>
                        <b>{label(c)}</b>
                        <small>{Object.keys(c.prices).length ? 'Có giá riêng' : 'Mức chung'}</small>
                      </td>
                      <td>
                        <span className={'pc-chip s' + state(c)}>{states[state(c)]}</span>
                      </td>
                      <td>
                        <button onClick={() => open(c)}>Chỉnh sửa</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <footer>
              {match.length
                ? 'Hiển thị ' + match.length + ' / ' + list.length + ' chiến dịch'
                : 'Chưa có chiến dịch phù hợp.'}
            </footer>
          </section>
        </>
      )}
      {tab === 1 && (
        <section>
          <div className="pc-tools">
            <button aria-label="Tháng trước" onClick={() => H(shift(-1))}>
              ‹
            </button>
            <b>Tháng {month.split('-').reverse().join('/')}</b>
            <button aria-label="Tháng sau" onClick={() => H(shift(1))}>
              ›
            </button>
            <button onClick={() => H(todayVN().slice(0, 7))}>Hôm nay</button>
            <select value={rid} aria-label="Chọn phòng" onChange={(e) => R(+e.target.value)}>
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.location} · {r.name}
                </option>
              ))}
            </select>
          </div>
          <div className="pc-calendar">
            {days.map((d) => (
              <b key={d}>{d}</b>
            ))}
            {Array.from({ length: offset }, (_, i) => (
              <div key={i} />
            ))}
            {current &&
              Array.from({ length: 31 }, (_, i) => plus(first, i))
                .filter((d) => d.startsWith(month))
                .map((d) => {
                  const n = night(p, d, current.branch, rid, +current.base);
                  return (
                    <button
                      key={d}
                      className={n.kind}
                      onClick={() =>
                        open(
                          list.find((x) => x.id === n.campaignId),
                          d,
                        )
                      }
                    >
                      <b>{+d.slice(-2)}</b>
                      <span>{cash(n.price)}</span>
                      <small>{n.label}</small>
                    </button>
                  );
                })}
          </div>
          <footer>Chọn một đêm để tạo hoặc chỉnh sửa chiến dịch. Giá hiển thị cho kỳ ở trọn ngày.</footer>
        </section>
      )}
      {tab === 2 && (
        <section className="pc-settings">
          <h3>Ngày tính giá cuối tuần</h3>
          <p>Chọn ngày bắt đầu của đêm lưu trú.</p>
          <div className="pc-head">
            {days.map((d, i) => {
              const k = (i + 1) % 7,
                a = settings.weekend.days,
                on = a.includes(k);
              return (
                <button
                  key={d}
                  aria-pressed={on}
                  onClick={() =>
                    U({
                      ...settings,
                      weekend: { ...settings.weekend, days: on ? a.filter((x) => x !== k) : [...a, k] },
                    })
                  }
                >
                  {d}
                </button>
              );
            })}
          </div>
          <RateInputs
            r={settings.weekend}
            change={(r) => U({ ...settings, weekend: { ...settings.weekend, ...r } })}
          />
          <label>
            Làm tròn giá điều chỉnh
            <select value={settings.round} onChange={(e) => U({ ...settings, round: +e.target.value })}>
              {[1, 1000, 5000, 10000].map((v) => (
                <option key={v} value={v}>
                  {cash(v)}
                </option>
              ))}
            </select>
          </label>
          <p>Giá chiến dịch được ưu tiên. Hai mức tăng không cộng dồn.</p>
          <button disabled={busy} className="pc-primary" onClick={() => save(settings)}>
            Lưu cấu hình
          </button>
        </section>
      )}
      {draft && (
        <Drawer
          isOpen
          width="max-w-3xl"
          title={existing ? 'Chỉnh sửa chiến dịch' : 'Tạo chiến dịch'}
          onClose={() => {
            if (!busy) {
              D(undefined);
              W('');
            }
          }}
          footer={
            <div className="pc">
              <div className="pc-head">
                <button
                  disabled={busy}
                  onClick={() => {
                    D(undefined);
                    W('');
                  }}
                >
                  Hủy
                </button>
                <button disabled={busy} onClick={() => submit({ ...draft, state: 'draft' })}>
                  Lưu nháp
                </button>
                <button
                  className="pc-primary"
                  disabled={busy}
                  onClick={() => submit({ ...draft, state: 'active' })}
                >
                  {draft.state === 'active' && existing ? 'Lưu thay đổi' : 'Lưu và kích hoạt'}
                </button>
              </div>
              {warn && <p role="alert">{warn}</p>}
            </div>
          }
        >
          <div className="pc pc-editor">
            {existing && affected[existing.id] > 0 && (
              <p role="alert">
                {affected[existing.id]} đơn trong khoảng ngày hiện tại. Bạn vẫn có thể sửa hoặc xóa chiến
                dịch. Giá đã chốt được giữ nguyên.
              </p>
            )}
            <label>
              Tên chiến dịch
              <input
                maxLength={100}
                value={draft.name}
                placeholder="Ví dụ: Tết Dương lịch"
                onChange={(e) => D({ ...draft, name: e.target.value })}
              />
            </label>
            <label>Phạm vi{scope(draft.branch, (branch) => D({ ...draft, branch, prices: {} }))}</label>
            <div className="pc-pair">
              <label>
                Đêm bắt đầu
                <input
                  type="date"
                  value={draft.from}
                  onChange={(e) => D({ ...draft, from: e.target.value })}
                />
              </label>
              <label>
                Đêm kết thúc
                <input
                  type="date"
                  min={draft.from}
                  value={draft.until}
                  onChange={(e) => D({ ...draft, until: e.target.value })}
                />
              </label>
            </div>
            <RateInputs r={draft} change={(r) => D({ ...draft, ...r })} />
            <h3>Xem trước giá mỗi đêm</h3>
            <p>Để trống giá riêng để áp dụng mức chung. Đổi phạm vi sẽ đặt lại giá riêng.</p>
            <div className="pc-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Loại phòng</th>
                    <th>Giá gốc</th>
                    <th>Giá riêng (đ)</th>
                    <th>Áp dụng</th>
                  </tr>
                </thead>
                <tbody>
                  {rooms
                    .filter((r) => !draft.branch || r.branch === draft.branch)
                    .map((r) => (
                      <tr key={r.id}>
                        <td>
                          {r.name}
                          <small>{r.location}</small>
                        </td>
                        <td>{cash(r.base)}</td>
                        <td>
                          <input
                            type="number"
                            min="1"
                            aria-label={'Giá riêng ' + r.name}
                            placeholder="Tự động"
                            value={draft.prices[r.id] ?? ''}
                            onChange={(e) => {
                              const prices = { ...draft.prices };
                              if (e.target.value) prices[r.id] = +e.target.value;
                              else delete prices[r.id];
                              D({ ...draft, prices });
                            }}
                          />
                        </td>
                        <td>
                          <b>
                            {cash(
                              night(
                                { ...p, campaigns: [{ ...draft, state: 'active' }] },
                                draft.from,
                                r.branch,
                                r.id,
                                +r.base,
                              ).price,
                            )}
                          </b>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            {existing && (
              <>
                <p>Thay đổi hoặc xóa chiến dịch không điều chỉnh giá các đơn đã chốt.</p>
                <div className="pc-head">
                  <button
                    onClick={() =>
                      open({ ...draft, id: uid(), state: 'draft', name: draft.name + ' (bản sao)' })
                    }
                  >
                    Nhân bản
                  </button>
                  {existing.state === 'active' && (
                    <button disabled={busy} onClick={() => submit({ ...existing, state: 'paused' })}>
                      Tạm ngưng
                    </button>
                  )}
                  <button
                    disabled={busy}
                    style={{ color: '#aa321c' }}
                    onClick={() => {
                      if (confirm('Xóa ' + existing.name + '? Các đơn đã chốt vẫn giữ nguyên giá.'))
                        save({ ...p, campaigns: list.filter((c) => c.id !== existing.id) });
                    }}
                  >
                    Xóa chiến dịch
                  </button>
                </div>
              </>
            )}
          </div>
        </Drawer>
      )}
    </div>
  );
}
