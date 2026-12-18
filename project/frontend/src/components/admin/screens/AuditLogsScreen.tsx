import React, { useEffect, useState } from 'react';
import {
  TableContainer,
  TableHeader,
  TableRow,
  Badge,
  Button,
  Pagination,
  Input,
  Select,
} from '../AdminUI';
import { IconSearch, IconAudit, IconFilter } from '../AdminIcons';
import { AdminUser } from '../AdminLayout';
import { adminBackofficeService } from '../../../services/adminBackofficeService';

export interface AuditLogItem {
  id: number;
  createdAt: string;
  actorName: string;
  actorRole: string;
  action: string;
  actionCode: string;
  entityType: string;
  entityId: string;
  oldValue: string;
  newValue: string;
}

const ACTION_LABELS: Record<string, string> = {
  RUN_PHOTO_CLEANUP_JOB: 'Dọn dẹp ảnh lưu trữ định kỳ',
  TRANSITION_PENDING_PAYMENT_TO_EXPIRED: 'Hết hạn chờ thanh toán',
  TRANSITION_DRAFT_TO_EXPIRED: 'Hết hạn đơn nháp',
  TRANSITION_PENDING_PAYMENT_TO_CANCELLED: 'Hủy đơn chưa thanh toán',
  TRANSITION_CONFIRMED_TO_CANCELLED: 'Hủy đơn đã xác nhận',
  TRANSITION_CONFIRMED_TO_CHECKED_IN: 'Nhận phòng (Check-in)',
  TRANSITION_CHECKED_IN_TO_CHECKED_OUT: 'Trả phòng (Check-out)',
  PAYMENT_CONFIRMED: 'Xác nhận thanh toán',
  CUSTOMER_VIEW_PIN: 'Khách hàng xem mã PIN',
  CREATE_ROOM_BLOCK: 'Tạo lịch bảo trì / khóa phòng',
  END_ROOM_MAINTENANCE: 'Kết thúc bảo trì phòng',
  CREATE_VOUCHER: 'Tạo mã giảm giá',
  UPDATE_VOUCHER: 'Cập nhật mã giảm giá',
  CUSTOMER_BOOKING_REQUEST: 'Khách gửi yêu cầu sửa/hủy đơn',
  REVIEW_CUSTOMER_REQUEST: 'Duyệt yêu cầu của khách',
  CREATE_MANUAL_HOLD_BOOKING: 'Tạo đơn đặt tại quầy',
  AUTO_ASSIGN_ROOMS_SUCCESS: 'Tự động gán phòng thành công',
  UPDATE_BOOKING_GUESTS: 'Cập nhật thông tin khách lưu trú',
  EDIT_BOOKING_DETAILS: 'Chỉnh sửa thông tin đơn',
  BLOCK_CUSTOMER: 'Chặn tài khoản khách hàng',
  UNBLOCK_CUSTOMER: 'Bỏ chặn khách hàng',
  CREATE_ROOM: 'Tạo phòng mới',
  UPDATE_ROOM: 'Cập nhật thông tin phòng',
  DELETE_ROOM: 'Xóa phòng',
  BATCH_CREATE_ROOMS_V2: 'Tạo nhiều phòng hàng loạt',
  REPLY_REVIEW: 'Phản hồi đánh giá khách hàng',
  SHOW_REVIEW: 'Hiển thị đánh giá khách hàng',
  HIDE_REVIEW: 'Ẩn đánh giá khách hàng',
  XEM_MA_PIN: 'Xem mã PIN phòng',
  THU_HOI_MA_PIN: 'Thu hồi mã PIN phòng',
  HUY_BOOKING: 'Hủy đơn đặt phòng',
  KHOA_TAI_KHOAN: 'Khóa tài khoản',
  DUYET_HOAN_TIEN: 'Duyệt hoàn tiền',
};

const ENTITY_LABELS: Record<string, string> = {
  BOOKINGS: 'Đơn đặt phòng',
  ROOMS: 'Phòng',
  CUSTOMER: 'Khách hàng',
  vouchers: 'Mã giảm giá',
  room_blocks: 'Lịch bảo trì',
  DATA_RETENTION: 'Hệ thống lưu trữ',
  reviews: 'Đánh giá',
  staff: 'Nhân viên',
};

const FIELD_LABELS: Record<string, string> = {
  booking_status: 'Trạng thái đơn',
  status: 'Trạng thái',
  booking_code: 'Mã đơn',
  room_number: 'Số phòng',
  rooms: 'Danh sách phòng',
  createdCount: 'Số phòng đã tạo',
  reason: 'Lý do',
  block_reason: 'Lý do chặn',
  is_blocked: 'Bị chặn',
  compensation_amount: 'Tiền đền bù',
  compensation_reason: 'Lý do đền bù',
  total_price: 'Tổng tiền',
  discount_amount: 'Giảm giá',
  code: 'Mã',
  title: 'Tiêu đề',
  customer_id: 'Mã KH',
  hold_expires_at: 'Giữ chỗ đến',
  note: 'Ghi chú',
  reply: 'Phản hồi',
  is_visible: 'Hiển thị',
  amount: 'Số tiền',
  payment_method: 'Phương thức',
};

const VALUE_LABELS: Record<string, string> = {
  pending_payment: 'Chờ thanh toán',
  confirmed: 'Đã xác nhận',
  checked_in: 'Đang lưu trú',
  checked_out: 'Đã trả phòng',
  cancelled: 'Đã hủy',
  expired: 'Hết hạn',
  draft: 'Đơn nháp',
  available: 'Sẵn sàng',
  occupied: 'Đang có khách',
  cleaning: 'Đang dọn dẹp',
  maintenance: 'Bảo trì',
  inactive: 'Ngừng hoạt động',
  active: 'Đang hoạt động',
  revoked: 'Đã thu hồi',
};

function formatActionLabel(code: string, fallback: string): string {
  if (!code) return fallback || 'Thao tác hệ thống';
  if (ACTION_LABELS[code]) return ACTION_LABELS[code];
  if (code.startsWith('TRANSITION_') && code.includes('_TO_')) {
    const [, rest] = code.split('TRANSITION_');
    const [fromRaw, toRaw] = rest.split('_TO_');
    const fromLabel = VALUE_LABELS[fromRaw.toLowerCase()] || fromRaw;
    const toLabel = VALUE_LABELS[toRaw.toLowerCase()] || toRaw;
    return `Chuyển trạng thái: ${fromLabel} → ${toLabel}`;
  }
  return fallback || code.replace(/_/g, ' ');
}

function formatEntityLabel(entityType: string, entityIdRaw: string): string {
  const label = ENTITY_LABELS[entityType] || entityType || 'Đối tượng';
  const idPart = entityIdRaw.includes('#') ? `#${entityIdRaw.split('#').pop()}` : entityIdRaw;
  return `${label} ${idPart}`.trim();
}

function formatAuditValue(raw: string): string[] {
  const trimmed = String(raw || '').trim();
  if (!trimmed || trimmed === 'null' || trimmed === 'none' || trimmed === 'undefined') {
    return ['Không có'];
  }
  if (VALUE_LABELS[trimmed.toLowerCase()]) {
    return [VALUE_LABELS[trimmed.toLowerCase()]];
  }
  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.length === 0 ? ['Không có'] : [parsed.map(v => formatDateValue(String(v))).join(', ')];
      }
      if (parsed && typeof parsed === 'object') {
        const entries = Object.entries(parsed).filter(([, v]) => v !== null && v !== undefined && v !== '');
        if (entries.length === 0) return ['Không có'];
        return entries.map(([k, v]) => {
          const kLabel = FIELD_LABELS[k] || k.replace(/_/g, ' ');
          let vStr = '';
          if (Array.isArray(v)) {
            vStr = v.map(item => formatDateValue(String(item))).join(', ');
          } else if (typeof v === 'boolean') {
            vStr = v ? 'Có' : 'Không';
          } else if (typeof v === 'number' && /(price|amount|total|surcharge)/i.test(k)) {
            vStr = `${v.toLocaleString('vi-VN')}đ`;
          } else {
            const s = String(v);
            vStr = VALUE_LABELS[s.toLowerCase()] || formatDateValue(s);
          }
          return `${kLabel}: ${vStr}`;
        });
      }
    } catch {
      // Fallback to raw string
    }
  }
  return [formatDateValue(trimmed)];
}

interface AuditLogsScreenProps {
  currentUser: AdminUser;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

export const AuditLogsScreen: React.FC<AuditLogsScreenProps> = ({
  currentUser,
  onShowToast,
}) => {
  // If user is not admin, show Unauthorized view
  if (currentUser.role !== 'admin') {
    return (
      <div className="p-8 bg-white border border-[#E5E0D8] rounded-[6px] text-center space-y-3">
        <div className="w-10 h-10 rounded-full bg-[#FDF2F2] text-[#DC2626] flex items-center justify-center mx-auto font-bold text-lg">
          !
        </div>
        <h2 className="text-base font-bold text-[#1C1917]">Bạn không có quyền truy cập</h2>
        <p className="text-xs text-[#78716C] max-w-sm mx-auto">
          Mục Nhật ký thao tác hệ thống chỉ dành riêng cho Quản trị viên cấp cao (ADMIN).
        </p>
      </div>
    );
  }

  const [filterAction, setFilterAction] = useState<string>('all');
  const [filterActor, setFilterActor] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [serverLogs, setServerLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const pageSize = 10;
  useEffect(() => {
    let active = true;
    setLoading(true);
    adminBackofficeService.listAuditLogs()
      .then((rows) => { if (active) setServerLogs(rows); })
      .catch((error) => { if (active) setLoadError(error?.response?.data?.message || 'Không tải được nhật ký thao tác.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  const sourceLogs = serverLogs;
  const actionOptions = Array.from(new Set(sourceLogs.map((item) => item.actionCode))).filter(Boolean);
  const actorOptions = Array.from(new Set(sourceLogs.map((item) => item.actorName))).filter(Boolean);

  // Filter logs
  const filteredLogs = sourceLogs.filter((log) => {
    if (filterAction !== 'all' && log.actionCode !== filterAction) return false;
    if (filterActor !== 'all' && !log.actorName.includes(filterActor)) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const matchActor = log.actorName.toLowerCase().includes(q);
      const matchAction = formatActionLabel(log.actionCode, log.action).toLowerCase().includes(q);
      const matchEntity = formatEntityLabel(log.entityType, log.entityId).toLowerCase().includes(q);
      if (!matchActor && !matchAction && !matchEntity) return false;
    }
    return true;
  });

  const totalPages = Math.ceil(filteredLogs.length / pageSize) || 1;
  const paginatedLogs = filteredLogs.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  return (
    <div className="space-y-6">
      {/* Top Filter Bar */}
      <div className="bg-white border border-[#E5E0D8] rounded-[6px] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Action Filter */}
          <select
            value={filterAction}
            onChange={(e) => {
              setFilterAction(e.target.value);
              setCurrentPage(1);
            }}
            className="h-9 px-3 bg-[#FAF9F7] text-xs font-medium text-[#1C1917] border border-[#DDD7CE] rounded-[6px] focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
          >
            <option value="all">Tất cả hành động</option>
            {actionOptions.map((action) => (
              <option key={action} value={action}>
                {formatActionLabel(action, action)}
              </option>
            ))}
          </select>

          {/* Actor Filter */}
          <select
            value={filterActor}
            onChange={(e) => {
              setFilterActor(e.target.value);
              setCurrentPage(1);
            }}
            className="h-9 px-3 bg-[#FAF9F7] text-xs font-medium text-[#1C1917] border border-[#DDD7CE] rounded-[6px] focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
          >
            <option value="all">Tất cả người thực hiện</option>
            {actorOptions.map((actor) => <option key={actor} value={actor}>{actor}</option>)}
          </select>

          {/* Search Input */}
          <div className="relative w-64">
            <input
              type="text"
              placeholder="Tìm theo đối tượng, người làm..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full h-9 pl-8 pr-3 text-xs bg-[#FAF9F7] text-[#1C1917] border border-[#DDD7CE] rounded-[6px] placeholder:text-[#A8A29E] focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
            />
            <span className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-[#A8A29E]">
              <IconSearch className="w-3.5 h-3.5" />
            </span>
          </div>
        </div>

        <div className="text-xs text-[#78716C]">
          Tổng cộng <span className="font-semibold text-[#1C1917]">{filteredLogs.length}</span> lượt ghi nhật ký
        </div>
      </div>

      {(loading || loadError) && (
        <p className={`text-xs ${loadError ? 'text-red-600' : 'text-[#78716C]'}`} role="status">
          {loadError || 'Đang tải nhật ký thao tác…'}
        </p>
      )}

      {/* Audit Table (Height 48px per row) */}
      <TableContainer>
        <TableHeader>
          <tr>
            <th className="py-3 px-3.5">Thời gian</th>
            <th className="py-3 px-3.5">Người thực hiện</th>
            <th className="py-3 px-3.5">Hành động ghi nhận</th>
            <th className="py-3 px-3.5">Đối tượng tác động</th>
            <th className="py-3 px-3.5">Giá trị cũ &rarr; Mới (So sánh diff)</th>
          </tr>
        </TableHeader>
        <tbody>
          {paginatedLogs.length === 0 ? (
            <tr>
              <td colSpan={5} className="py-12 text-center text-xs text-[#78716C]">
                Không có nhật ký nào phù hợp với bộ lọc tìm kiếm.
              </td>
            </tr>
          ) : (
            paginatedLogs.map((log) => (
              <TableRow key={log.id}>
                {/* Thời gian */}
                <td className="py-2.5 px-3.5 font-mono text-xs text-[#78716C]">
                  {log.createdAt}
                </td>

                {/* Người thực hiện */}
                <td className="py-2.5 px-3.5 text-xs text-[#1C1917]">
                  <div className="font-medium">{log.actorName}</div>
                  <div className="text-[11px] text-[#78716C] uppercase font-semibold">
                    {log.actorRole}
                  </div>
                </td>

                {/* Hành động */}
                <td className="py-2.5 px-3.5 text-xs">
                  <Badge
                    variant={
                      log.actionCode === 'XEM_MA_PIN' || log.actionCode === 'CUSTOMER_VIEW_PIN'
                        ? 'terracotta'
                        : log.actionCode.includes('CANCEL') ||
                          log.actionCode.includes('BLOCK_CUSTOMER') ||
                          log.actionCode === 'HUY_BOOKING' ||
                          log.actionCode === 'KHOA_TAI_KHOAN'
                        ? 'danger'
                        : log.actionCode === 'DUYET_HOAN_TIEN' ||
                          log.actionCode === 'PAYMENT_CONFIRMED' ||
                          log.actionCode === 'UNBLOCK_CUSTOMER'
                        ? 'success'
                        : 'neutral'
                    }
                    size="sm"
                  >
                    {formatActionLabel(log.actionCode, log.action)}
                  </Badge>
                </td>

                {/* Đối tượng */}
                <td className="py-2.5 px-3.5 text-xs font-semibold text-[#1C1917]">
                  {formatEntityLabel(log.entityType, log.entityId)}
                </td>

                {/* Giá trị cũ -> mới */}
                <td className="py-2.5 px-3.5 text-xs">
                  <div className="flex flex-wrap items-start gap-2">
                    <div className="bg-[#FDF2F2] text-[#A83232] px-2.5 py-1 rounded border border-[#F5C2C2] space-y-0.5 max-w-[260px]">
                      {formatAuditValue(log.oldValue).map((line, i) => (
                        <div key={i} className="leading-snug">{line}</div>
                      ))}
                    </div>
                    <span className="text-[#A8A29E] font-bold self-center">&rarr;</span>
                    <div className="bg-[#EDF5F1] text-[#2A694E] px-2.5 py-1 rounded border border-[#C6E7D2] space-y-0.5 max-w-[260px]">
                      {formatAuditValue(log.newValue).map((line, i) => (
                        <div key={i} className="leading-snug">{line}</div>
                      ))}
                    </div>
                  </div>
                </td>
              </TableRow>
            ))
          )}
        </tbody>
      </TableContainer>

      {/* Pagination */}
      <Pagination
        currentPage={currentPage}
        totalPages={totalPages}
        totalItems={filteredLogs.length}
        pageSize={pageSize}
        onPageChange={setCurrentPage}
      />
    </div>
  );
};
import { formatDateValue } from '../../../utils/dateDisplay';
