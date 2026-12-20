import { useEffect, useState } from 'react';
import { Policy, plus, todayVN, night } from '@shared/night-pricing';
import api from '../services/api';
import './pricing.css';

export function PriceNotice({
  start,
  end,
  branch,
  type,
  showToday = false,
}: {
  start: string;
  end: string;
  branch: number;
  type?: number;
  showToday?: boolean;
}) {
  const [p, set] = useState<Policy & { branches?: Record<number, string> }>();
  useEffect(() => {
    let active = true;
    const refresh = () =>
      api
        .get('/nightly-policy')
        .then((r) => {
          if (active) set(r.data);
        })
        .catch(() => {
          if (active) set(undefined);
        });
    refresh();
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      window.removeEventListener('focus', refresh);
    };
  }, [branch, start, end]);
  if (!p) return null;
  const today = todayVN();
  const rows = p.campaigns
    .map((c) => {
      if (c.state !== 'active' || (branch && c.branch && branch !== c.branch)) return null;
      const now = showToday && today >= c.from && today <= c.until;
      const hit = start && end && start < end && start <= c.until && end > c.from;
      if (!hit && !now) return null;
      const from = hit && start > c.from ? start : c.from;
      const last = hit && end <= c.until ? plus(end, -1) : c.until;
      const fmt = (d: string) => d.split('-').reverse().join('/');
      const price =
        type && c.prices[type]
          ? 'Giá riêng ' + (Math.round(c.prices[type] / p.round) * p.round).toLocaleString('vi-VN') + 'đ'
          : 'Tăng ' +
            c.value.toLocaleString('vi-VN') +
            (c.mode === 'percent' ? '%' : 'đ') +
            (Object.keys(c.prices).length ? ' · Một số hạng có giá riêng' : '');
      return (
        <div key={c.id}>
          <b>
            {now ? 'Hôm nay · ' : ''}
            {c.name}
            {!branch && c.branch ? ' · ' + (p.branches?.[c.branch] || 'Một số chi nhánh') : ''}
          </b>
          <div>
            {hit ? 'Kỳ nghỉ đã chọn' : 'Thời gian áp dụng'} · Đêm {fmt(from)}
            {last !== from ? ' – ' + fmt(last) : ''} · {price}
          </div>
        </div>
      );
    })
    .filter(Boolean);
  const weekendDates: string[] = [];
  // Follow exactly the same priority and checkout boundary as the server.
  if (p.weekend.value && start && end && start < end) {
    for (let i = 0; i < 90; i++) {
      const date = plus(start, i);
      if (date >= end) break;
      if (night(p, date, branch, type ?? 0, 0).kind === 'weekend') {
        weekendDates.push(date.split('-').reverse().join('/'));
      }
    }
  }
  const rate = p.weekend.value.toLocaleString('vi-VN') + (p.weekend.mode === 'percent' ? '%' : 'đ');
  return rows.length || weekendDates.length ? (
    <aside className="dbg-notice" role="status">
      <span aria-hidden="true">i</span>
      <div>
        {rows}
        {weekendDates.length > 0 && <div>
          <b>Giá cuối tuần · Tăng {rate}</b>
          <div>Đêm {weekendDates.join(', ')}</div>
        </div>}
        <small>{rows.length > 0 && 'Giá chiến dịch thay cho giá cuối tuần tại cơ sở áp dụng. '}Ngày trả phòng không tính phí lưu trú.</small>
      </div>
    </aside>
  ) : null;
}
