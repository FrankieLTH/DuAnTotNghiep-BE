export type NightlyRate = { date: string; price: number; label: string };
export type Rate = { mode: 'percent' | 'fixed'; value: number };
export type Campaign = Rate & {
  id: string;
  name: string;
  from: string;
  until: string;
  branch: number;
  state: 'active' | 'paused' | 'draft';
  prices: Record<number, number>;
};
export type Policy = {
  revision: number;
  campaigns: Campaign[];
  weekend: Rate & { days: number[] };
  round: number;
};
export const todayVN = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
export const plus = (date: string, n: number) =>
  new Date(Date.parse(date) + 86400000 * n).toISOString().slice(0, 10);
export const applies = (c: Campaign, d: string, b: number) =>
  c.state === 'active' && c.from <= d && d <= c.until && (!c.branch || c.branch === b);
export function night(policy: Policy, d: string, branch: number, type: number, base: number) {
  const c = policy.campaigns.find((x) => applies(x, d, branch));
  const rate =
    c ??
    (policy.weekend.days.includes(new Date(d).getUTCDay()) && policy.weekend.value ? policy.weekend : null);
  const own = c?.prices[type];
  const raw =
    own ?? (rate ? base + (rate.mode === 'percent' ? (base * rate.value) / 100 : rate.value) : base);
  return {
    date: d,
    price: rate ? Math.round(raw / policy.round) * policy.round : base,
    kind: own != null ? 'override' : c ? 'campaign' : rate ? 'weekend' : 'base',
    label: c?.name ?? (rate ? 'Cuối tuần' : 'Ngày thường'),
    campaignId: c?.id,
  };
}
export function validate(p: Policy) {
  const valid = (r: Rate) =>
    r &&
    ['percent', 'fixed'].includes(r.mode) &&
    Number.isFinite(r.value) &&
    r.value >= 0 &&
    r.value <= (r.mode === 'percent' ? 1000 : 1e9);
  const date = (d: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && plus(d, 0) === d;
  if (
    !p ||
    ![1, 1000, 5000, 10000].includes(p.round) ||
    !valid(p.weekend) ||
    !Array.isArray(p.weekend.days) ||
    p.weekend.days.some((x) => !Number.isInteger(x) || x < 0 || x > 6) ||
    !Array.isArray(p.campaigns)
  )
    return 'Cấu hình giá không hợp lệ.';
  const ids = new Set<string>();
  for (const c of p.campaigns) {
    if (
      !valid(c) ||
      !c.value ||
      typeof c.id !== 'string' ||
      !c.id ||
      ids.has(c.id) ||
      typeof c.name !== 'string' ||
      !c.name.trim() ||
      c.name.length > 100 ||
      !Number.isInteger(c.branch) ||
      c.branch < 0 ||
      !['active', 'draft', 'paused'].includes(c.state)
    )
      return 'Kiểm tra tên, chi nhánh và mức tăng dương.';
    ids.add(c.id);
    if (!date(c.from) || !date(c.until) || c.from > c.until) return 'Khoảng ngày không hợp lệ.';
    if (
      !c.prices ||
      typeof c.prices !== 'object' ||
      Array.isArray(c.prices) ||
      Object.entries(c.prices).some(
        ([id, v]) => !/^\d+$/.test(id) || !Number.isInteger(v) || v < p.round || v > 1e9,
      )
    )
      return 'Kiểm tra giá riêng và đơn vị làm tròn.';
    const match =
      c.state === 'active' &&
      p.campaigns.find(
        (x) =>
          x &&
          x !== c &&
          x.state === 'active' &&
          (!x.branch || !c.branch || x.branch === c.branch) &&
          x.until >= c.from &&
          x.from <= c.until,
      );
    if (match) return 'Trùng lịch với ' + match.name + '. Hãy đổi ngày hoặc lưu nháp.';
  }
  return '';
}

type QuotedRoom = {
  count: number;
  nightly_prices?: NightlyRate[];
  feature_price_per_night?: number;
};

// Use the captured quote, never today's policy, when displaying an existing stay.
export function stayBreakdown(rooms: QuotedRoom[], start: string, nights: number, subtotal: number) {
  if (!rooms.length || rooms.some(r => r.nightly_prices?.length !== nights)) return [];
  const totals: NightlyRate[] = [];
  for (let i = 0; i < nights; i++) {
    const date = plus(start, i);
    const labels = new Set<string>();
    let price = 0;
    for (const room of rooms) {
      const row = room.nightly_prices?.[i];
      if (row?.date !== date) return [];
      labels.add(row.label);
      price += (Number(row.price) + Number(room.feature_price_per_night ?? 0)) * room.count;
    }
    totals.push({ date, price, label: [...labels].join(' · ') });
  }
  // Older drafts may have only an average or a stale quote. Show only the known total.
  return totals.reduce((sum, row) => sum + row.price, 0) === subtotal ? totals : [];
}
