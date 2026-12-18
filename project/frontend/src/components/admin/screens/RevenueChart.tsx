import { useId, useState } from 'react';
import { IconCheck } from '../AdminIcons';
import { formatMoney } from '../AdminUI';
import { formatDateValue } from '../../../utils/dateDisplay';

export const REVENUE_BRANCH_COLORS = ['#B4532A', '#BD770A', '#0F766E', '#2563EB'];
const axisMoney = new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 2 });

type RevenuePoint = {
  key: string;
  label: string;
  total: number;
  by_branch: Record<string, number>;
};

interface RevenueChartProps {
  points: RevenuePoint[];
  branches: Array<{ id: number; name: string }>;
  selectedBranchId: number;
  loading: boolean;
  error: boolean;
}

function getRevenueScale(values: number[]) {
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const interval = (max - min || 1) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(interval));
  const step = Math.max(0.01, ([1, 2, 2.5, 5].find((value) => value * magnitude >= interval) ?? 10) * magnitude);
  const first = Math.floor(min / step);
  const last = Math.ceil(max / step);
  const position = (value: number) => ((last - value / step) / Math.max(last - first, 1)) * 100;
  const ticks = Array.from({ length: last - first + 1 }, (_, index) => (last - index) * step);
  return { position, ticks };
}

export function RevenueChart({ points, branches, selectedBranchId, loading, error }: RevenueChartProps) {
  const [hiddenBranches, setHiddenBranches] = useState<number[]>([]);
  const headingId = useId();
  const plotId = useId();
  const scopedBranches = branches
    .map((branch, index) => ({ ...branch, color: REVENUE_BRANCH_COLORS[index % REVENUE_BRANCH_COLORS.length] }))
    .filter((branch) => !selectedBranchId || branch.id === selectedBranchId);
  const visibleBranches = scopedBranches.filter((branch) => !hiddenBranches.includes(branch.id));
  const { position, ticks } = getRevenueScale(
    points.flatMap((point) => scopedBranches.map((branch) => Number(point.by_branch[branch.id] || 0))),
  );
  const hasData = points.some((point) => visibleBranches.some((branch) => Number(point.by_branch[branch.id] || 0) !== 0));
  const emptyMessage = loading ? 'Đang tải dữ liệu biểu đồ…'
    : error ? 'Không tải được dữ liệu biểu đồ.'
      : scopedBranches.length > 0 && visibleBranches.length === 0 ? 'Chọn ít nhất một chi nhánh để xem biểu đồ.'
        : 'Không có thu ròng trong kỳ và chi nhánh đang xem.';

  return (
    <section aria-labelledby={headingId} className="min-w-0 rounded-[6px] border border-[#E5E0D8] bg-white p-4 sm:p-5">
      <div className="border-b border-[#E5E0D8] pb-3">
        <h2 id={headingId} className="text-base font-semibold text-[#1C1917]">Biểu đồ thu trừ hoàn gồm ví</h2>
        {scopedBranches.length > 0 && (
          <div role="group" aria-label="Chi nhánh hiển thị trên biểu đồ" className="mt-3 flex flex-wrap gap-2">
            {scopedBranches.map((branch) => {
              const visible = !hiddenBranches.includes(branch.id);
              return (
                <button
                  key={branch.id}
                  type="button"
                  aria-controls={plotId}
                  aria-pressed={visible}
                  onClick={() => setHiddenBranches((previous) => previous.includes(branch.id)
                    ? previous.filter((id) => id !== branch.id)
                    : previous.concat(branch.id))}
                  className={`inline-flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B4532A] ${
                    visible
                      ? 'border-[#DDD7CE] bg-[#FAF9F7] text-[#292524] hover:bg-[#F2EFE9]'
                      : 'border-[#E5E0D8] bg-white text-[#78716C] hover:bg-[#FAF9F7]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="grid h-4 w-4 shrink-0 place-items-center rounded-[3px] border text-white"
                    style={{ borderColor: visible ? branch.color : '#A8A29E', backgroundColor: visible ? branch.color : undefined }}
                  >
                    {visible && <IconCheck className="h-3 w-3" />}
                  </span>
                  {branch.name}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div id={plotId} aria-busy={loading} className="mt-4">
        {!hasData || loading || error ? (
          <p role="status" className="py-14 text-center text-sm text-[#78716C]">{emptyMessage}</p>
        ) : (
          <>
            <p className="mb-3 text-xs font-semibold text-[#57534E]">VNĐ</p>
            <div className="grid grid-cols-[max-content_minmax(0,1fr)]">
              <div role="group" aria-label="Trục thu trừ hoàn gồm ví (VNĐ)" className="relative h-60 min-w-[3.75rem] pr-3 text-right text-xs tabular-nums text-[#57534E]">
                {ticks.map((tick) => (
                  <span key={tick} className="invisible block whitespace-nowrap">{axisMoney.format(tick)}</span>
                ))}
                {ticks.map((tick) => (
                  <span key={tick} className="absolute right-3 -translate-y-1/2 whitespace-nowrap" style={{ top: `${position(tick)}%` }}>
                    {axisMoney.format(tick)}
                  </span>
                ))}
              </div>

              <div tabIndex={0} aria-label="Các cột thu trừ hoàn gồm ví theo kỳ" role="region" className="overflow-x-auto border-l border-[#A8A29E] focus-visible:outline focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#B4532A]">
                <div className="relative flex" style={{ minWidth: Math.max(100, points.length * 64) }}>
                  <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-60">
                    {ticks.map((tick) => (
                      <div key={tick} className={`absolute inset-x-0 border-t ${tick === 0 ? 'border-[#A8A29E]' : 'border-[#E7E5E4]'}`}
                        style={{ top: `${position(tick)}%` }} />
                    ))}
                  </div>

                  {points.map((point) => (
                    <div key={point.key} className="relative flex flex-1 flex-col items-center px-2">
                      <div className="flex h-60 w-full justify-center gap-1">
                        {visibleBranches.map((branch) => {
                          const value = Number(point.by_branch[branch.id] || 0);
                          const dateLabel = point.key.length === 10 ? formatDateValue(point.key) : point.label;
                          const label = `${dateLabel} · ${branch.name}: ${formatMoney(value)}`;
                          return (
                            <div key={branch.id} className="relative h-full w-full max-w-7">
                              {value !== 0 && (
                                <div
                                  role="img"
                                  aria-label={label}
                                  title={label}
                                  className="absolute inset-x-0 rounded-sm hover:brightness-110"
                                  style={{
                                    top: `${position(Math.max(0, value))}%`,
                                    bottom: `${100 - position(Math.min(0, value))}%`,
                                    backgroundColor: branch.color,
                                  }}
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                      <span className="py-2 text-center text-xs font-medium tabular-nums text-[#57534E]">
                        {point.key.length === 10 ? formatDateValue(point.key) : point.label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
