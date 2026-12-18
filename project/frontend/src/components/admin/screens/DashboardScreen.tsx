import React, { useEffect, useState } from 'react';
import api, { adminAuthHeaders } from '../../../services/api';
import {
  StatRow,
  Badge,
  Button,
  TableContainer,
  TableHeader,
  TableRow,
  formatMoney,
  ConfirmDialog,
} from '../AdminUI';
import { IconCompare } from '../AdminIcons';
import { RevenueChart, REVENUE_BRANCH_COLORS } from './RevenueChart';
import { AdminUser } from '../AdminLayout';

interface DashboardScreenProps {
  currentUser: AdminUser;
  selectedBranchId: number; // 0 = all branches
  onNavigateToBooking: (bookingId?: string) => void;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

type DashboardPeriod = 'week' | 'month' | 'quarter' | 'year' | 'all';

type DashboardStats = {
  report: {
    operations: { occupied:number; dirty:number; maintenance:number };
    overdue:number; arrivals:number; departures:number; nights:number; available:number;
    lodging:number; hours:number; shortStay:number; advances:number; debt:number; booked:number;
    extras:number; cancellations:number; orders:number; stays:number; grades:[string,number][];
    received:number; returned:number; external:number;
  };
  period: DashboardPeriod;
  apartment_id: number | null;
  revenue: number;
  booking_count: number;
  vacant_rooms_count: number;
  total_rooms_count: number;
  occupancy_rate: number;
  pending_refunds_count: number;
  upcoming_checkouts_count: number;
  revenue_series: Array<{
    key: string;
    label: string;
    total: number;
    by_branch: Record<string, number>;
  }>;
  branches: Array<{ id: number; name: string }>;
  branch_comparison: Array<{
    apartment_id: number;
    name: string;
    revenue: number;
    booking_count: number;
    total_rooms: number;
    vacant_rooms: number;
    occupancy_rate: number;
  }>;
  checkouts_today: Array<{
    booking_id: number;
    bookingCode: string;
    roomNumber: string;
    branchName: string;
    guestName: string;
    checkoutTime: string;
    bookingStatus: string;
  }>;
  generated_at: string;
};

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  currentUser,
  selectedBranchId,
  onNavigateToBooking,
  onShowToast,
}) => {
  const [business, setBusiness] = useState(false);
  const [period, setPeriod] = useState<DashboardPeriod>('week');
  const [dashboardStats, setDashboardStats] = useState<DashboardStats | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [showComparisonModal, setShowComparisonModal] = useState<boolean>(false);
  const [selectedRefundItem, setSelectedRefundItem] = useState<any | null>(null);
  const [showApproveRefundConfirm, setShowApproveRefundConfirm] = useState<boolean>(false);
  const [showRejectRefundConfirm, setShowRejectRefundConfirm] = useState<boolean>(false);
  const [refundReason, setRefundReason] = useState<string>('');
  const [pendingRefunds, setPendingRefunds] = useState<any[]>([]);
  const requestHeaders = adminAuthHeaders();

  useEffect(() => {
    let active = true;
    setDashboardLoading(true);
    setDashboardError(null);
    api.get('/admin/dashboard-stats', {
      headers: requestHeaders,
      params: { period, apartment_id: selectedBranchId || 0 },
    }).then((response) => {
      if (active) setDashboardStats(response.data as DashboardStats);
    }).catch((error) => {
      if (!active) return;
      setDashboardError(error?.response?.data?.message || 'Không tải được số liệu thống kê.');
    }).finally(() => {
      if (active) setDashboardLoading(false);
    });
    return () => { active = false; };
  }, [period, selectedBranchId, currentUser.id, currentUser.role, currentUser.email, currentUser.branchId]);
  useEffect(() => {
    let active = true;
    api.get('/admin/customer-requests', { params:{apartment_id:selectedBranchId}, headers: requestHeaders }).then(response => {
      if (active) setPendingRefunds(response.data.filter((row: any) => row.type === 'refund' && ['pending', 'reviewing'].includes(row.status)).map((row: any) => ({ id: row.id, bookingCode: row.booking_code, guestName: row.customer_name, amount: row.refund_amount, reason: row.reason })));
    }).catch(() => { if (active) setPendingRefunds([]); });
    return () => { active = false; };
  }, [currentUser.id, currentUser.role, currentUser.email, currentUser.branchId, selectedBranchId]);

  const scopedBranchId = currentUser.role === 'manager' ? (currentUser.branchId ?? 0) : selectedBranchId;
  const stats = dashboardStats?.period === period && (dashboardStats.apartment_id ?? 0) === scopedBranchId
    ? dashboardStats
    : null;
  const revenueValue = Number(stats?.revenue || 0);
  const bookingCount = Number(stats?.booking_count || 0);
  const vacantRooms = `${Number(stats?.vacant_rooms_count || 0)} / ${Number(stats?.total_rooms_count || 0)}`;
  const pendingRefundCount = pendingRefunds.length;
  const r=stats?.report;
  const ratio=(n:number,d:number)=>d?(100*n/d).toLocaleString('vi-VN',{maximumFractionDigits:1})+'%':'—';
  const measures = !r ? [] : business ? [
    ['Giá trị đơn tạo trong kỳ',formatMoney(r.booked)],['Tiền thu gồm ví',formatMoney(r.received)],
    ['Hoàn trả gồm ví',formatMoney(r.returned)],['Thu ròng ngoài ví',formatMoney(r.external)],
    ['Khách trả trước hiện tại',formatMoney(r.advances)],['Còn thiếu khi trả phòng trong kỳ',formatMoney(r.debt)],
    ['Tiền lưu trú qua đêm',formatMoney(r.lodging)],['Phát sinh khi trả phòng',formatMoney(r.extras)],
    ['Công suất đêm phòng',ratio(r.nights,r.available)],['Đêm đã ở / có thể bán',r.nights+' / '+r.available],
    ['ADR · Giá trung bình mỗi đêm',r.nights?formatMoney(Math.round(r.lodging/r.nights)):'—'],
    ['RevPAR · Thu mỗi đêm có thể bán',r.available?formatMoney(Math.round(r.lodging/r.available)):'—'],
    ['Tỷ lệ hủy theo ngày tạo',ratio(r.cancellations,r.orders)],
    ['Đêm phòng trung bình mỗi đơn',r.stays?(r.nights/r.stays).toFixed(1):'—'],
    ['Giờ phòng thuê ngắn đã kết thúc',r.hours],['Giá trị thuê ngắn',formatMoney(r.shortStay)]
  ] : [
    ['Phòng đang có khách',Number(r.operations.occupied)],['Cần dọn',Number(r.operations.dirty)],
    ['Đang bảo trì',Number(r.operations.maintenance)],['Đơn đến hôm nay chưa nhận',r.arrivals],
    ['Đơn trả hôm nay còn ở',r.departures],['Đơn quá giờ chưa trả',r.overdue]
  ];
  const branchComparison = stats?.branch_comparison || [];

  const statItems = [
    {
      label: 'Thu trừ hoàn gồm ví',
      value: formatMoney(revenueValue),
      subValue: 'Tiền thu trừ hoàn tiền trong kỳ',
      highlight: true,
    },
    {
      label: 'Số Booking',
      value: `${bookingCount} đơn`,
      subValue: 'Tổng đơn được tạo trong kỳ',
    },
    {
      label: 'Phòng Trống Hôm Nay',
      value: vacantRooms,
      subValue: `Tỷ lệ phòng không sẵn sàng ${Number(stats?.occupancy_rate || 0)}%`,
    },
    {
      label: 'Yêu Cầu Hoàn Tiền Chờ Xử Lý',
      value: `${pendingRefundCount} đơn`,
      subValue: 'Chờ Admin chi nhánh xử lý',
      highlight: pendingRefundCount > 0,
    },
  ];

  const checkoutsToday = (stats?.checkouts_today || []).map((row) => ({
    roomNumber: row.roomNumber,
    branchName: row.branchName,
    bookingCode: row.bookingCode,
    guestName: row.guestName,
    checkoutTime: `${row.checkoutTime} hôm nay`,
    pinStatus: row.bookingStatus === 'checked_in' ? 'Đang lưu trú' : 'Đã xác nhận',
  }));
  const handleApproveRefund = async () => {
    if (!selectedRefundItem) return;
    try {
      await api.put(`/admin/customer-requests/${selectedRefundItem.id}`, { status: 'approved', staff_reply: refundReason.trim() }, { headers: requestHeaders });
      setPendingRefunds(rows => rows.filter(row => row.id !== selectedRefundItem.id));
      onShowToast(`Đã cộng ${formatMoney(selectedRefundItem.amount)} vào số dư khách của đơn ${selectedRefundItem.bookingCode}`, 'success');
      setSelectedRefundItem(null); setShowApproveRefundConfirm(false); setRefundReason('');
    } catch { onShowToast('Không thể duyệt hoàn tiền. Vui lòng kiểm tra yêu cầu trong Quản lý booking.', 'error'); }
  };

  const handleRejectRefund = async () => {
    if (!selectedRefundItem) return;
    try {
      await api.put(`/admin/customer-requests/${selectedRefundItem.id}`, { status: 'rejected', staff_reply: refundReason.trim() }, { headers: requestHeaders });
      setPendingRefunds(rows => rows.filter(row => row.id !== selectedRefundItem.id));
      onShowToast(`Đã từ chối yêu cầu hoàn tiền đơn ${selectedRefundItem.bookingCode}.`, 'warning');
      setSelectedRefundItem(null); setShowRejectRefundConfirm(false); setRefundReason('');
    } catch { onShowToast('Không thể từ chối yêu cầu. Vui lòng kiểm tra trong Quản lý booking.', 'error'); }
  };

  return (
    <div className="space-y-6">
      <div className="inline-flex gap-1 rounded-lg bg-stone-100 p-1">
        {['Vận hành hôm nay','Kinh doanh'].map((label,i)=><button key={label} aria-pressed={business===!!i}
          onClick={()=>setBusiness(!!i)} className={'rounded-md px-4 py-2 text-sm font-medium '+(business===!!i?'bg-white shadow-sm text-stone-900':'text-stone-600')}>{label}</button>)}
      </div>
      {business && (
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 border border-[#E5E0D8] rounded-[6px]">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="font-medium text-[#78716C] mr-1">Xem theo kỳ:</span>
          {(['week', 'month', 'quarter', 'year', 'all'] as const).map((pKey) => {
            const labels = {
              week: '7 ngày',
              month: 'Tháng này',
              quarter: 'Quý này',
              year: 'Năm nay',
              all: 'Toàn thời gian',
            };
            return (
              <button
                key={pKey}
                type="button"
                aria-pressed={period === pKey}
                onClick={() => setPeriod(pKey)}
                className={`px-3 py-1.5 rounded-[4px] font-medium transition-colors cursor-pointer ${
                  period === pKey
                    ? 'bg-[#B4532A] text-white'
                    : 'bg-[#F4F2EE] text-[#44403C] hover:bg-[#EBE7E0]'
                }`}
              >
                {labels[pKey]}
              </button>
            );
          })}
        </div>

        {currentUser.role === 'admin' && (
          <Button
            variant="outline"
            size="sm"
            icon={<IconCompare className="w-4 h-4 text-[#B4532A]" />}
            onClick={() => setShowComparisonModal(true)}
          >
            So sánh chi nhánh
          </Button>
        )}
      </div>

      )}
      {(dashboardLoading || dashboardError) && (
        <p className={`text-xs ${dashboardError ? 'text-red-600' : 'text-[#78716C]'}`} role="status">
          {dashboardError || 'Đang tải số liệu thống kê…'}
        </p>
      )}

      {/* KPI Stat Row */}
      <StatRow items={business?statItems.slice(0,2):statItems.slice(2)} />
      {r && <section className="rounded-lg border border-stone-200 bg-white p-4">
        <h2 className="font-semibold">{business?'Kết quả theo kỳ':'Tình hình hiện tại'}</h2>
        <dl className="mt-4 grid grid-cols-2 gap-5 lg:grid-cols-4">
          {measures.map(([label,value])=><div key={label}><dt className="text-xs text-stone-600">{label}</dt>
            <dd className={'mt-1 font-semibold tabular-nums '+(label==='Đơn quá giờ chưa trả' && value?'text-red-700':'')}>{value}</dd></div>)}
        </dl>
        {business && <div className="mt-5 space-y-2 border-t pt-3 text-xs text-stone-600">
          <h3 className="font-semibold">Tiền phòng theo hạng · Đơn đã trả trong kỳ, trước điều chỉnh</h3>
          {r.grades.length?r.grades.map(([name,v])=><p key={name}>{name} · {formatMoney(v)}</p>):'Chưa có đơn đã trả.'}
          <p>Công suất, ADR và RevPAR ước tính theo các đêm đã qua. Phân bổ tiền lưu trú đều theo đêm, tách thuê ngắn và khoản phát sinh khi trả. Số đêm có thể bán dựa trên phòng đang hiển thị và lịch ngừng bán đã lưu.</p>
          <p>Giá trị đơn theo ngày tạo gồm cả đơn đã hủy. Thu và hoàn theo ngày giao dịch. Khoản trả trước là số dư đơn chưa nhận tại thời điểm xem.</p>
          {period==='all' && <p>Biểu đồ hiển thị tối đa 12 tháng gần nhất.</p>}
        </div>}
      </section>}
      {business ? (

      <RevenueChart
        key={scopedBranchId}
        points={stats?.revenue_series ?? []}
        branches={dashboardStats?.branches ?? []}
        selectedBranchId={scopedBranchId}
        loading={dashboardLoading || (!stats && !dashboardError)}
        error={Boolean(dashboardError)}
      />
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Short List 1: Sắp trả phòng hôm nay */}
        <div className="bg-white border border-[#E5E0D8] rounded-[6px] overflow-hidden">
          <div className="p-4 border-b border-[#E5E0D8] bg-[#FAF9F7] flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-[#1C1917]">Sắp trả phòng hôm nay</h3>
              <p className="text-xs text-[#78716C] mt-0.5">
                Xác minh khách đã rời phòng trước khi xác nhận trả.
              </p>
            </div>
            <Badge variant="neutral" size="sm">
              {checkoutsToday.length} đơn
            </Badge>
          </div>

          <TableContainer className="border-0 rounded-none">
            <TableHeader>
              <tr>
                <th className="py-2.5 px-3">Phòng</th>
                <th className="py-2.5 px-3">Mã đơn / Khách</th>
                <th className="py-2.5 px-3">Giờ trả</th>
                <th className="py-2.5 px-3 text-right">Trạng thái mã</th>
              </tr>
            </TableHeader>
            <tbody>
              {checkoutsToday.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-xs text-[#78716C]">
                    Không có phòng nào sắp trả hôm nay
                  </td>
                </tr>
              ) : (
                checkoutsToday.map((row, idx) => (
                  <TableRow key={idx}>
                    <td className="py-2 px-3 font-mono font-bold text-[#1C1917]">
                      {row.roomNumber}
                      <span className="block text-[11px] font-normal text-[#78716C]">
                        {row.branchName}
                      </span>
                    </td>
                    <td className="py-2 px-3">
                      <button
                        onClick={() => onNavigateToBooking(row.bookingCode)}
                        className="font-mono text-xs text-[#B4532A] hover:underline cursor-pointer font-medium"
                      >
                        {row.bookingCode}
                      </button>
                      <div className="text-xs text-[#44403C]">{row.guestName}</div>
                    </td>
                    <td className="py-2 px-3 text-xs text-[#78716C]">{row.checkoutTime}</td>
                    <td className="py-2 px-3 text-right">
                      <Badge variant="warning" size="sm">
                        {row.pinStatus}
                      </Badge>
                    </td>
                  </TableRow>
                ))
              )}
            </tbody>
          </TableContainer>
        </div>

        {/* Short List 2: Yêu cầu hoàn tiền chờ xử lý */}
        <div className="bg-white border border-[#E5E0D8] rounded-[6px] overflow-hidden">
          <div className="p-4 border-b border-[#E5E0D8] bg-[#FAF9F7] flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-[#1C1917]">
                Yêu cầu hoàn tiền chờ xử lý
              </h3>
              <p className="text-xs text-[#78716C] mt-0.5">
                {currentUser.role === 'admin'
                  ? 'Admin duyệt hoàn 50% vào số dư khách hàng'
                  : 'Quản lý chỉ theo dõi tiến độ duyệt'}
              </p>
            </div>
            <Badge variant={pendingRefunds.length > 0 ? 'danger' : 'neutral'} size="sm">
              {pendingRefunds.length} yêu cầu
            </Badge>
          </div>

          <TableContainer className="border-0 rounded-none">
            <TableHeader>
              <tr>
                <th className="py-2.5 px-3">Mã đơn / Khách</th>
                <th className="py-2.5 px-3">Số tiền / Lý do</th>
                <th className="py-2.5 px-3 text-right">Thao tác</th>
              </tr>
            </TableHeader>
            <tbody>
              {pendingRefunds.length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-8 text-center text-xs text-[#78716C]">
                    Không có yêu cầu hoàn tiền nào chờ xử lý
                  </td>
                </tr>
              ) : (
                pendingRefunds.map((row) => (
                  <TableRow key={row.id}>
                    <td className="py-2 px-3">
                      <span className="font-mono text-xs font-semibold text-[#1C1917]">
                        {row.bookingCode}
                      </span>
                      <div className="text-xs text-[#44403C]">{row.guestName}</div>
                    </td>
                    <td className="py-2 px-3">
                      <div className="font-mono text-sm font-bold text-[#DC2626] tabular-nums">
                        {formatMoney(row.amount)}
                      </div>
                      <div className="text-xs text-[#78716C] line-clamp-1" title={row.reason}>
                        {row.reason}
                      </div>
                    </td>
                    <td className="py-2 px-3 text-right">
                      {currentUser.role === 'manager' ? (
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => {
                              setSelectedRefundItem(row);
                              setShowApproveRefundConfirm(true);
                            }}
                          >
                            Duyệt
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setSelectedRefundItem(row);
                              setShowRejectRefundConfirm(true);
                            }}
                          >
                            Từ chối
                          </Button>
                        </div>
                      ) : (
                        <Badge variant="warning" size="sm">
                          Chi nhánh xử lý
                        </Badge>
                      )}
                    </td>
                  </TableRow>
                ))
              )}
            </tbody>
          </TableContainer>
        </div>
      </div>

      )}
      {/* Comparison Modal for Admin */}
      <ConfirmDialog
        isOpen={showComparisonModal}
        onClose={() => setShowComparisonModal(false)}
        onConfirm={() => setShowComparisonModal(false)}
        title="So sánh hiệu quả chi nhánh"
        variant="primary"
        confirmLabel="Đóng so sánh"
        cancelLabel="Trở về"
        message="Số liệu được tổng hợp từ booking, giao dịch và tồn phòng thực tế trong kỳ đã chọn."
      >
        <div className="mt-4 border border-[#E5E0D8] rounded-[6px] overflow-x-auto text-xs">
          <table className="w-full text-left min-w-[520px]">
            <thead className="bg-[#FAF9F7] border-b border-[#E5E0D8]">
              <tr>
                <th className="p-2.5">Chỉ số vận hành</th>
                {branchComparison.map((branch, index) => (
                  <th key={branch.apartment_id} className="p-2.5 font-semibold" style={{ color: REVENUE_BRANCH_COLORS[index % REVENUE_BRANCH_COLORS.length] }}>
                    {branch.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E0D8]">
              <tr>
                <td className="p-2.5 font-medium">Tổng phòng quản lý</td>
                {branchComparison.map((branch) => <td key={branch.apartment_id} className="p-2.5 font-mono">{branch.total_rooms} phòng</td>)}
              </tr>
              <tr>
                <td className="p-2.5 font-medium">Thu trừ hoàn gồm ví</td>
                {branchComparison.map((branch) => <td key={branch.apartment_id} className="p-2.5 font-mono font-bold text-[#1C1917]">{formatMoney(branch.revenue)}</td>)}
              </tr>
              <tr>
                <td className="p-2.5 font-medium">Số lượt booking</td>
                {branchComparison.map((branch) => <td key={branch.apartment_id} className="p-2.5 font-mono">{branch.booking_count} đơn</td>)}
              </tr>
              <tr>
                <td className="p-2.5 font-medium">Phòng trống hôm nay</td>
                {branchComparison.map((branch) => <td key={branch.apartment_id} className="p-2.5 font-mono">{branch.vacant_rooms} / {branch.total_rooms}</td>)}
              </tr>
              <tr>
                <td className="p-2.5 font-medium">Tỷ lệ phòng không sẵn sàng</td>
                {branchComparison.map((branch) => <td key={branch.apartment_id} className="p-2.5 font-mono">{branch.occupancy_rate}%</td>)}
              </tr>
            </tbody>
          </table>
        </div>
      </ConfirmDialog>
      {/* Approve Refund Modal */}
      <ConfirmDialog
        isOpen={showApproveRefundConfirm}
        onClose={() => setShowApproveRefundConfirm(false)}
        onConfirm={handleApproveRefund}
        title="Duyệt hoàn 50% vào số dư"
        message={`Bạn có chắc chắn muốn duyệt hoàn tiền ${formatMoney(
          selectedRefundItem?.amount
        )} cho đơn ${selectedRefundItem?.bookingCode}? Đơn sẽ được hủy và số tiền này được cộng vào số dư khách hàng.`}
        confirmLabel="Duyệt và cộng số dư"
        variant="primary"
        reasonRequired={true}
        reasonValue={refundReason}
        onReasonChange={setRefundReason}
      />

      {/* Reject Refund Modal */}
      <ConfirmDialog
        isOpen={showRejectRefundConfirm}
        onClose={() => setShowRejectRefundConfirm(false)}
        onConfirm={handleRejectRefund}
        title="Từ chối yêu cầu hoàn tiền"
        message={`Từ chối yêu cầu hoàn tiền đơn ${selectedRefundItem?.bookingCode}. Vui lòng nhập lý do để thông báo cho khách.`}
        confirmLabel="Xác nhận từ chối"
        variant="danger"
        reasonRequired={true}
        reasonValue={refundReason}
        onReasonChange={setRefundReason}
      />
    </div>
  );
};
