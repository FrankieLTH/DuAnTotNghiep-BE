import { counterCheckout } from '@shared/front-desk';
import { MaintenanceRefund } from './rooms/MaintenanceRefund';
import { formatDate } from '../../../utils/dateDisplay';
import { addDaysBangkok, bangkokDateString } from '../../../utils/bangkokDate';
import { DateInput } from '../../ui/DateInput';
import api from '../../../services/api';
import { CounterBooking, HourlyCheckout, type CounterDraft } from './rooms/FrontDesk';
import { MoveRoom } from './rooms/MoveRoom';
import { CustomerRequestsPanel } from '../CustomerRequestsPanel';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  TableContainer,
  TableHeader,
  TableRow,
  Badge,
  Button,
  Input,
  Modal,
  Drawer,
  ConfirmDialog,
  formatMoney,
  formatDateTime,
} from '../AdminUI';
import {
  IconSearch,
  IconPlus,
  IconClock,
  IconEye,
  IconCheck,
  IconX,
  IconAlertTriangle,
  IconRefresh,
  IconEdit,
} from '../AdminIcons';
import { AdminUser } from '../AdminLayout';
import { calculateAgeAtCheckIn, getServiceQuotaForGuests, validateGuestDocumentsUnique } from '@shared/index';
import { adminBackofficeService, RoomCandidateApiItem } from '../../../services/adminBackofficeService';
import {
  adminService,
  adminApi,
  HOMESTAY_EXTRA_SERVICES,
  DateView,
  DateSub,
} from '../../../services/adminService';

// ============================================================
// TYPES
// ============================================================
type BookingTab = 'maintenance_pending' | 'all' | 'confirmed' | 'checked_in' | 'checked_out' | 'cancelled';
type StayType = 'overnight' | 'daily' | 'extended';

interface BookingsScreenProps {
  currentUser: AdminUser;
  selectedBranchId: number;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
  initialBookingCode?: string;
}

// ============================================================
// HELPERS
// ============================================================
const STAY_TYPE_CONFIG: Record<StayType, { label: string; desc: string; checkIn: string; checkOut: string; multiplier: number }> = {
  overnight: { label: 'Qua đêm', desc: '19:00 → 12:00 hôm sau', checkIn: '19:00', checkOut: '12:00', multiplier: 0.7 },
  daily:     { label: 'Trong ngày', desc: '07:00 → 17:00', checkIn: '07:00', checkOut: '17:00', multiplier: 0.7 },
  extended:  { label: 'Qua ngày', desc: '14:00 → 12:00 hôm sau', checkIn: '14:00', checkOut: '12:00', multiplier: 1.0 },
};

const TAB_CONFIG: Record<BookingTab, { label: string; statusFilter?: string }> = {
  all:             { label: 'Tất cả' },
  maintenance_pending: { label: 'Chờ xử lý' },
  confirmed:       { label: 'Thành công', statusFilter: 'confirmed' },
  checked_in:      { label: 'Đang lưu trú', statusFilter: 'checked_in' },
  checked_out:     { label: 'Hoàn tất', statusFilter: 'checked_out' },
  cancelled:       { label: 'Đã hủy', statusFilter: 'cancelled' },
};

function getBookingStatusBadge(status: string) {
  const cfg: Record<string, JSX.Element> = {
    confirmed:       <Badge variant="success" size="sm">Thành công</Badge>,
    checked_in:      <Badge variant="info" size="sm">Đang lưu trú</Badge>,
    checked_out:     <Badge variant="neutral" size="sm">Hoàn tất</Badge>,
    cancelled:       <Badge variant="danger" size="sm">Đã hủy</Badge>,
    // Đơn hết hạn được gom về tab/nhóm "Đã hủy" theo yêu cầu vận hành.
    expired:         <Badge variant="danger" size="sm">Đã hủy</Badge>,
    draft:           <Badge variant="neutral" size="sm">Nháp</Badge>,
  };
  return cfg[status] || <Badge variant="neutral" size="sm">{status}</Badge>;
}

function getStayTypeLabel(type: string) {
  if (type==='hourly') return 'Theo giờ';
  return STAY_TYPE_CONFIG[type as StayType]?.label || type;
}

function calcNights(start: string, end: string): number {
  const s = new Date(start);
  const e = new Date(end);
  return Math.max(1, Math.ceil((e.getTime() - s.getTime()) / 86400000));
}

function addDays(dateStr: string, days: number): string {
  return addDaysBangkok(days, new Date(dateStr.slice(0, 10) + 'T00:00:00+07:00'));
}

const todayVN = bangkokDateString;

function formatCountdown(holdExpiresAt: string | undefined): { text: string; urgent: boolean } {
  if (!holdExpiresAt) return { text: '—', urgent: false };
  const remaining = Math.max(0, Math.floor((new Date(holdExpiresAt).getTime() - Date.now()) / 1000));
  if (remaining === 0) return { text: 'Đã hết hạn', urgent: true };
  const m = Math.floor(remaining / 60);
  const s = remaining % 60;
  return { text: `${m}:${String(s).padStart(2, '0')}`, urgent: remaining < 300 };
}

// ============================================================
// MAIN COMPONENT
// ============================================================
export const BookingsScreen: React.FC<BookingsScreenProps> = ({
  currentUser,
  selectedBranchId,
  onShowToast,
  initialBookingCode,
}) => {
  // ---- Tabs ----
  const operate=currentUser.role==='manager';
  const [activeTab, setActiveTab] = useState<BookingTab>('all');

  // ---- Filters ----
  const [filterBookingType, setFilterBookingType] = useState('all');
  const [searchQuery, setSearchQuery] = useState(initialBookingCode || '');
  useEffect(()=>{if(initialBookingCode)setSearchQuery(initialBookingCode);},[initialBookingCode]);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  // ---- Date Filter (Hôm nay / Sắp tới) ----
  const [dateView, setDateView] = useState<DateView>('all');
  const [dateSub, setDateSub] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [dateCounts, setDateCounts] = useState<{ today: number; checkin_today?: number; checkout_today?: number; upcoming: number }>({
    today: 0,
    checkin_today: 0,
    checkout_today: 0,
    upcoming: 0,
  });

  // ---- Data ----
  const [loading, setLoading] = useState(false);
  const [bookings, setBookings] = useState<any[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [branchesList, setBranchesList] = useState<any[]>([]);
  const [roomTypesList, setRoomTypesList] = useState<any[]>([]);
  const [realRooms, setRealRooms] = useState<any[]>([]);

  // ---- Countdown timer ----
  const [nowTs, setNowTs] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNowTs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // ---- Detail drawer ----
  const [selectedBooking, setSelectedBooking] = useState<any | null>(null);
  const [showDetailDrawer, setShowDetailDrawer] = useState(false);
  const [detailGuests, setDetailGuests] = useState<Array<{ id?: number; full_name: string; date_of_birth: string; doc_number: string; doc_type?: string; birth_cert_verified?: boolean; id_status?: string }>>([]);
  const [detailGuestsDirty, setDetailGuestsDirty] = useState(false);
  const [detailGuestsSaving, setDetailGuestsSaving] = useState(false);
  const [detailCheckInLoading, setDetailCheckInLoading] = useState(false);

  // ---- Early checkout confirm (legacy – replaced by inspection modal) ----
  const [showEarlyCheckoutConfirm, setShowEarlyCheckoutConfirm] = useState(false);
  const [earlyCheckoutTarget, setEarlyCheckoutTarget] = useState<any | null>(null);

  // ---- Inspection / Checkout modal ----
  const [showInspectionModal, setShowInspectionModal] = useState(false);
  const [inspectionTarget, setInspectionTarget] = useState<any | null>(null);
  const [inspectionNote, setInspectionNote] = useState('');
  const [inspectionSurcharge, setInspectionSurcharge] = useState('');
  const [checkoutPaymentMethod, setCheckoutPaymentMethod] = useState<'counter_cash' | 'bank_transfer' | 'wallet'>('counter_cash');
  const [checkoutCollectedAmount, setCheckoutCollectedAmount] = useState('');
  const [inspectionSubmitting, setInspectionSubmitting] = useState(false);
  const [catalogServices, setCatalogServices] = useState<Array<{ id: string; name: string; price: number; unit: string; categoryLabel: string }>>([]);

  // ---- Cancel confirm (pending_payment) ----
  const [showCancelPendingConfirm, setShowCancelPendingConfirm] = useState(false);
  const [cancelPendingTarget, setCancelPendingTarget] = useState<any | null>(null);
  const [cancelPendingReason, setCancelPendingReason] = useState('');

  // ---- Edit Booking Modal ----
  const [showEditModal, setShowEditModal] = useState(false);
  const [editTarget, setEditTarget] = useState<any | null>(null);
  const [editBranchId, setEditBranchId] = useState<number>(1);
  const [editRoomTypeId, setEditRoomTypeId] = useState<number>(0);
  const [editRoomId, setEditRoomId] = useState<number | null>(null);
  const [editNewCheckIn, setEditNewCheckIn] = useState('');
  const [editNewCheckout, setEditNewCheckout] = useState('');
  const [editConflictMsg, setEditConflictMsg] = useState('');
  const [editHasConflict, setEditHasConflict] = useState(false);
  const [editServices, setEditServices] = useState<Array<{ serviceId: string; quantity: number }>>([]);
  const [editIsFree, setEditIsFree] = useState(false);
  const [editFeeOption, setEditFeeOption] = useState<'pay_now' | 'pay_at_checkout'>('pay_at_checkout');
  const [editReason, setEditReason] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [editRoomCandidates, setEditRoomCandidates] = useState<RoomCandidateApiItem[]>([]);
  const [editRooms, setEditRooms] = useState<Array<{ booking_room_id?: number; room_type_id: number; room_id: number | null; isNew?: boolean }>>([]);
  const [editCandidatesByType, setEditCandidatesByType] = useState<Record<number, RoomCandidateApiItem[]>>({});

  // ---- Wizard Modal tạo booking 3 bước ----
  const [hourlyCheckout,setHourlyCheckout]=useState<number>();
  const [careRefund,setCareRefund]=useState<{id:number;code:string}>();
  const [move,setMove]=useState<{bookingId:number;line:any}>();
  const [showWizard, setShowWizard] = useState(false);
  const [wizardStep, setWizardStep] = useState(1);
  const [wizardLoading, setWizardLoading] = useState(false);

  // Wizard Step 1
  const [wBranchId, setWBranchId] = useState(currentUser.role !== 'admin' ? currentUser.branchId || 1 : 1);
  const [wRoomTypeId, setWRoomTypeId] = useState(0);
  const [wRoomSelections, setWRoomSelections] = useState<Array<{ room_type_id: number; num_rooms: number }>>([
    { room_type_id: 0, num_rooms: 1 },
  ]);
  const [wStayType, setWStayType] = useState<StayType>('extended');
  const [wCheckIn, setWCheckIn] = useState(todayVN);
  const [wCheckoutTime,setWCheckoutTime]=useState('');
  const [wCheckOut, setWCheckOut] = useState(() => addDaysBangkok(1));
  const [wNumRooms, setWNumRooms] = useState(1);
  const [wAdults, setWAdults] = useState(1);
  const [wChildren, setWChildren] = useState(0);
  const [wQuote, setWQuote] = useState<any>(null);
  const [wStep1Error, setWStep1Error] = useState('');
  const [wVoucherCode, setWVoucherCode] = useState('');
  const [wAppliedVoucher, setWAppliedVoucher] = useState<{
    code: string;
    title: string;
    discount_amount: number;
  } | null>(null);
  const [wVoucherError, setWVoucherError] = useState('');
  const [wVoucherLoading, setWVoucherLoading] = useState(false);

  // Wizard Step 2
  const [wGuestName, setWGuestName] = useState('');
  const [wGuestPhone, setWGuestPhone] = useState('');
  const [wGuestEmail, setWGuestEmail] = useState('');
  const [wGuestCCCD, setWGuestCCCD] = useState('');
  const [wGuestDob, setWGuestDob] = useState('');
  const [wStep2Error, setWStep2Error] = useState('');
  // Người đi cùng — số lượng = wAdults + wChildren - 1 (trừ người đặt chính)
  const [wCompanions, setWCompanions] = useState<Array<{
    name: string;
    phone?: string;
    cccd?: string;
    date_of_birth?: string;
    type: 'adult' | 'child';
    nationality?: string;
  }>>([]);

  // Wizard Step 3
  const [wAvailableIds,setWAvailableIds]=useState<number[]>([]);
  const [wSelectedRoomIds, setWSelectedRoomIds] = useState<(number | null)[]>([null]);
  const [wCollectedAmount, setWCollectedAmount] = useState('');
  const [wStep3Error, setWStep3Error] = useState('');
  const [wCreatedBooking, setWCreatedBooking] = useState<any>(null);
  const wizardSubmitting = useRef(false);

  // ============================================================
  // LOAD DATA
  // ============================================================
  useEffect(() => {
    adminService.getBranches(currentUser.role).then((res: any) => {
      setBranchesList(Array.isArray(res) ? res : (res?.items || []));
    }).catch(() => {});
    adminService.getAdminRoomTypes(currentUser.role).then((res: any) => {
      setRoomTypesList(Array.isArray(res) ? res : (res?.items || []));
    }).catch(() => {});
    adminService.getRooms(currentUser.role).then((res: any) => {
      setRealRooms(Array.isArray(res) ? res : []);
    }).catch(() => setRealRooms([]));
    adminService.getServices(currentUser.role).then((res: any) => {
      const dbList = Array.isArray(res) ? res : (res?.items || []);
      const mappedDb = dbList
        .filter((s: any) => s.is_active !== false && !s.is_compensation)
        .map((s: any) => ({
          id: String(s.id),
          name: String(s.name),
          price: Number(s.price || 0),
          unit: 'lần',
          categoryLabel: 'Dịch vụ homestay',
        }));
      const extraMapped = HOMESTAY_EXTRA_SERVICES
        .filter(hs => !mappedDb.some((d: any) => d.name.trim().toLowerCase() === hs.name.trim().toLowerCase()))
        .map(hs => ({
          id: hs.id,
          name: hs.name,
          price: hs.price,
          unit: hs.unit,
          categoryLabel: hs.categoryLabel,
        }));
      setCatalogServices([...mappedDb, ...extraMapped]);
    }).catch(() => {
      setCatalogServices(HOMESTAY_EXTRA_SERVICES.map(hs => ({
        id: hs.id,
        name: hs.name,
        price: hs.price,
        unit: hs.unit,
        categoryLabel: hs.categoryLabel,
      })));
    });
  }, [currentUser.role]);

  const fetchDateCounts = useCallback(() => {
    adminService
      .getDateCounts(selectedBranchId || undefined, currentUser.role)
      .then((res) => setDateCounts(res))
      .catch(() => {});
  }, [selectedBranchId, currentUser.role]);

  useEffect(() => {
    fetchDateCounts();
  }, [fetchDateCounts]);

  const fetchBookings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminService.getBookings(
        {
          tab: activeTab,
          apartment_id: selectedBranchId || undefined,
          booking_type: filterBookingType !== 'all' ? filterBookingType : undefined,
          search: searchQuery.trim() || undefined,
          dateView: dateView !== 'all' ? dateView : undefined,
          dateSub: dateView !== 'all' && dateSub !== 'all' ? (dateSub as any) : undefined,
          from: dateView === 'upcoming' && dateSub === 'custom' && dateFrom ? dateFrom : undefined,
          to: dateView === 'upcoming' && dateSub === 'custom' && dateTo ? dateTo : undefined,
          page: currentPage,
          limit: pageSize,
        },
        currentUser.role
      );
      if (res && res.items) {
        setBookings(res.items);
        setTotalCount(res.total || 0);
      } else if (Array.isArray(res)) {
        setBookings(res);
        setTotalCount(res.length);
      }
    } catch {
      onShowToast('Không tải được danh sách đơn.', 'error');
    } finally {
      setLoading(false);
    }
  }, [
    activeTab,
    selectedBranchId,
    filterBookingType,
    searchQuery,
    currentPage,
    currentUser.role,
    dateView,
    dateSub,
    dateFrom,
    dateTo,
  ]);

  useEffect(() => { fetchBookings(); }, [fetchBookings]);

  // ============================================================
  // ACTIONS
  // ============================================================

  // Check-out sớm (legacy fallback)
  const handleEarlyCheckout = async () => {
    if (!earlyCheckoutTarget) return;
    try {
      await adminService.checkOutBooking(earlyCheckoutTarget.id, currentUser.role);
      onShowToast(`Đã check-out sớm đơn ${earlyCheckoutTarget.booking_code}. Phòng chuyển sang Cần dọn dẹp.`, 'success');
      setShowEarlyCheckoutConfirm(false);
      setEarlyCheckoutTarget(null);
      await fetchBookings();
      fetchDateCounts();
    } catch (err: any) {
      onShowToast(err?.response?.data?.message || 'Lỗi khi check-out.', 'error');
    }
  };

  const openCheckoutModal = async (b: any) => {
    if (b.booking_type==='hourly') {setHourlyCheckout(b.id);return;}
    setInspectionNote('');
    setInspectionSurcharge('');
    setCheckoutPaymentMethod('counter_cash');
    setCheckoutCollectedAmount('');
    setInspectionTarget(b);
    setShowInspectionModal(true);
    try {
      const detail = await adminService.getBookingDetail(b.id, currentUser.role);
      if (detail) setInspectionTarget(detail);
    } catch {}
  };

  // Check-out kèm quyết toán hóa đơn & đền bù (nếu có)
  const handleConfirmInspectionCheckout = async () => {
    if (!inspectionTarget) return;
    const compAmount = Math.max(0, Number(inspectionSurcharge || 0));
    if (compAmount > 0 && !inspectionNote.trim()) {
      onShowToast('Vui lòng nhập lý do đền bù khi có số tiền đền bù > 0.', 'warning');
      return;
    }
    setInspectionSubmitting(true);
    try {
      const res = await adminService.checkOutBooking(inspectionTarget.id, currentUser.role, {
        compensation_amount: compAmount,
        compensation_reason: inspectionNote.trim(),
        payment_method: checkoutPaymentMethod,
      });
      const extraMsg = res?.refunded_to_wallet > 0
        ? ` Đã hoàn ${formatMoney(res.refunded_to_wallet)} về ví khách hàng.`
        : res?.collected_at_checkout > 0
        ? ` Đã thu ${formatMoney(res.collected_at_checkout)} lúc check-out.`
        : '';
      onShowToast(`Check-out thành công đơn ${inspectionTarget.booking_code}.${extraMsg} Phòng chuyển sang Cần dọn dẹp.`, 'success');
      setShowInspectionModal(false);
      setInspectionTarget(null);
      setShowDetailDrawer(false);
      setSelectedBooking(null);
      await fetchBookings();
      fetchDateCounts();
    } catch (err: any) {
      onShowToast(err?.message || err?.response?.data?.message || 'Lỗi khi check-out.', 'error');
    } finally {
      setInspectionSubmitting(false);
    }
  };

  // Hủy giữ chỗ
  const handleCancelPending = async () => {
    if (!cancelPendingTarget) return;
    try {
      await adminService.cancelUnpaidBooking(cancelPendingTarget.id, cancelPendingReason || 'Hủy bởi nhân viên', currentUser.role);
      onShowToast(`Đã hủy giữ chỗ đơn ${cancelPendingTarget.booking_code}.`, 'success');
      setShowCancelPendingConfirm(false);
      setCancelPendingTarget(null);
      setCancelPendingReason('');
      await fetchBookings();
      fetchDateCounts();
    } catch (err: any) {
      onShowToast(err?.response?.data?.message || 'Lỗi khi hủy đơn.', 'error');
    }
  };

  // ---- Edit Booking helpers & handlers ----
  const editAvailableRoomTypes = useMemo(() => {
    return roomTypesList.filter(rt =>
      rt.apartment_id === Number(editBranchId)
      && (rt.id === Number(editRoomTypeId) || (
        rt.is_active !== false
        && Number(rt.base_price) > 0
        && Number(rt.total_rooms ?? 0) > 0
      ))
    );
  }, [roomTypesList, editBranchId, editRoomTypeId]);

  const editSelectedRoomType = useMemo(() => {
    return roomTypesList.find(rt => rt.id === Number(editRoomTypeId));
  }, [roomTypesList, editRoomTypeId]);

  const editAvailableRooms = useMemo(() => {
    return editRoomCandidates;
  }, [editRoomCandidates]);

  const loadEditRoomCandidates = useCallback(async (bookingId: number, roomTypeId: number) => {
    try {
      const rows = await adminBackofficeService.listBookingRoomCandidates(bookingId, roomTypeId);
      setEditRoomCandidates(rows);
      setEditCandidatesByType(prev => ({ ...prev, [roomTypeId]: rows }));
      return rows;
    } catch (error: any) {
      setEditRoomCandidates([]);
      setEditCandidatesByType(prev => ({ ...prev, [roomTypeId]: [] }));
      onShowToast(error?.response?.data?.message || 'Không tải được danh sách phòng ứng viên.', 'error');
      return [] as RoomCandidateApiItem[];
    }
  }, [onShowToast]);

  const checkScheduleConflict = useCallback((
    branchId: number,
    roomTypeId: number,
    roomId: number | null,
    checkInDate: string,
    checkOutDate: string,
    targetBooking: any,
  ) => {
    if (!targetBooking || !checkInDate || !checkOutDate) return { hasConflict: false, message: '' };

    const isCheckedIn = targetBooking.booking_status === 'checked_in';
    const oldCheckIn = targetBooking.booked_start_time.slice(0, 10);
    const oldCheckOut = targetBooking.booked_end_time.slice(0, 10);
    const oldNights = calcNights(oldCheckIn, oldCheckOut);
    const newNights = calcNights(checkInDate, checkOutDate);

    // 1. Không giảm số lượng ngày ở
    if (newNights < oldNights) {
      return {
        hasConflict: true,
        message: `Không được giảm số lượng ngày ở! Đơn gốc: ${oldNights} đêm, mới chọn: ${newNights} đêm. Chỉ được phép tăng hoặc giữ nguyên.`,
      };
    }

    // 2. Với đơn đã Check-in:
    if (isCheckedIn) {
      if (new Date(checkOutDate) <= new Date(oldCheckOut)) {
        return {
          hasConflict: true,
          message: `Khách đang lưu trú: Ngày check-out mới phải sau ngày check-out hiện tại (${formatDate(oldCheckOut)})!`,
        };
      }
    }

    // 3. Phòng cụ thể: backend đã trả trạng thái/lý do cho từng phòng ứng viên.
    if (roomId) {
      const candidate = editRoomCandidates.find((room) => Number(room.room_id) === Number(roomId));
      if (!candidate) {
        return {
          hasConflict: true,
          message: 'Chưa tải được danh sách phòng ứng viên. Vui lòng đóng cửa sổ và thử lại.',
        };
      }
      if (!candidate.is_available) {
        return {
          hasConflict: true,
          message: `Phòng ${candidate.room_number} không thể chọn: ${candidate.reason}.`,
        };
      }
    } else {
      const hasBookableRoom = editRoomCandidates.some((room) => room.is_available);
      if (!hasBookableRoom) {
        return {
          hasConflict: true,
          message: 'Loại phòng này không còn phòng nào sẵn sàng cho khoảng lưu trú của đơn.',
        };
      }
    }

    return {
      hasConflict: false,
      message: roomId
        ? `Phòng ${editRoomCandidates.find((room) => Number(room.room_id) === Number(roomId))?.room_number || ''} sẵn sàng nhận phòng.`
        : 'Còn phòng sẵn sàng cho loại phòng đã chọn.',
    };
  }, [editRoomCandidates]);

  const openEditModal = (b: any) => {
    if (b.booking_status === 'checked_out') {
      onShowToast('Đơn đã hoàn tất không thể chỉnh sửa.', 'warning');
      return;
    }
    setEditTarget(b);
    const branch = b.apartment_id || (b.rooms?.[0]?.room_types_id ? roomTypesList.find(rt => rt.id === b.rooms[0].room_types_id)?.apartment_id : 1) || 1;
    const existingRooms = (b.rooms || []).map((r: any) => ({
      booking_room_id: r.id,
      room_type_id: Number(r.room_types_id || 0),
      room_id: r.room_id ? Number(r.room_id) : null,
      isNew: false,
    }));
    const firstRoomTypeId = existingRooms[0]?.room_type_id || 0;
    const firstRoomId = existingRooms[0]?.room_id || null;
    const start = b.booked_start_time?.slice(0, 10) || '';
    const end = b.booked_end_time?.slice(0, 10) || '';

    setEditBranchId(branch);
    setEditRoomTypeId(firstRoomTypeId);
    setEditRoomId(firstRoomId);
    setEditRooms(existingRooms.length ? existingRooms : [{ room_type_id: firstRoomTypeId, room_id: firstRoomId, isNew: false }]);
    setEditCandidatesByType({});
    setEditNewCheckIn(start);
    setEditNewCheckout(end);
    setEditServices([]);
    setEditIsFree(false);
    setEditFeeOption('pay_at_checkout');
    setEditReason('');
    setEditRoomCandidates([]);
    setEditConflictMsg('Đang tải trạng thái phòng…');
    setEditHasConflict(false);
    setShowEditModal(true);

    const distinctTypes = Array.from(new Set<number>(existingRooms.map((r: any) => r.room_type_id).filter(Boolean)));
    Promise.all(distinctTypes.map(rtId => loadEditRoomCandidates(b.id, rtId))).then(() => {
      setEditHasConflict(false);
      setEditConflictMsg('Sẵn sàng chỉnh sửa phòng và thời gian lưu trú.');
    });
  };

  const handleEditBranchChange = (newBranchId: number) => {
    setEditBranchId(newBranchId);
    const roomTypesInNewBranch = roomTypesList.filter(rt => rt.apartment_id === newBranchId);
    const defaultRtId = roomTypesInNewBranch[0]?.id || 0;
    const nextRooms = editRooms.map(row => {
      const currentRt = roomTypesList.find(rt => rt.id === row.room_type_id);
      const matchingRt = currentRt ? roomTypesInNewBranch.find(rt => rt.name.trim().toLowerCase() === currentRt.name.trim().toLowerCase()) : null;
      return { ...row, room_type_id: matchingRt ? matchingRt.id : defaultRtId, room_id: null };
    });
    setEditRooms(nextRooms);
    setEditRoomTypeId(nextRooms[0]?.room_type_id || defaultRtId);
    setEditRoomId(null);
    if (editTarget) {
      const distinctTypes = Array.from(new Set<number>(nextRooms.map(r => r.room_type_id).filter(Boolean)));
      void Promise.all(distinctTypes.map(rtId => loadEditRoomCandidates(editTarget.id, rtId))).then(() => {
        setEditHasConflict(false);
        setEditConflictMsg('Đã cập nhật loại phòng theo chi nhánh mới.');
      });
    }
  };

  const handleEditRowRoomTypeChange = (rowIdx: number, newRoomTypeId: number) => {
    setEditRooms(prev => prev.map((row, idx) => idx === rowIdx ? { ...row, room_type_id: newRoomTypeId, room_id: null } : row));
    if (rowIdx === 0) {
      setEditRoomTypeId(newRoomTypeId);
      setEditRoomId(null);
    }
    if (editTarget && newRoomTypeId > 0) {
      void loadEditRoomCandidates(editTarget.id, newRoomTypeId).then(() => {
        setEditHasConflict(false);
        setEditConflictMsg('Chọn phòng cụ thể hoặc để hệ thống tự gán khi check-in.');
      });
    }
  };

  const handleEditRowRoomIdChange = (rowIdx: number, newRoomId: number | null) => {
    if (newRoomId !== null && editRooms.some((r, idx) => idx !== rowIdx && r.room_id === newRoomId)) {
      onShowToast('Phòng này đã được chọn ở dòng khác trong cùng đơn.', 'warning');
      return;
    }
    setEditRooms(prev => prev.map((row, idx) => idx === rowIdx ? { ...row, room_id: newRoomId } : row));
    if (rowIdx === 0) setEditRoomId(newRoomId);
    setEditHasConflict(false);
    setEditConflictMsg('Đã cập nhật lựa chọn phòng.');
  };

  const handleAddEditRoomRow = () => {
    const roomTypesInBranch = editAvailableRoomTypes;
    const defaultRtId = roomTypesInBranch[0]?.id || 0;
    setEditRooms(prev => [...prev, { room_type_id: defaultRtId, room_id: null, isNew: true }]);
    if (editTarget && defaultRtId > 0 && !editCandidatesByType[defaultRtId]) {
      void loadEditRoomCandidates(editTarget.id, defaultRtId);
    }
  };

  const handleRemoveNewEditRoomRow = (rowIdx: number) => {
    setEditRooms(prev => prev.filter((row, idx) => !(idx === rowIdx && row.isNew)));
  };

  const handleEditCheckInChange = (newDate: string) => {
    setEditNewCheckIn(newDate);
    const verify = checkScheduleConflict(editBranchId, editRoomTypeId, editRoomId, newDate, editNewCheckout, editTarget);
    setEditHasConflict(verify.hasConflict);
    setEditConflictMsg(verify.message);
  };

  const handleEditCheckoutChange = (newDate: string) => {
    setEditNewCheckout(newDate);
    const verify = checkScheduleConflict(editBranchId, editRoomTypeId, editRoomId, editNewCheckIn, newDate, editTarget);
    setEditHasConflict(verify.hasConflict);
    setEditConflictMsg(verify.message);
  };

  const calcEditTotals = () => {
    if (!editTarget) {
      return {
        oldNights: 0,
        newNights: 0,
        oldRoomTotal: 0,
        newRoomTotal: 0,
        rawRoomDiff: 0,
        roomCostDiff: 0,
        servicesCost: 0,
        total: 0,
        newBookingTotal: 0,
        paidAmount: 0,
        remainingToCollect: 0,
        refundToWallet: 0,
        addedServices: [] as any[],
      };
    }

    const oldStart = editTarget.booked_start_time.slice(0, 10);
    const oldEnd = editTarget.booked_end_time.slice(0, 10);
    const oldNights = calcNights(oldStart, oldEnd);
    const oldRooms = editTarget.rooms || [];
    const oldRoomTotal = oldRooms.reduce((sum: number, r: any) => {
      const rt = roomTypesList.find(x => Number(x.id) === Number(r.room_types_id));
      const base = Number(rt?.base_price ?? r.base_price ?? r.unit_price ?? 0);
      return sum + oldNights * base;
    }, 0);

    const newNights = editNewCheckIn && editNewCheckout ? calcNights(editNewCheckIn, editNewCheckout) : oldNights;
    const newRoomTotal = editRooms.reduce((sum, r) => {
      const rt = roomTypesList.find(x => Number(x.id) === Number(r.room_type_id));
      const base = Number(rt?.base_price ?? 0);
      return sum + newNights * base;
    }, 0);

    const rawRoomDiff = newRoomTotal - oldRoomTotal;
    const roomCostDiff = Math.max(0, rawRoomDiff);

    let servicesCost = 0;
    const allServices = catalogServices.length > 0
      ? catalogServices
      : HOMESTAY_EXTRA_SERVICES.map(hs => ({ id: hs.id, name: hs.name, price: hs.price, unit: hs.unit, categoryLabel: hs.categoryLabel }));
    const addedServices = editServices
      .filter(s => s.quantity > 0)
      .map(s => {
        const def = allServices.find(x => x.id === s.serviceId);
        if (!def) return null;
        const amount = def.price * s.quantity;
        servicesCost += amount;
        return { service_id: def.id, service_name: def.name, unit: def.unit, price: def.price, quantity: s.quantity, amount };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const oldTotal = Number(editTarget.total_price ?? editTarget.total_amount ?? oldRoomTotal);
    const newBookingTotal = Math.max(0, oldTotal + rawRoomDiff + servicesCost);
    const paidAmount = Number(editTarget.paid_amount || 0);
    const remainingToCollect = Math.max(0, newBookingTotal - paidAmount);
    const refundToWallet = Math.max(0, paidAmount - newBookingTotal);
    const total = roomCostDiff + servicesCost;

    return {
      oldNights,
      newNights,
      oldRoomTotal,
      newRoomTotal,
      rawRoomDiff,
      roomCostDiff,
      servicesCost,
      total,
      newBookingTotal,
      paidAmount,
      remainingToCollect,
      refundToWallet,
      addedServices,
    };
  };

  const handleSaveEdit = async () => {
    if (!editTarget) return;
    if (!editReason.trim()) { onShowToast('Vui lòng nhập lý do chỉnh sửa (bắt buộc).', 'error'); return; }
    if (!editRooms.length || editRooms.some(r => !r.room_type_id)) {
      onShowToast('Vui lòng chọn đầy đủ loại phòng cho tất cả các dòng phòng.', 'error');
      return;
    }

    const pickedRoomIds = editRooms.map(r => r.room_id).filter((id): id is number => id !== null);
    if (new Set(pickedRoomIds).size !== pickedRoomIds.length) {
      onShowToast('Không được chọn trùng cùng một phòng vật lý cho nhiều dòng.', 'error');
      return;
    }

    // Không cho chọn ngày quá khứ và không cho giảm số đêm.
    const checkInChanged = editNewCheckIn !== editTarget.booked_start_time.slice(0, 10);
    if (editTarget.booking_status !== 'checked_in' && checkInChanged && editNewCheckIn < todayVN()) {
      onShowToast('Ngày check-in không được ở quá khứ.', 'error');
      return;
    }
    if (!editNewCheckout || editNewCheckout <= editNewCheckIn) {
      onShowToast('Ngày check-out phải sau ngày check-in ít nhất 1 đêm.', 'error');
      return;
    }
    const oldNights = calcNights(editTarget.booked_start_time, editTarget.booked_end_time);
    const stayHours = STAY_TYPE_CONFIG[editTarget.booking_type as StayType] || STAY_TYPE_CONFIG.extended;
    const newNights = calcNights(`${editNewCheckIn}T${stayHours.checkIn}:00`, `${editNewCheckout}T${stayHours.checkOut}:00`);
    if (newNights < oldNights) {
      onShowToast(`Không được giảm số đêm (đơn gốc ${oldNights} đêm, đang chọn ${newNights} đêm).`, 'error');
      return;
    }

    const { roomCostDiff, servicesCost, total, addedServices } = calcEditTotals();
    const branchObj = branchesList.find(b => b.id === Number(editBranchId));
    const firstRow = editRooms[0];
    const firstRoomTypeObj = roomTypesList.find(rt => rt.id === Number(firstRow?.room_type_id));
    const isCheckedIn = editTarget.booking_status === 'checked_in';

    setEditSaving(true);
    try {
      const finalCharged = editIsFree ? 0 : total;
      await adminApi.editBookingDetails(editTarget.id, {
        new_branch_id: !isCheckedIn ? Number(editBranchId) : undefined,
        new_branch_name: !isCheckedIn ? branchObj?.name : undefined,
        new_room_type_id: Number(firstRow.room_type_id),
        new_room_type_name: firstRoomTypeObj?.name,
        new_room_id: firstRow.room_id,
        new_base_price: firstRoomTypeObj?.base_price,
        rooms: editRooms.map(r => ({
          booking_room_id: r.booking_room_id,
          room_type_id: r.room_type_id,
          room_id: r.room_id,
        })),
        new_check_in: !isCheckedIn ? editNewCheckIn : undefined,
        new_check_out: editNewCheckout,
        added_services: addedServices,
        extra_room_amount: roomCostDiff,
        extra_services_amount: servicesCost,
        final_charged_amount: finalCharged,
        is_free: editIsFree,
        fee_option: editFeeOption,
        reason: editReason.trim(),
      }, currentUser.role);

      onShowToast(`Đã lưu chỉnh sửa đơn ${editTarget.booking_code}! Chênh lệch tiền đã được ghi nhận xử lý lúc check-out.`, 'success');
      setShowEditModal(false);
      setEditTarget(null);
      await fetchBookings();
    } catch (err: any) {
      onShowToast(err?.message || 'Lỗi khi lưu chỉnh sửa.', 'error');
    } finally {
      setEditSaving(false);
    }
  };

  // ============================================================
  // WIZARD LOGIC
  // ============================================================
  const openWizard = (draft?:CounterDraft) => {
    setWizardStep(1);
    setWBranchId(draft?.branch ?? (currentUser.role !== 'admin' ? currentUser.branchId || 1 : selectedBranchId || 1));
    setWRoomTypeId(draft?.room.room_type_id ?? 0);
    setWRoomSelections([{ room_type_id: draft?.room.room_type_id ?? 0, num_rooms: 1 }]);
    setWStayType(draft?.kind ?? 'extended');
    setWCheckIn(draft?.from ?? todayVN());
    setWCheckoutTime(draft?.checkoutTime ?? '');
    setWCheckOut(draft?.to ?? addDaysBangkok(1));
    setWNumRooms(1);
    setWAdults(draft?.adults ?? 1);
    setWChildren(draft?.children ?? 0);
    setWQuote(null);
    setWStep1Error('');
    setWVoucherCode('');
    setWAppliedVoucher(null);
    setWVoucherError('');
    setWVoucherLoading(false);
    setWGuestName('');
    setWGuestPhone('');
    setWGuestEmail('');
    setWGuestCCCD('');
    setWGuestDob('');
    setWStep2Error('');
    setWCompanions([]);
    setWSelectedRoomIds([draft?.room.room_id ?? null]);
    setWCollectedAmount('');
    setWStep3Error('');
    setWCreatedBooking(null);
    setShowWizard(true);
  };

  const [showCounter,setShowCounter] = useState(false);

  // Auto-resize companion array when guest count changes
  useEffect(() => {
    const count = Math.max(0, wAdults + wChildren - 1);
    setWCompanions(prev => {
      const next = [...prev];
      while (next.length < count) {
        const idx = next.length;
        next.push({ name: '', phone: '', cccd: '', type: idx < wAdults - 1 ? 'adult' : 'child', nationality: 'Việt Nam' });
      }
      while (next.length > count) next.pop();
      return next;
    });
  }, [wAdults, wChildren]);

  // Filtered room types by branch
  const filteredRoomTypes = useMemo(
    () => roomTypesList.filter(rt =>
      (!wBranchId || rt.apartment_id === Number(wBranchId))
      // Chỉ hiện loại phòng thực sự đặt được: đang hoạt động, có giá và có phòng.
      && rt.is_active !== false
      && Number(rt.base_price) > 0
      && Number(rt.total_rooms ?? 0) > 0
    ),
    [roomTypesList, wBranchId]
  );

  const counterEnd = wCheckOut+'T'+wCheckoutTime;
  const counterStart = wCheckIn+'T'+STAY_TYPE_CONFIG[wStayType].checkIn;
  const checkoutIssue = () => {
    const end = counterCheckout(counterEnd);
    if(!end) return 'Vui lòng nhập đủ ngày và giờ check-out.';
    if(+end<=Date.now() || counterEnd<=counterStart) return 'Giờ trả phòng phải sau giờ nhận phòng và thời điểm hiện tại.';
    return '';
  };
  useEffect(()=>{
    setWAvailableIds([]);
    if(!showWizard||!wBranchId||!wCheckIn||checkoutIssue())return;
    let live=true;
    api.post('/admin/branches/'+wBranchId+'/front-desk/offers',
      {kind:wStayType,from:wCheckIn,to:wStayType==='daily'?wCheckIn:wCheckOut,check_out:counterEnd,adults:1,children:0})
      .then(({data})=>{if(live)setWAvailableIds(data.map((r:any)=>r.room_id));})
      .catch(()=>{if(live)setWAvailableIds([]);});
    return ()=>{live=false;};
  },[showWizard,wBranchId,wStayType,wCheckIn,wCheckOut,counterEnd]);
  const getAvailableRoomsByType = useCallback((roomTypeId: number) =>
    realRooms.filter(r => r.room_type_id===roomTypeId && wAvailableIds.includes(r.room_id)),[realRooms,wAvailableIds]);
  const availableRooms = useMemo(()=>getAvailableRoomsByType(wRoomTypeId),[getAvailableRoomsByType,wRoomTypeId]);

  // Danh sách các slot phòng phẳng theo thứ tự wRoomSelections
  const wRoomSlots = useMemo(() => {
    const slots: Array<{ room_type_id: number; room_type_name: string }> = [];
    for (const sel of wRoomSelections) {
      if (!sel.room_type_id) continue;
      const rt = roomTypesList.find(x => x.id === sel.room_type_id);
      const count = Math.max(1, Number(sel.num_rooms || 1));
      for (let i = 0; i < count; i++) {
        slots.push({
          room_type_id: sel.room_type_id,
          room_type_name: rt?.name || `Loại phòng #${sel.room_type_id}`,
        });
      }
    }
    return slots;
  }, [wRoomSelections, roomTypesList]);

  // Đồng bộ wRoomTypeId & wNumRooms theo wRoomSelections
  useEffect(() => {
    const firstType = wRoomSelections[0]?.room_type_id || 0;
    const total = wRoomSelections.reduce((sum, s) => sum + Math.max(1, Number(s.num_rooms || 1)), 0);
    setWRoomTypeId(firstType);
    setWNumRooms(Math.max(1, total));
  }, [wRoomSelections]);

  // Count of available rooms for validation
  const availableRoomCount = useMemo(() => availableRooms.length, [availableRooms]);

  // Selected room type info
  const selectedRoomType = useMemo(
    () => roomTypesList.find(rt => rt.id === wRoomTypeId),
    [roomTypesList, wRoomTypeId]
  );

  // Calculate quote locally across all selected room types
  const calcQuote = useCallback(() => {
    const validSelections = wRoomSelections.filter(s => s.room_type_id > 0);
    if (validSelections.length === 0) return null;
    const cfg = STAY_TYPE_CONFIG[wStayType];
    if (!counterCheckout(counterEnd) || counterEnd<=counterStart) return null;
    const nights = calcNights(counterStart+':00+07:00', counterEnd+':00+07:00');
    let total = 0;
    let totalRooms = 0;
    let totalMaxOccupancy = 0;
    const breakdown: Array<{ room_type_name: string; base_price: number; num_rooms: number; subtotal: number }> = [];

    for (const sel of validSelections) {
      const rt = roomTypesList.find(x => x.id === sel.room_type_id);
      if (!rt) continue;
      const qty = Math.max(1, Number(sel.num_rooms || 1));
      const sub = Math.round(rt.base_price * cfg.multiplier * qty * nights);
      total += sub;
      totalRooms += qty;
      totalMaxOccupancy += (rt.max_occupancy || 2) * qty;
      breakdown.push({
        room_type_name: rt.name,
        base_price: rt.base_price,
        num_rooms: qty,
        subtotal: sub,
      });
    }
    if (breakdown.length === 0) return null;
    return {
      base_price: breakdown[0].base_price,
      multiplier: cfg.multiplier,
      nights,
      num_rooms: totalRooms,
      total_amount: total,
      max_occupancy: totalMaxOccupancy,
      room_type_name: breakdown.map(b => `${b.num_rooms}× ${b.room_type_name}`).join(', '),
      breakdown,
    };
  }, [wRoomSelections, roomTypesList, wStayType, counterStart, counterEnd]);

  useEffect(() => {
    if (wRoomSelections.some(s => s.room_type_id > 0) && wCheckIn && wCheckOut) {
      setWQuote(calcQuote());
    } else {
      setWQuote(null);
    }
  }, [wRoomSelections, wStayType, wCheckIn, wCheckOut, calcQuote]);

  // Auto-fill checkout date based on stay type & check-in
  useEffect(() => {
    if (!wCheckIn) return;
    if (wStayType === 'daily') {
      setWCheckOut(wCheckIn); // same day
    } else {
      setWCheckOut(old => old > wCheckIn ? old : addDays(wCheckIn, 1));
    }
  }, [wStayType, wCheckIn]);

  // Sync wSelectedRoomIds length with wNumRooms
  useEffect(() => {
    setWSelectedRoomIds(prev => {
      const arr = [...prev];
      while (arr.length < wNumRooms) arr.push(null);
      return arr.slice(0, wNumRooms);
    });
  }, [wNumRooms]);

  // Validate Step 1
  const validateStep1 = (): string => {
    if (wRoomSelections.length === 0 || wRoomSelections.some(s => !s.room_type_id)) {
      return 'Vui lòng chọn đầy đủ loại phòng cho các dòng đã thêm.';
    }
    if (!wCheckIn) return 'Vui lòng chọn ngày check-in.';
    if (!wCheckOut) return 'Vui lòng chọn ngày check-out.';
    const issue=checkoutIssue();
    if(issue)return issue;
    if (wCheckIn < todayVN()) return 'Ngày check-in không được là ngày trong quá khứ.';
    if (wStayType !== 'daily' && new Date(wCheckOut) <= new Date(wCheckIn)) return 'Ngày check-out phải sau ngày check-in.';
    if (wAdults < 1) return 'Số người lớn tối thiểu là 1.';

    // Kiểm tra tồn trống cộng dồn theo từng loại phòng & tổng sức chứa
    const neededByType = new Map<number, number>();
    let maxTotalAdults = 0;
    for (const sel of wRoomSelections) {
      const qty = Math.max(1, Number(sel.num_rooms || 1));
      neededByType.set(sel.room_type_id, (neededByType.get(sel.room_type_id) || 0) + qty);
      const rt = roomTypesList.find(x => x.id === sel.room_type_id);
      if (rt) maxTotalAdults += (rt.max_occupancy || 2) * qty;
    }
    if (maxTotalAdults > 0 && wAdults > maxTotalAdults) {
      return `Số người lớn vượt tổng sức chứa tối đa của các phòng đã chọn (${maxTotalAdults} người).`;
    }
    for (const [rtId, needed] of neededByType.entries()) {
      const avail = getAvailableRoomsByType(rtId).length;
      const rtName = roomTypesList.find(x => x.id === rtId)?.name || `#${rtId}`;
      if (avail < needed) {
        return `Loại phòng "${rtName}" chỉ còn ${avail} phòng trống, không đủ ${needed} phòng yêu cầu.`;
      }
    }
    return '';
  };

  // Validate Step 2
  const validateStep2 = (): string => {
    if (!wGuestName.trim() || wGuestName.trim().length < 2) return 'Vui lòng nhập họ và tên (ít nhất 2 ký tự).';
    if (!wGuestPhone.trim()) return 'Vui lòng nhập số điện thoại.';
    if (!/^(0|\+84)(3|5|7|8|9)[0-9]{8}$/.test(wGuestPhone.replace(/[\s.-]/g, ''))) return 'Số điện thoại không hợp lệ.';
    if (wGuestEmail && !/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(wGuestEmail.trim())) return 'Email không hợp lệ.';
    if (!wGuestCCCD.trim()) return 'Vui lòng nhập số CCCD / Hộ chiếu.';
    if (!/^\d{9,12}$/.test(wGuestCCCD.replace(/\s/g, ''))) return 'Số CCCD phải có 9 đến 12 chữ số.';
    for (let i = 0; i < wCompanions.length; i++) {
      const comp = wCompanions[i];
      if (!comp.name.trim()) return `Vui lòng nhập họ tên người đi cùng #${i + 1}.`;
      if (comp.type === 'adult') {
        if (comp.cccd && !/^\d{9,12}$/.test(comp.cccd)) return 'CCCD người đi cùng phải có 9 đến 12 chữ số.';
        if (!comp.cccd || !comp.cccd.trim()) return `Vui lòng nhập số CCCD người đi cùng #${i + 1} (Người lớn).`;
      } else {
        if (!comp.date_of_birth || !comp.date_of_birth.trim()) return `Vui lòng chọn ngày sinh cho người đi cùng #${i + 1} (Trẻ em).`;
      }
    }
    return '';
  };

  const wFinalTotal = useMemo(() => {
    const base = Number(wQuote?.total_amount || 0);
    const discount = Number(wAppliedVoucher?.discount_amount || 0);
    return Math.max(0, base - discount);
  }, [wQuote, wAppliedVoucher]);

  const handleApplyWalkInVoucher = async () => {
    const code = wVoucherCode.trim().toUpperCase();
    if (!code) {
      setWVoucherError('Vui lòng nhập mã giảm giá.');
      return;
    }
    if (!wQuote?.total_amount) return;
    setWVoucherLoading(true);
    setWVoucherError('');
    try {
      const res = await adminService.previewBookingVoucher(code, wQuote.total_amount, currentUser.role);
      setWAppliedVoucher({
        code: res.code,
        title: res.title,
        discount_amount: Number(res.discount_amount || 0),
      });
      setWVoucherCode(res.code);
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Mã giảm giá không hợp lệ.';
      setWAppliedVoucher(null);
      setWVoucherError(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setWVoucherLoading(false);
    }
  };

  const handleRemoveWalkInVoucher = () => {
    setWAppliedVoucher(null);
    setWVoucherCode('');
    setWVoucherError('');
  };

  // Validate Step 3 - amount match
  const isAmountMatched = useMemo(() => {
    if (!wQuote || !wCollectedAmount) return false;
    const entered = parseInt(wCollectedAmount.replace(/[^\d]/g, ''), 10);
    return entered === wFinalTotal;
  }, [wQuote, wCollectedAmount, wFinalTotal]);

  const validateStep3 = (): string => {
    for (let i = 0; i < wNumRooms; i++) {
      if (!wSelectedRoomIds[i]) return `Vui lòng chọn phòng cụ thể cho phòng số ${i + 1}.`;
    }
    if (!isAmountMatched) return 'Số tiền thu chưa khớp với tổng tiền cần thu.';
    return '';
  };

  const handleWizardNext = async () => {
    if (wizardStep === 1) {
      const err = validateStep1();
      if (err) { setWStep1Error(err); return; }
      setWStep1Error('');
      setWizardStep(2);
    } else if (wizardStep === 2) {
      const err = validateStep2();
      if (err) { setWStep2Error(err); return; }
      setWStep2Error('');
      setWizardStep(3);
    } else if (wizardStep === 3) {
      const err = checkoutIssue() || validateStep3();
      if (err) { setWStep3Error(err); return; }
      setWStep3Error('');
      await handleWizardSubmit();
    }
  };

  const handleWizardSubmit = async () => {
    if (wizardSubmitting.current) return;
    wizardSubmitting.current = true;
    setWizardLoading(true);
    let booking = wCreatedBooking;
    try {
      booking ??= await adminService.manualHoldBooking({
        apartment_id: wBranchId,
        room_type_id: wRoomTypeId,
        room_selections: wRoomSelections.filter(s => s.room_type_id > 0),
        booking_type: wStayType,
        check_in: wCheckIn,
        check_out: counterEnd,
        adults: wAdults,
        children: wChildren,
        num_rooms: wNumRooms,
        guest_name: wGuestName.trim(),
        guest_phone: wGuestPhone.trim(),
        guest_email: wGuestEmail.trim(),
        guest_cccd: wGuestCCCD.trim(),
        guest_dob: wGuestDob || undefined,
        companions: wCompanions,
        room_ids: wSelectedRoomIds.filter(Boolean) as number[],
        voucher_code: wAppliedVoucher?.code || undefined,
        paid_amount: wFinalTotal,
      }, currentUser.role);

      const bookingId = Number(booking?.booking_id ?? booking?.id);
      if (!Number.isInteger(bookingId) || bookingId < 1) throw new Error('Không nhận được mã đơn giữ chỗ.');
      setWCreatedBooking(booking);
      const payment = await adminService.recordCounterPayment(bookingId, {
        amount: wFinalTotal,
        payment_method: 'counter_cash',
        note: wAppliedVoucher ? `Thu tại quầy (Mã ${wAppliedVoucher.code})` : 'Thu tại quầy',
        room_ids: wSelectedRoomIds.filter(Boolean) as number[],
      }, currentUser.role);

      setWCreatedBooking({ ...booking, booking_status: payment.status });
      setWizardStep(4); // Bước kết quả
      onShowToast(`Đã tạo đơn ${booking.booking_code || ''} thành công!`, 'success');
      await fetchBookings();
    } catch (err: any) {
      const message = err?.response?.data?.message ?? err?.message;
      const details = Array.isArray(message) ? message.join(', ') : message || 'Vui lòng thử lại.';
      setWStep3Error(booking?.booking_code ? `Đơn ${booking.booking_code} đã được tạo. Bấm xác nhận để thử lại khoản thu. ${details}` : details);
    } finally {
      wizardSubmitting.current = false;
      setWizardLoading(false);
    }
  };

  // ============================================================
  // RENDER HELPERS
  // ============================================================

  const renderTabBadge = (tab: BookingTab) => {
    const count = tab === 'maintenance_pending' ? totalCount : tab === 'all'
      ? bookings.length
      : tab === 'cancelled'
        ? bookings.filter(b => ['cancelled', 'expired'].includes(b.booking_status)).length
        : bookings.filter(b => b.booking_status === TAB_CONFIG[tab].statusFilter).length;
    if (activeTab !== tab) return null;
    return <span className="ml-1.5 bg-orange-100 text-orange-900 text-[10px] px-1.5 py-0.5 rounded-full">{count}</span>;
  };

  const renderBookingRow = (b: any) => {
    const countdown = formatCountdown(b.hold_expires_at);
    const rooms = b.booking_rooms || b.rooms || [];
    const cases: {room_id:number;room_number:string;reason:string;start_date:string;end_date:string|null}[]=b.maintenance_cases||[];
    const pending=cases.length>0;
    const hasConcreteRoom = rooms.some((r: any) => r.room_id);
    const hourlyUnsettled = b.booking_type==='hourly' && b.booking_status==='checked_in';
    const totalPaid = b.booking_type==='hourly' ? Number(b.total_price||0) :
      b.paid_amount || b.total_amount || rooms.reduce((acc: number, r: any) => acc + (r.base_price || 0), 0);

    return (
      <TableRow key={b.id}>
        {/* Mã đơn */}
        <td className="py-2.5 px-3.5">
          <div className="font-mono text-xs font-bold text-[#B4532A]">{b.booking_code}</div>
          <div className="text-[11px] text-[#78716C]">{getStayTypeLabel(b.booking_type)}</div>
        </td>

        {/* Khách hàng */}
        <td className="py-2.5 px-3.5">
          <div className="text-xs font-medium text-[#1C1917]">{b.customer_name || '—'}</div>
          <div className="text-[11px] text-[#78716C]">{b.customer_phone || b.customer_email || ''}</div>
        </td>

        {/* Phòng */}
        <td className="py-2.5 px-3.5">
          {rooms.length === 0 ? (
            <span className="text-[11px] text-[#78716C]">—</span>
          ) : rooms.map((r: any, i: number) => (
            <div key={i} className="text-xs">
              <span className="font-medium text-[#44403C]">{r.room_type_name}</span>
              {r.room_number && <span className="ml-1 font-mono text-[#B4532A]">({r.room_number})</span>}
              {!r.room_id && b.booking_status === 'pending_payment' && (
                <span className="ml-1 text-[10px] text-[#78716C] italic">chưa gán</span>
              )}
            </div>
          ))}
        </td>

        {/* Ngày */}
        <td className="py-2.5 px-3.5 text-xs text-[#44403C]">
          <div>{formatDate(b.booked_start_time)}</div>
          <div className="text-[11px] text-[#78716C]">{(hourlyUnsettled ? 'Dự kiến trả ' : '→ ')+formatDateTime(b.check_out_actual||b.booked_end_time)}</div>
        </td>

        {/* Tiền */}
        <td className="py-2.5 px-3.5 text-right">
          <div className="font-mono text-xs font-bold text-[#1C1917]">{hourlyUnsettled ? 'Tính khi trả phòng' : formatMoney(totalPaid)}</div>
          {b.refund_amount && (
            <div className="text-[10px] text-[#B4532A]">Hoàn: {formatMoney(b.refund_amount)}</div>
          )}
        </td>

        {/* Trạng thái */}
        <td className="py-2.5 px-3.5">
           {pending ? <div className="text-xs text-amber-900">
            <b className="inline-block rounded-md bg-amber-100 px-2 py-1">Chờ xử lý</b>
            <p>Đã báo CSKH · Bảo trì</p>
            {cases.map(c=><p key={c.room_id}>Phòng {c.room_number} · {c.start_date} – {c.end_date || 'Đến khi mở lại'} · {c.reason}</p>)}
            {b.booking_status==='checked_in'&&<b>Khách đang lưu trú</b>}
          </div> : getBookingStatusBadge(b.booking_status)}{b.booking_status === 'checked_in' && Date.parse(b.booked_end_time) < Date.now() && <p className="text-xs font-semibold text-red-700">Quá giờ · Xác minh khách đã rời phòng trước khi trả</p>}
          {b.booking_status === 'pending_payment' && (
            <div className={`text-[10px] mt-0.5 font-mono ${countdown.urgent ? 'text-[#DC2626] font-bold animate-pulse' : 'text-[#78716C]'}`}>
              ⏱ {countdown.text}
            </div>
          )}
        </td>

        {/* Thao tác */}
        <td className="py-2.5 px-3.5">
          <div className="flex flex-wrap items-center gap-1">
            {operate && pending && <>
              {['confirmed','checked_in'].includes(b.booking_status) && cases.map(c=>{
                const line=rooms.find((r:any)=>r.room_id===c.room_id);
                return line && <Button key={c.room_id} variant="secondary" size="sm" onClick={()=>setMove({bookingId:b.id,line})}>Đổi phòng {c.room_number}</Button>
              })}
              {b.booking_status!=='checked_in' && (
                <Button variant="outline" size="sm" onClick={()=>setCareRefund({id:b.id,code:b.booking_code})}>Xử lý hoàn tiền</Button>)}
            </>}
            {/* Xem chi tiết */}
            <Button
              variant="outline" size="sm"
              icon={<IconEye className="w-3.5 h-3.5" />}
              onClick={async () => {
                let target = b;
                try {
                  const detail = await adminService.getBookingDetail(b.id, currentUser.role);
                  if (detail) target = detail;
                } catch {
                  onShowToast('Không tải được chi tiết đơn. Vui lòng thử lại.', 'error');
                  return;
                }
                setSelectedBooking({...target,maintenance_cases:cases});
                const expectedCount = Math.max(1, Number(target.adults || 1) + Number(target.children || 0));
                const rawGuests = Array.isArray(target.guests) ? target.guests : [];
                const mapped = rawGuests.map((g: any) => ({
                  id: g.id,
                  full_name: String(g.full_name || g.name || ''),
                  date_of_birth: g.date_of_birth ? String(g.date_of_birth).slice(0, 10) : '',
                  doc_number: String(g.doc_number || ''),
                  doc_type: g.doc_type,
                  birth_cert_verified: Boolean(g.birth_cert_verified),
                  id_status: g.id_status,
                }));
                while (mapped.length < expectedCount) {
                  mapped.push({ full_name: '', date_of_birth: '', doc_number: '' });
                }
                setDetailGuests(mapped);
                setDetailGuestsDirty(false);
                setShowDetailDrawer(true);
              }}
            >
              {operate ? 'Chi tiết' : 'Xem'}
            </Button>

            {/* Tab: Chưa thanh toán — Hủy */}
            {b.booking_status === 'pending_payment' && operate && (
              <>
                <Button
                  variant="danger" size="sm"
                  icon={<IconX className="w-3.5 h-3.5" />}
                  onClick={() => { setCancelPendingTarget(b); setCancelPendingReason(''); setShowCancelPendingConfirm(true); }}
                >
                  Hủy
                </Button>
              </>
            )}

            {/* Sửa đơn cho các đơn chưa hoàn tất; vô hiệu hóa khi đã hoàn tất (checked_out) */}
            {operate && b.booking_type!=='hourly' && ['pending_payment', 'confirmed', 'checked_in', 'checked_out'].includes(b.booking_status) && (
              <Button
                variant="outline" size="sm"
                icon={<IconEdit className="w-3.5 h-3.5" />}
                disabled={b.booking_status === 'checked_out'}
                title={b.booking_status === 'checked_out' ? 'Đơn đã hoàn tất không thể chỉnh sửa' : 'Chỉnh sửa đơn'}
                onClick={() => openEditModal(b)}
              >
                Sửa đơn
              </Button>
            )}

            {/* Tab: Đang lưu trú — Check-out (Quyết toán & Đền bù) */}
            {operate && b.booking_status === 'checked_in' && (
              <Button
                variant="secondary" size="sm"
                icon={<IconCheck className="w-3.5 h-3.5" />}
                onClick={() => void openCheckoutModal(b)}
                className="!text-[#9C5B14] !bg-[#FDF7EE] !border-[#F7DCB4] hover:!bg-[#FBEFD9]"
              >
                Check-out
              </Button>
            )}

          </div>
        </td>
      </TableRow>
    );
  };

  // ============================================================
  // WIZARD STEPS RENDER
  // ============================================================
  const renderWizardStep1 = () => (
    <div className="space-y-4">
      <div className="text-xs font-semibold text-[#44403C] uppercase tracking-wide mb-1">Bước 1/3 — Chọn phòng & Ngày & Số người</div>

      {/* Chi nhánh */}
      <div>
        <label className="block text-xs font-medium text-[#44403C] mb-1">Chi nhánh *</label>
        <select className="w-full border border-[#E5E0D8] rounded-[6px] px-3 py-2 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
          value={wBranchId} onChange={e => {
            setWBranchId(Number(e.target.value));
            setWRoomSelections([{ room_type_id: 0, num_rooms: 1 }]);
          }}
          disabled={currentUser.role !== 'admin'}>
          {branchesList.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </div>

      {/* Chọn nhiều loại phòng & số lượng */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="block text-xs font-medium text-[#44403C]">Loại phòng & số lượng *</label>
          <button
            type="button"
            onClick={() => setWRoomSelections(prev => [...prev, { room_type_id: 0, num_rooms: 1 }])}
            className="text-[11px] font-medium text-[#B4532A] hover:underline cursor-pointer"
          >
            + Thêm loại phòng khác
          </button>
        </div>
        {wRoomSelections.map((sel, idx) => {
          const avail = sel.room_type_id > 0 ? getAvailableRoomsByType(sel.room_type_id).length : 0;
          return (
            <div key={idx} className="flex items-start gap-2">
              <div className="flex-1">
                <select
                  className="w-full border border-[#E5E0D8] rounded-[6px] px-3 py-2 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
                  value={sel.room_type_id}
                  onChange={e => {
                    const nextTypeId = Number(e.target.value);
                    setWRoomSelections(prev => prev.map((row, rIdx) => rIdx === idx ? { ...row, room_type_id: nextTypeId } : row));
                  }}
                >
                  <option value={0}>-- Chọn loại phòng --</option>
                  {filteredRoomTypes.map(rt => (
                    <option key={rt.id} value={rt.id}>{rt.name} — {formatMoney(rt.base_price)}/đêm (tối đa {rt.max_occupancy} người)</option>
                  ))}
                </select>
                {sel.room_type_id > 0 && (
                  <div className="text-[10px] text-[#78716C] mt-0.5">Còn {avail} phòng trống</div>
                )}
              </div>
              <div className="w-24">
                <input
                  type="number"
                  min={1}
                  max={10}
                  title="Số phòng"
                  className="w-full border border-[#E5E0D8] rounded-[6px] px-2.5 py-2 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
                  value={sel.num_rooms}
                  onChange={e => {
                    const val = Math.max(1, Math.min(10, Number(e.target.value) || 1));
                    setWRoomSelections(prev => prev.map((row, rIdx) => rIdx === idx ? { ...row, num_rooms: val } : row));
                  }}
                />
                <div className="text-[10px] text-[#78716C] mt-0.5 text-center">phòng</div>
              </div>
              {wRoomSelections.length > 1 && (
                <button
                  type="button"
                  onClick={() => setWRoomSelections(prev => prev.filter((_, rIdx) => rIdx !== idx))}
                  className="mt-1.5 text-xs text-[#DC2626] hover:bg-[#FDF2F2] px-2 py-1 rounded cursor-pointer"
                  title="Xóa dòng loại phòng"
                >
                  ✕
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Loại lưu trú */}
      <div>
        <label className="block text-xs font-medium text-[#44403C] mb-1">Loại lưu trú *</label>
        <div className="grid grid-cols-3 gap-2">
          {(Object.entries(STAY_TYPE_CONFIG) as [StayType, typeof STAY_TYPE_CONFIG[StayType]][]).map(([key, cfg]) => (
            <button
              key={key}
              onClick={() => {if(key!==wStayType)setWCheckoutTime('');setWStayType(key);}}
              className={`p-2.5 rounded-[6px] border text-left transition-all ${
                wStayType === key
                  ? 'border-[#B4532A] bg-[#FDF7EE] text-[#B4532A]'
                  : 'border-[#E5E0D8] bg-white text-[#44403C] hover:border-[#B4532A]/40'
              }`}
            >
              <div className="font-semibold text-xs">{cfg.label}</div>
              <div className="text-[10px] mt-0.5 opacity-75">Nhận từ {cfg.checkIn}</div>
              <div className="text-[10px] mt-0.5 font-mono font-bold">{cfg.multiplier === 1 ? '100%' : '70%'} giá</div>
            </button>
          ))}
        </div>
      </div>

      {/* Ngày */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-[#44403C] mb-1">Ngày check-in *</label>
          <DateInput className="w-full border border-[#E5E0D8] rounded-[6px] px-3 py-2 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
            value={wCheckIn} min={todayVN()}
            onValueChange={dateValue => setWCheckIn(dateValue)} />
          <div className="text-[10px] text-[#78716C] mt-0.5">Check-in: {STAY_TYPE_CONFIG[wStayType].checkIn}</div>
        </div>
        <div>
          <label className="block text-xs font-medium text-[#44403C] mb-1">Ngày check-out *</label>
          <DateInput className="w-full border border-[#E5E0D8] rounded-[6px] px-3 py-2 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
            value={wCheckOut} min={wCheckIn}
            onValueChange={dateValue => setWCheckOut(dateValue)}
            readOnly={wStayType === 'daily'} />
          <label className="mt-2 block text-xs font-medium text-[#44403C]">Giờ check-out * (giờ Việt Nam)
            <input type="time" required value={wCheckoutTime} onChange={e=>{setWCheckoutTime(e.target.value);setWStep1Error('');}}
              className="mt-1 w-full rounded-md border border-[#E5E0D8] bg-white px-3 py-2"/>
          </label>
          {wCheckoutTime && checkoutIssue() && <p className="text-xs text-red-700">{checkoutIssue()}</p>}
        </div>
      </div>

      {/* Số người & Tổng số phòng */}
      <div className="grid grid-cols-3 gap-3">
        <div>
          <label className="block text-xs font-medium text-[#44403C] mb-1">Tổng số phòng</label>
          <input type="text" readOnly className="w-full border border-[#E5E0D8] rounded-[6px] px-3 py-2 text-xs bg-[#F4F2EE] text-[#44403C] font-semibold"
            value={`${wNumRooms} phòng`} />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#44403C] mb-1">Người lớn (≥ 15 tuổi) *</label>
          <input type="number" min={1} className="w-full border border-[#E5E0D8] rounded-[6px] px-3 py-2 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
            value={wAdults} onChange={e => setWAdults(Math.max(1, Number(e.target.value)))} />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#44403C] mb-1">Trẻ em (dưới 15 tuổi)</label>
          <input type="number" min={0} className="w-full border border-[#E5E0D8] rounded-[6px] px-3 py-2 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
            value={wChildren} onChange={e => setWChildren(Math.max(0, Number(e.target.value)))} />
        </div>
      </div>

      {/* Tổng tiền */}
      {wQuote && (
        <div className="bg-[#FDF7EE] border border-[#F7DCB4] rounded-[6px] p-3 space-y-1">
          {(wQuote.breakdown || []).map((b: any, idx: number) => (
            <div key={idx} className="text-xs text-[#78716C] flex justify-between">
              <span>{b.num_rooms}× {b.room_type_name} ({formatMoney(b.base_price)} × {Math.round(wQuote.multiplier * 100)}% × {wQuote.nights} đêm)</span>
              <span className="font-mono font-medium text-[#44403C]">{formatMoney(b.subtotal)}</span>
            </div>
          ))}
          <div className="font-mono text-lg font-bold text-[#B4532A] pt-1 border-t border-dashed border-[#F7DCB4]">
            💰 {formatMoney(wQuote.total_amount)}
          </div>
        </div>
      )}

      {wStep1Error && (
        <div className="text-xs text-[#DC2626] bg-[#FDF2F2] border border-[#FECACA] rounded-[6px] px-3 py-2">
          ⚠️ {wStep1Error}
        </div>
      )}
    </div>
  );

  const renderWizardStep2 = () => (
    <div className="space-y-4">
      <div className="text-xs font-semibold text-[#44403C] uppercase tracking-wide mb-1">Bước 2/3 — Thông tin người ở</div>

      <div>
        <label className="block text-xs font-medium text-[#44403C] mb-1">Họ và tên *</label>
        <input className="w-full border border-[#E5E0D8] rounded-[6px] px-3 py-2 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
          value={wGuestName} onChange={e => setWGuestName(e.target.value)}
          placeholder="Nguyễn Văn A" />
      </div>

      <div>
        <label className="block text-xs font-medium text-[#44403C] mb-1">Số điện thoại *</label>
        <input type="tel" className="w-full border border-[#E5E0D8] rounded-[6px] px-3 py-2 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
          value={wGuestPhone} onChange={e => setWGuestPhone(e.target.value)}
          placeholder="0901234567" />
      </div>

      <div>
        <label className="block text-xs font-medium text-[#44403C] mb-1">Email</label>
        <input type="email" className="w-full border border-[#E5E0D8] rounded-[6px] px-3 py-2 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
          value={wGuestEmail} onChange={e => setWGuestEmail(e.target.value)}
          placeholder="email@example.com (không bắt buộc)" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-[#44403C] mb-1">Số CCCD / Hộ chiếu *</label>
          <input className="w-full border border-[#E5E0D8] rounded-[6px] px-3 py-2 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A] font-mono tracking-widest"
            value={wGuestCCCD} onChange={e => setWGuestCCCD(e.target.value.replace(/\D/g, ''))}
            placeholder="079xxxxxxxxx" maxLength={12} />
          <div className="text-[10px] text-[#78716C] mt-0.5">9 đến 12 chữ số</div>
        </div>
        <div>
          <label className="block text-xs font-medium text-[#44403C] mb-1">Ngày sinh</label>
          <DateInput
            max={todayVN()}
            className="w-full border border-[#E5E0D8] rounded-[6px] px-3 py-2 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
            value={wGuestDob}
            onValueChange={dateValue => setWGuestDob(dateValue)}
          />
          <div className="text-[10px] text-[#78716C] mt-0.5">Lưu sẵn cho bước Check-in</div>
        </div>
      </div>

      {/* Người đi cùng */}
      {wCompanions.length > 0 && (
        <div className="border-t border-[#E5E0D8] pt-4 space-y-4">
          <div className="text-xs font-semibold text-[#44403C] uppercase tracking-wide">
            Thông tin người đi cùng ({wCompanions.length} người)
          </div>
          {wCompanions.map((comp, idx) => (
            <div key={idx} className="bg-[#F9F7F5] border border-[#E5E0D8] rounded-[6px] p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#B4532A]">
                  Người đi cùng #{idx + 1} — {comp.type === 'adult' ? 'Người lớn' : 'Trẻ em'}
                </span>
                <span className="text-[10px] text-[#78716C]">
                  {comp.type === 'adult' ? 'Yêu cầu CCCD' : 'Chỉ cần Họ tên & Ngày sinh'}
                </span>
              </div>

              {comp.type === 'child' ? (
                /* Trẻ em: Chỉ cần điền Tên và Ngày sinh */
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs text-[#44403C] mb-0.5">Họ và tên bé *</label>
                    <input
                      className="w-full border border-[#E5E0D8] rounded-[6px] px-3 py-1.5 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
                      value={comp.name}
                      placeholder="Bé Nguyễn Văn B"
                      onChange={e => setWCompanions(prev => prev.map((c, i) => i === idx ? { ...c, name: e.target.value } : c))}
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#44403C] mb-0.5">Ngày sinh bé *</label>
                    <DateInput
                      max={todayVN()}
                      className="w-full border border-[#E5E0D8] rounded-[6px] px-3 py-1.5 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
                      value={comp.date_of_birth || ''}
                      onValueChange={dateValue => setWCompanions(prev => prev.map((c, i) => i === idx ? { ...c, date_of_birth: dateValue } : c))}
                    />
                  </div>
                </div>
              ) : (
                /* Người lớn: Họ tên, SĐT, CCCD, Quốc tịch */
                <>
                  <div>
                    <label className="block text-xs text-[#44403C] mb-0.5">Họ và tên *</label>
                    <input
                      className="w-full border border-[#E5E0D8] rounded-[6px] px-3 py-1.5 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
                      value={comp.name}
                      placeholder="Nguyễn Văn B"
                      onChange={e => setWCompanions(prev => prev.map((c, i) => i === idx ? { ...c, name: e.target.value } : c))}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs text-[#44403C] mb-0.5">Số điện thoại</label>
                      <input
                        type="tel"
                        className="w-full border border-[#E5E0D8] rounded-[6px] px-3 py-1.5 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
                        value={comp.phone || ''}
                        placeholder="0901234567"
                        onChange={e => setWCompanions(prev => prev.map((c, i) => i === idx ? { ...c, phone: e.target.value } : c))}
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#44403C] mb-0.5">Số CCCD / Hộ chiếu *</label>
                      <input
                        className="w-full border border-[#E5E0D8] rounded-[6px] px-3 py-1.5 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A] font-mono tracking-widest"
                        value={comp.cccd || ''}
                        placeholder="079xxxxxxxxx"
                        maxLength={12}
                        onChange={e => setWCompanions(prev => prev.map((c, i) => i === idx ? { ...c, cccd: e.target.value.replace(/\D/g, '') } : c))}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs text-[#44403C] mb-0.5">Quốc tịch</label>
                    <select
                      className="w-full border border-[#E5E0D8] rounded-[6px] px-3 py-1.5 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
                      value={comp.nationality || 'Việt Nam'}
                      onChange={e => setWCompanions(prev => prev.map((c, i) => i === idx ? { ...c, nationality: e.target.value } : c))}
                    >
                      <option value="Việt Nam">Việt Nam</option>
                      <option value="Nước ngoài">Nước ngoài</option>
                    </select>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      {wStep2Error && (
        <div className="text-xs text-[#DC2626] bg-[#FDF2F2] border border-[#FECACA] rounded-[6px] px-3 py-2">
          ⚠️ {wStep2Error}
        </div>
      )}
    </div>
  );

  const renderWizardStep3 = () => (
    <div className="space-y-4">
      <div className="text-xs font-semibold text-[#44403C] uppercase tracking-wide mb-1">Bước 3/3 — Gán phòng & Thu tiền</div>

      {/* Tóm tắt */}
      <div className="bg-[#F4F2EE] rounded-[6px] p-3 text-xs space-y-1">
        <div><span className="text-[#78716C]">Loại phòng:</span> <span className="font-medium">{wQuote?.room_type_name || selectedRoomType?.name}</span></div>
        <div><span className="text-[#78716C]">Lưu trú:</span> <span className="font-medium">{STAY_TYPE_CONFIG[wStayType].label}</span></div>
        <div><span className="text-[#78716C]">Ngày:</span> <span className="font-medium">{formatDate(wCheckIn)} {STAY_TYPE_CONFIG[wStayType].checkIn} → {formatDate(wCheckOut)} {wCheckoutTime}</span></div>
        <div><span className="text-[#78716C]">Số phòng:</span> <span className="font-medium">{wNumRooms}</span> | <span className="text-[#78716C]">Người lớn:</span> <span className="font-medium">{wAdults}</span> | <span className="text-[#78716C]">Trẻ em:</span> <span className="font-medium">{wChildren}</span></div>
        <div><span className="text-[#78716C]">Khách:</span> <span className="font-medium">{wGuestName}</span> — <span className="font-mono">{wGuestCCCD}</span>{wGuestDob ? ` (${formatDate(wGuestDob)})` : ''}</div>
      </div>

      {/* Chọn phòng cụ thể theo từng loại phòng */}
      <div>
        <label className="block text-xs font-medium text-[#44403C] mb-2">Chọn phòng cụ thể *</label>
        {wRoomSlots.map((slot, i) => {
          const candidates = getAvailableRoomsByType(slot.room_type_id);
          return (
            <div key={i} className="mb-2">
              <label className="block text-[11px] text-[#78716C] mb-1">
                Phòng {i + 1} — <span className="font-medium text-[#44403C]">{slot.room_type_name}</span>
              </label>
              <select
                className="w-full border border-[#E5E0D8] rounded-[6px] px-3 py-2 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
                value={wSelectedRoomIds[i] || ''}
                onChange={e => {
                  const newIds = [...wSelectedRoomIds];
                  newIds[i] = Number(e.target.value) || null;
                  setWSelectedRoomIds(newIds);
                }}
              >
                <option value="">-- Chọn phòng --</option>
                {candidates
                  .filter(r => !wSelectedRoomIds.some((id, idx) => id === r.room_id && idx !== i))
                  .map(r => (
                    <option key={r.room_id} value={r.room_id}>{r.room_number} — {r.apartment_name}</option>
                  ))}
              </select>
            </div>
          );
        })}
      </div>

      {/* Mã giảm giá (tùy chọn) */}
      <div className="border border-[#E5E0D8] rounded-[6px] p-3 space-y-2">
        <div className="text-xs font-medium text-[#44403C]">Mã giảm giá (nếu có)</div>
        <div className="flex gap-2">
          <input
            type="text"
            value={wVoucherCode}
            onChange={(e) => {
              setWVoucherCode(e.target.value.toUpperCase());
              if (wVoucherError) setWVoucherError('');
            }}
            disabled={Boolean(wAppliedVoucher) || wVoucherLoading}
            placeholder="Nhập mã voucher..."
            className="flex-1 border border-[#E5E0D8] rounded-[6px] px-3 py-1.5 text-xs font-mono uppercase bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A] disabled:bg-[#F4F2EE]"
          />
          {wAppliedVoucher ? (
            <Button variant="secondary" size="sm" onClick={handleRemoveWalkInVoucher}>
              Bỏ mã
            </Button>
          ) : (
            <Button variant="secondary" size="sm" onClick={handleApplyWalkInVoucher} disabled={wVoucherLoading}>
              {wVoucherLoading ? 'Đang kiểm tra...' : 'Áp dụng'}
            </Button>
          )}
        </div>
        {wVoucherError && (
          <div className="text-[11px] text-[#DC2626]">⚠️ {wVoucherError}</div>
        )}
        {wAppliedVoucher && (
          <div className="text-[11px] text-[#2A694E]">
            ✅ Đã áp dụng <strong>{wAppliedVoucher.code}</strong> ({wAppliedVoucher.title}) — Giảm {formatMoney(wAppliedVoucher.discount_amount)}
          </div>
        )}
      </div>

      {/* Thu tiền */}
      <div className="border border-[#E5E0D8] rounded-[6px] p-3">
        <div className="text-xs font-medium text-[#44403C] mb-2">Thu tiền</div>
        {wQuote && (
          <div className="space-y-1 mb-3 text-xs">
            <div className="flex justify-between text-[#78716C]">
              <span>Tiền phòng gốc:</span>
              <span className="font-mono">{formatMoney(wQuote.total_amount)}</span>
            </div>
            {wAppliedVoucher && (
              <div className="flex justify-between text-[#2A694E]">
                <span>Giảm giá ({wAppliedVoucher.code}):</span>
                <span className="font-mono">-{formatMoney(wAppliedVoucher.discount_amount)}</span>
              </div>
            )}
            <div className="flex justify-between text-sm font-mono font-bold text-[#B4532A] pt-1 border-t border-dashed border-[#E5E0D8]">
              <span>💰 Tổng cần thu:</span>
              <span>{formatMoney(wFinalTotal)}</span>
            </div>
          </div>
        )}
        <div>
          <label className="block text-xs text-[#44403C] mb-1">Số tiền đã thu (VNĐ) *</label>
          <input
            type="text"
            inputMode="numeric"
            className={`w-full border rounded-[6px] px-3 py-2 text-xs font-mono focus:outline-none focus:ring-1 ${
              wCollectedAmount && !isAmountMatched
                ? 'border-[#DC2626] bg-[#FDF2F2] focus:ring-[#DC2626]'
                : wCollectedAmount && isAmountMatched
                ? 'border-[#2A694E] bg-[#F0FAF5] focus:ring-[#2A694E]'
                : 'border-[#E5E0D8] bg-white focus:ring-[#B4532A]'
            }`}
            value={wCollectedAmount}
            onChange={e => setWCollectedAmount(e.target.value.replace(/[^\d]/g, ''))}
            placeholder={wQuote ? String(wFinalTotal) : ''}
          />
          {wCollectedAmount && !isAmountMatched && (
            <div className="text-[11px] text-[#DC2626] mt-1">
              ⚠️ Chưa khớp! Cần thu: {wQuote ? formatMoney(wFinalTotal) : '—'}
            </div>
          )}
          {wCollectedAmount && isAmountMatched && (
            <div className="text-[11px] text-[#2A694E] mt-1">✅ Khớp 100% — Có thể xác nhận</div>
          )}
        </div>
      </div>

      {wStep3Error && (
        <div className="text-xs text-[#DC2626] bg-[#FDF2F2] border border-[#FECACA] rounded-[6px] px-3 py-2">
          ⚠️ {wStep3Error}
        </div>
      )}
    </div>
  );

  const renderWizardResult = () => (
    <div className="text-center space-y-4 py-4">
      <div className="text-4xl">✅</div>
      <div className="text-sm font-bold text-[#2A694E]">Tạo đơn thành công!</div>
      {wCreatedBooking && (
        <div className="bg-[#F0FAF5] border border-[#BBF7D0] rounded-[6px] p-3 text-xs text-left space-y-1">
          <div><span className="text-[#78716C]">Mã đơn:</span> <span className="font-mono font-bold text-[#B4532A]">{wCreatedBooking.booking_code}</span></div>
          <div><span className="text-[#78716C]">Trạng thái:</span> {getBookingStatusBadge(wCreatedBooking.booking_status || 'confirmed')}</div>
          <div><span className="text-[#78716C]">Tổng tiền:</span> <span className="font-bold">{wQuote ? formatMoney(wQuote.total_amount) : '—'}</span></div>
        </div>
      )}
      <Button variant="primary" size="md" onClick={() => setShowWizard(false)}>
        Đóng
      </Button>
    </div>
  );

  // ============================================================
  // MAIN RENDER
  // ============================================================
  return (
    <div className="space-y-5">
      {<CustomerRequestsPanel currentUser={currentUser} selectedBranchId={selectedBranchId} />}
      {/* ===== HEADER & TOP ACTIONS ===== */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-[#1C1917]">{operate?'Quản lý booking':'Giám sát booking'}</h2>
          <p className="text-xs text-[#78716C]">{operate ? 'Theo dõi và xử lý đơn tại chi nhánh' : 'Chỉ xem thông tin đặt phòng'}</p>
        </div>
        {operate && showCounter && currentUser.branchId && (
          <CounterBooking branch={currentUser.branchId} close={()=>setShowCounter(false)}
            continueBooking={draft=>{setShowCounter(false);openWizard(draft);}}
            booked={code=>{
              setShowCounter(false);setActiveTab('all');setDateView('all');setCurrentPage(1);
              setFilterBookingType('all');setSearchQuery(code);
              onShowToast('Đã giao phòng · '+code,'success');
            }} />
        )}
        {operate && <Button
          variant="primary" size="sm"
          icon={<IconPlus className="w-4 h-4" />}
          onClick={()=>setShowCounter(true)}
        >
          Tạo đơn tại quầy
        </Button>}
      </div>

      {/* ===== 6 TABS ===== */}
      <div className="bg-white border border-[#E5E0D8] rounded-[6px] overflow-hidden">
        <div className="flex overflow-x-auto border-b border-[#E5E0D8]">
          {(Object.keys(TAB_CONFIG) as BookingTab[]).map(tab => (
            <button
              key={tab}
              onClick={() => { setActiveTab(tab); setCurrentPage(1); if(tab==='maintenance_pending'){setDateView('all');setDateSub('all');} }}
              className={`flex-shrink-0 px-4 py-3 text-xs font-semibold transition-colors whitespace-nowrap border-b-2 ${
                activeTab === tab
                  ? 'border-[#B4532A] text-[#B4532A] bg-[#FDF7EE]'
                  : 'border-transparent text-[#78716C] hover:text-[#44403C] hover:bg-[#F4F2EE]'
              }`}
            >
              {TAB_CONFIG[tab].label}
              {activeTab === tab && renderTabBadge(tab)}
            </button>
          ))}
        </div>

        {/* Hàng chip lọc ngày: Tất cả / Sắp check-in hôm nay / Sắp check-out hôm nay / Sắp tới */}
        <div className="px-3.5 py-2.5 bg-[#FAFAF9] border-b border-[#E5E0D8] space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-[#44403C] mr-1">Lọc ngày:</span>

            {/* Chip Tất cả */}
            <button
              type="button"
              onClick={() => { setDateView('all'); setDateSub('all'); setCurrentPage(1); }}
              className={`px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                dateView === 'all'
                  ? 'bg-[#B4532A] text-white shadow-xs'
                  : 'bg-white border border-[#E5E0D8] text-[#78716C] hover:bg-[#F4F2EE] hover:text-[#44403C]'
              }`}
            >
              Tất cả
            </button>

            {/* Chip Sắp check-in hôm nay */}
            <button
              type="button"
              onClick={() => { setDateView('checkin_today'); setDateSub('all'); setCurrentPage(1); }}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                dateView === 'checkin_today'
                  ? 'bg-[#B4532A] text-white shadow-xs'
                  : 'bg-white border border-[#E5E0D8] text-[#78716C] hover:bg-[#F4F2EE] hover:text-[#44403C]'
              }`}
            >
              <span>Sắp check-in hôm nay</span>
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold leading-none ${dateView === 'checkin_today' ? 'bg-white/25 text-white' : 'bg-[#E5E0D8] text-[#44403C]'}`}>
                {dateCounts.checkin_today ?? 0}
              </span>
            </button>

            {/* Chip Sắp check-out (hôm nay) */}
            <button
              type="button"
              onClick={() => { setDateView('checkout_today'); setDateSub('all'); setCurrentPage(1); }}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                dateView === 'checkout_today'
                  ? 'bg-[#B4532A] text-white shadow-xs'
                  : 'bg-white border border-[#E5E0D8] text-[#78716C] hover:bg-[#F4F2EE] hover:text-[#44403C]'
              }`}
            >
              <span>Sắp check-out (hôm nay)</span>
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold leading-none ${dateView === 'checkout_today' ? 'bg-white/25 text-white' : 'bg-[#E5E0D8] text-[#44403C]'}`}>
                {dateCounts.checkout_today ?? 0}
              </span>
            </button>

            {/* Chip Sắp tới */}
            <button
              type="button"
              onClick={() => { setDateView('upcoming'); setDateSub('all'); setCurrentPage(1); }}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                dateView === 'upcoming'
                  ? 'bg-[#B4532A] text-white shadow-xs'
                  : 'bg-white border border-[#E5E0D8] text-[#78716C] hover:bg-[#F4F2EE] hover:text-[#44403C]'
              }`}
            >
              <span>Sắp tới</span>
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold leading-none ${dateView === 'upcoming' ? 'bg-white/25 text-white' : 'bg-[#E5E0D8] text-[#44403C]'}`}>
                {dateCounts.upcoming}
              </span>
            </button>
          </div>

          {/* Sub-chips cho Sắp tới */}
          {dateView === 'upcoming' && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-[#EDE8E1]">
              <span className="text-[11px] text-[#A8A29E] mr-1">Mốc thời gian:</span>
              {[
                { id: 'all', label: 'Tất cả sắp tới' },
                { id: 'tomorrow', label: 'Ngày mai' },
                { id: '7days', label: '7 ngày tới' },
                { id: '30days', label: '30 ngày tới' },
                { id: 'custom', label: 'Chọn khoảng ngày' },
              ].map(sub => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => { setDateSub(sub.id); setCurrentPage(1); }}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                    dateSub === sub.id
                      ? 'bg-[#241C18] text-white font-semibold'
                      : 'bg-white border border-[#E5E0D8] text-[#78716C] hover:bg-[#F4F2EE]'
                  }`}
                >
                  {sub.label}
                </button>
              ))}

              {dateSub === 'custom' && (
                <div className="flex items-center gap-1.5 ml-2">
                  <DateInput
                    value={dateFrom}
                    onValueChange={dateValue => { setDateFrom(dateValue); setCurrentPage(1); }}
                    className="border border-[#E5E0D8] rounded px-2 py-0.5 text-[11px] bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
                  />
                  <span className="text-xs text-[#78716C]">→</span>
                  <DateInput
                    value={dateTo}
                    onValueChange={dateValue => { setDateTo(dateValue); setCurrentPage(1); }}
                    className="border border-[#E5E0D8] rounded px-2 py-0.5 text-[11px] bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Bộ lọc */}
        <div className="flex flex-wrap items-center gap-2 p-3 bg-[#FAFAF9]">
          <div className="relative flex-1 min-w-[200px]">
            <IconSearch className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#A8A29E]" />
            <input
              className="w-full pl-8 pr-3 py-2 text-xs border border-[#E5E0D8] rounded-[6px] bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
              placeholder="Tìm mã đơn, tên khách, SĐT..."
              value={searchQuery}
              onChange={e => { setSearchQuery(e.target.value); setCurrentPage(1); }}
            />
          </div>
          <select
            className="border border-[#E5E0D8] rounded-[6px] px-3 py-2 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
            value={filterBookingType}
            onChange={e => { setFilterBookingType(e.target.value); setCurrentPage(1); }}
          >
            <option value="all">Tất cả loại lưu trú</option>
              <option value="hourly">Theo giờ</option>
            <option value="overnight">Qua đêm</option>
            <option value="daily">Trong ngày</option>
            <option value="extended">Qua ngày</option>
          </select>
          <Button variant="outline" size="sm" icon={<IconRefresh className="w-3.5 h-3.5" />} onClick={fetchBookings}>
            Tải lại
          </Button>
        </div>

        {/* Bảng danh sách */}
        <TableContainer>
          <TableHeader>
            <tr>
              <th className="py-3 px-3.5">Mã đơn</th>
              <th className="py-3 px-3.5">Khách hàng</th>
              <th className="py-3 px-3.5">Phòng</th>
              <th className="py-3 px-3.5">Ngày</th>
              <th className="py-3 px-3.5 text-right">Tổng tiền</th>
              <th className="py-3 px-3.5">Trạng thái</th>
              <th className="py-3 px-3.5">Thao tác</th>
            </tr>
          </TableHeader>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} className="py-10 text-center text-xs text-[#78716C]">Đang tải...</td></tr>
            ) : bookings.length === 0 ? (
              <tr><td colSpan={7} className="py-10 text-center text-xs text-[#78716C]">Không có đơn nào trong mục này.</td></tr>
            ) : bookings.map(renderBookingRow)}
          </tbody>
        </TableContainer>

        {/* Phân trang */}
        {totalCount > pageSize && (
          <div className="flex items-center justify-between px-3.5 py-2.5 border-t border-[#E5E0D8] bg-[#FAFAF9]">
            <span className="text-xs text-[#78716C]">Tổng {totalCount} đơn</span>
            <div className="flex gap-1">
              <Button variant="outline" size="sm" disabled={currentPage === 1} onClick={() => setCurrentPage(p => p - 1)}>‹</Button>
              <span className="px-3 py-1.5 text-xs text-[#44403C]">Trang {currentPage}</span>
              <Button variant="outline" size="sm" disabled={currentPage * pageSize >= totalCount} onClick={() => setCurrentPage(p => p + 1)}>›</Button>
            </div>
          </div>
        )}
      </div>

      {/* ===== DRAWER: CHI TIẾT ĐƠN ===== */}
      <Drawer
        isOpen={showDetailDrawer}
        onClose={() => { setShowDetailDrawer(false); setSelectedBooking(null); }}
        title={`Chi tiết đơn ${selectedBooking?.booking_code || ''}`}
        footer={(() => {
          if (!selectedBooking) return null;
          const detailDocErrors = validateGuestDocumentsUnique(
            detailGuests.map((g, idx) => {
              const age = calculateAgeAtCheckIn(g.date_of_birth, selectedBooking.booked_start_time);
              const isChildVerified = age !== null && age < 15 && Boolean(g.birth_cert_verified);
              return {
                index: idx,
                name: g.full_name.trim() || `Khách #${idx + 1}`,
                docNumber: isChildVerified && !g.doc_number.trim() ? '000000000000' : g.doc_number,
                age,
              };
            }),
            true, selectedBooking.source === 'admin'
          );
          const allGuestsComplete =
            detailGuests.length > 0 &&
            detailGuests.every(g => g.full_name.trim() && g.date_of_birth) &&
            detailDocErrors.length === 0;
          const isCheckoutToday = selectedBooking.booked_end_time
            ? bangkokDateString(new Date(selectedBooking.booked_end_time)) === todayVN()
            : false;

          const handleSaveDetailGuests = async () => {
            setDetailGuestsSaving(true);
            try {
              const res = await adminService.updateBookingGuests(selectedBooking.id, detailGuests, currentUser.role);
              if (res?.guests) {
                setDetailGuests(res.guests.map((g: any) => ({
                  id: g.id,
                  full_name: String(g.full_name || ''),
                  date_of_birth: g.date_of_birth ? String(g.date_of_birth).slice(0, 10) : '',
                  doc_number: String(g.doc_number || ''),
                  doc_type: g.doc_type,
                  birth_cert_verified: Boolean(g.birth_cert_verified),
                  id_status: g.id_status,
                })));
              }
              setDetailGuestsDirty(false);
              onShowToast('Đã lưu danh sách người ở!', 'success');
              await fetchBookings();
              return true;
            } catch (err: any) {
              onShowToast(err?.message || 'Lỗi khi lưu thông tin khách.', 'error');
              return false;
            } finally {
              setDetailGuestsSaving(false);
            }
          };

          const handleDetailCheckIn = async () => {
            if (!allGuestsComplete) {
              onShowToast('Vui lòng điền đầy đủ Tên, Ngày sinh và CCCD/Mã định danh cho tất cả người ở.', 'error');
              return;
            }
            setDetailCheckInLoading(true);
            try {
              if (detailGuestsDirty) {
                const saved = await handleSaveDetailGuests();
                if (!saved) return;
              }
              await adminService.checkInBooking(selectedBooking.id, currentUser.role);
              onShowToast(`Check-in thành công đơn ${selectedBooking.booking_code}! Đơn đã chuyển sang tab Đang lưu trú.`, 'success');
              setShowDetailDrawer(false);
              setSelectedBooking(null);
              setActiveTab('checked_in');
              setDateView('all');
              setDateSub('all');
              await fetchBookings();
            } catch (err: any) {
              onShowToast(err?.response?.data?.message || err?.message || 'Lỗi khi check-in.', 'error');
            } finally {
              setDetailCheckInLoading(false);
            }
          };

          return (
            <div className="flex flex-wrap items-center justify-end gap-2 w-full">
              <Button variant="outline" size="md" onClick={() => setShowDetailDrawer(false)}>Đóng</Button>
              {operate && ['pending_payment', 'confirmed', 'checked_in'].includes(selectedBooking.booking_status) && detailGuestsDirty && (
                <Button
                  variant="secondary"
                  size="md"
                  disabled={detailGuestsSaving}
                  onClick={() => void handleSaveDetailGuests()}
                >
                  {detailGuestsSaving ? 'Đang lưu...' : 'Lưu thông tin khách'}
                </Button>
              )}
              {operate && selectedBooking.booking_status === 'confirmed' && !selectedBooking.maintenance_cases?.length && (
                <Button
                  variant="primary"
                  size="md"
                  disabled={!allGuestsComplete || detailGuestsSaving || detailCheckInLoading}
                  title={!allGuestsComplete ? 'Cần điền đủ thông tin tất cả người ở mới được Check-in' : 'Xác nhận Check-in'}
                  onClick={() => void handleDetailCheckIn()}
                >
                  {detailCheckInLoading ? 'Đang Check-in...' : 'Check-in'}
                </Button>
              )}
              {operate && selectedBooking.booking_status === 'checked_in' && (dateView === 'checkout_today' || isCheckoutToday) && (
                <Button
                  variant="secondary"
                  size="md"
                  className="!text-[#9C5B14] !bg-[#FDF7EE] !border-[#F7DCB4] hover:!bg-[#FBEFD9]"
                  onClick={() => void openCheckoutModal(selectedBooking)}
                >
                  Check-out
                </Button>
              )}
            </div>
          );
        })()}
      >
        {selectedBooking && (() => {
          const canEditGuests = operate && ['pending_payment', 'confirmed', 'checked_in'].includes(selectedBooking.booking_status);
          const totalRoomCapacity = (selectedBooking.rooms || []).reduce((sum: number, r: any) => sum + Number(r.max_occupancy || 2), 0) || 2;
          const refDate = selectedBooking.booked_start_time ? new Date(selectedBooking.booked_start_time) : new Date();
          const calcAge = (dob: string) => {
            if (!dob) return null;
            const d = new Date(dob);
            if (isNaN(d.getTime())) return null;
            let age = refDate.getFullYear() - d.getFullYear();
            const m = refDate.getMonth() - d.getMonth();
            if (m < 0 || (m === 0 && refDate.getDate() < d.getDate())) age--;
            return age;
          };
          const countableGuests = detailGuests.reduce((sum, g) => {
            const age = calcAge(g.date_of_birth);
            return sum + (age !== null && age <= 15 ? 0 : 1);
          }, 0);
          const hasIncompleteGuest = detailGuests.some(g => !g.full_name.trim() || !g.date_of_birth || !g.doc_number.trim());
          const refundDue = Number(selectedBooking.refund_due_amount ?? Math.max(0, Number(selectedBooking.paid_amount || 0) - Number(selectedBooking.total_price ?? selectedBooking.total_amount ?? 0)));

          return (
          <div className="space-y-4 text-xs">
            <div className="flex items-center gap-2">
              {selectedBooking.maintenance_cases?.length ? <b className="text-amber-800">Chờ xử lý · Đã báo CSKH</b> : getBookingStatusBadge(selectedBooking.booking_status)}{selectedBooking.booking_status === 'checked_in' && Date.parse(selectedBooking.booked_end_time) < Date.now() && <p className="text-xs font-semibold text-red-700">Quá giờ · Xác minh khách đã rời phòng trước khi trả</p>}
              <span className="font-mono font-bold text-[#B4532A]">{selectedBooking.booking_code}</span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div><span className="text-[#78716C]">Loại lưu trú</span><div className="font-medium">{getStayTypeLabel(selectedBooking.booking_type)}</div></div>
              <div><span className="text-[#78716C]">Nguồn</span><div className="font-medium">{selectedBooking.source === 'admin' ? 'Tại quầy' : 'Online'}</div></div>
              <div><span className="text-[#78716C]">Check-in</span><div className="font-medium">{formatDateTime(selectedBooking.booked_start_time)}</div></div>
              <div><span className="text-[#78716C]">Check-out</span><div className="font-medium">{(selectedBooking.booking_type==='hourly' && !selectedBooking.check_out_actual ? 'Dự kiến ' : '') + formatDateTime(selectedBooking.check_out_actual || selectedBooking.booked_end_time)}</div></div>
              <div><span className="text-[#78716C]">Người lớn</span><div className="font-medium">{selectedBooking.adults}</div></div>
              <div><span className="text-[#78716C]">Trẻ em</span><div className="font-medium">{selectedBooking.children}</div></div>
              <div>
                <span className="text-[#78716C]">Nệm phụ cần chuẩn bị</span>
                <div className="font-semibold text-[#B4532A]">
                  {Number(selectedBooking.extra_beds_total || 0) > 0
                    ? `${selectedBooking.extra_beds_total} nệm phụ`
                    : 'Không cần'}
                </div>
              </div>
            </div>

            <div className="border-t border-[#E5E0D8] pt-3">
              <div className="mb-2">Chi nhánh: <strong>{selectedBooking.apartment_name || '—'}</strong></div>
              <div className="font-semibold text-[#44403C] mb-2">Khách hàng</div>
              <div className="space-y-1">
                <div><span className="text-[#78716C]">Tên:</span> <span className="font-medium">{selectedBooking.customer_name || '—'}</span></div>
                <div><span className="text-[#78716C]">SĐT:</span> <span className="font-medium">{selectedBooking.customer_phone || '—'}</span></div>
                <div><span className="text-[#78716C]">Email:</span> <span className="font-medium">{selectedBooking.customer_email || '—'}</span></div>
                {selectedBooking.customer_cccd && <div><span className="text-[#78716C]">CCCD:</span> <span className="font-mono font-medium">{selectedBooking.customer_cccd}</span></div>}
              </div>
            </div>

            {/* Danh sách người ở (có thể chỉnh sửa trực tiếp, báo đỏ nếu thiếu thông tin) */}
            <div className="border-t border-[#E5E0D8] pt-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-[#44403C]">
                    Danh sách người ở ({detailGuests.length})
                  </div>
                  <div className="text-[11px] text-[#78716C]">
                    Sức chứa phòng: {countableGuests}/{totalRoomCapacity} khách tính chỗ
                  </div>
                </div>
                {canEditGuests && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      if (countableGuests >= totalRoomCapacity) {
                        onShowToast(`Đã đạt sức chứa tối đa (${totalRoomCapacity} khách). Hãy thêm hoặc đổi phòng ở mục Sửa đơn nếu cần thêm người lớn.`, 'warning');
                        return;
                      }
                      setDetailGuests(prev => [...prev, { full_name: '', date_of_birth: '', doc_number: '' }]);
                      setDetailGuestsDirty(true);
                    }}
                  >
                    + Thêm khách
                  </Button>
                )}
              </div>

              {hasIncompleteGuest && selectedBooking.booking_status === 'confirmed' && (
                <div className="bg-[#FDF2F2] border border-[#FECACA] text-[#DC2626] rounded-[6px] px-2.5 py-2 text-[11px] font-medium">
                  ⚠️ Có khách chưa đủ thông tin (Tên, Ngày sinh, CCCD/Mã định danh). Vui lòng điền đủ và lưu trước khi Check-in.
                </div>
              )}

              <div className="space-y-2.5">
                {(() => {
                  const docErrors = validateGuestDocumentsUnique(
                    detailGuests.map((item, gIdx) => {
                      const gAge = calculateAgeAtCheckIn(item.date_of_birth, selectedBooking.booked_start_time);
                      const childOk = gAge !== null && gAge < 15 && Boolean(item.birth_cert_verified);
                      return {
                        index: gIdx,
                        name: item.full_name.trim() || `Khách #${gIdx + 1}`,
                        docNumber: childOk && !item.doc_number.trim() ? '000000000000' : item.doc_number,
                        age: gAge,
                      };
                    }),
                    true, selectedBooking.source === 'admin'
                  );
                  const errMap = new Map<number, string>();
                  for (const de of docErrors) errMap.set(de.index, de.message);

                  return detailGuests.map((g, idx) => {
                  const age = calculateAgeAtCheckIn(g.date_of_birth, selectedBooking.booked_start_time);
                  const isChildUnder15 = age !== null && age < 15;
                  const missingName = !g.full_name.trim();
                  const missingDob = !g.date_of_birth;
                  const docErrMsg = errMap.get(idx) || null;
                  const isIncomplete = missingName || missingDob || Boolean(docErrMsg);
                  const idStatusLabel = g.birth_cert_verified && isChildUnder15
                    ? 'Đã xem GKS'
                    : docErrMsg
                    ? (g.doc_number.trim() ? 'Lỗi giấy tờ' : 'Thiếu giấy tờ')
                    : 'Hợp lệ';

                  return (
                    <div
                      key={g.id || `new-${idx}`}
                      className={`p-2.5 rounded-[6px] border space-y-2 transition-colors ${
                        isIncomplete
                          ? 'border-[#DC2626] bg-[#FDF2F2]'
                          : 'border-[#E5E0D8] bg-[#FAF8F5]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`font-semibold text-[11px] ${isIncomplete ? 'text-[#DC2626]' : 'text-[#44403C]'}`}>
                          Khách #{idx + 1} {idx === 0 ? '(Đại diện)' : ''}
                          {age !== null ? ` · ${age} tuổi (${isChildUnder15 ? 'Trẻ em <15t' : 'Người lớn ≥15t'})` : ''}
                        </span>
                        <div className="flex items-center gap-2">
                          <Badge variant={isIncomplete ? 'danger' : 'success'} size="sm">
                            {idStatusLabel}
                          </Badge>
                          {canEditGuests && detailGuests.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                setDetailGuests(prev => prev.filter((_, i) => i !== idx));
                                setDetailGuestsDirty(true);
                              }}
                              className="text-[11px] text-[#DC2626] hover:underline cursor-pointer"
                            >
                              Xóa
                            </button>
                          )}
                        </div>
                      </div>

                      {docErrMsg && (
                        <div className="text-[11px] text-[#DC2626] font-medium">
                          ⚠️ {docErrMsg}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="text-[10px] text-[#78716C] block mb-0.5">Họ và tên *</label>
                          <input
                            type="text"
                            disabled={!canEditGuests}
                            value={g.full_name}
                            placeholder="Nhập họ tên..."
                            onChange={e => {
                              const val = e.target.value;
                              setDetailGuests(prev => prev.map((row, i) => i === idx ? { ...row, full_name: val } : row));
                              setDetailGuestsDirty(true);
                            }}
                            className={`w-full border rounded px-2 py-1 text-xs bg-white focus:outline-none ${
                              missingName ? 'border-[#DC2626]' : 'border-[#E5E0D8] focus:ring-1 focus:ring-[#B4532A]'
                            }`}
                          />
                        </div>

                        <div>
                          <label className="text-[10px] text-[#78716C] block mb-0.5">Ngày sinh *</label>
                          <DateInput
                            disabled={!canEditGuests}
                            value={g.date_of_birth}
                            onValueChange={dateValue => {
                              const val = dateValue;
                              setDetailGuests(prev => prev.map((row, i) => i === idx ? { ...row, date_of_birth: val } : row));
                              setDetailGuestsDirty(true);
                            }}
                            className={`w-full border rounded px-2 py-1 text-xs bg-white focus:outline-none ${
                              missingDob ? 'border-[#DC2626]' : 'border-[#E5E0D8] focus:ring-1 focus:ring-[#B4532A]'
                            }`}
                          />
                        </div>

                        <div>
                          <label className="text-[10px] text-[#78716C] block mb-0.5">
                            {isChildUnder15 ? 'Mã định danh (12 số)' : selectedBooking.source === 'admin' ? 'CCCD (9–12 số) *' : 'CCCD (12 số) *'}
                          </label>
                          <input
                            type="text"
                            disabled={!canEditGuests}
                            maxLength={12}
                            value={g.doc_number}
                            placeholder={isChildUnder15 ? '12 chữ số định danh...' : selectedBooking.source === 'admin' ? '9–12 chữ số...' : '12 chữ số CCCD...'}
                            onChange={e => {
                              const val = e.target.value.replace(/\D/g, '');
                              setDetailGuests(prev => prev.map((row, i) => i === idx ? { ...row, doc_number: val } : row));
                              setDetailGuestsDirty(true);
                            }}
                            className={`w-full border rounded px-2 py-1 text-xs font-mono bg-white focus:outline-none ${
                              docErrMsg ? 'border-[#DC2626]' : 'border-[#E5E0D8] focus:ring-1 focus:ring-[#B4532A]'
                            }`}
                          />
                        </div>
                      </div>

                      {isChildUnder15 && g.id && canEditGuests && (
                        <label className="flex items-center gap-2 text-[11px] text-[#1C1917] pt-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(g.birth_cert_verified)}
                            onChange={async (e) => {
                              const checked = e.target.checked;
                              try {
                                await adminService.toggleGuestBirthCert(selectedBooking.id, g.id!, checked, currentUser.role);
                                setDetailGuests(prev => prev.map((row, i) => i === idx ? { ...row, birth_cert_verified: checked } : row));
                                onShowToast(checked ? 'Đã xác nhận xem giấy khai sinh cho bé.' : 'Đã bỏ xác nhận giấy khai sinh.', 'info');
                              } catch (err: any) {
                                onShowToast(err?.message || 'Lỗi khi cập nhật trạng thái giấy khai sinh.', 'error');
                              }
                            }}
                          />
                          <span>Đã xem giấy khai sinh (cho phép Check-in khi chưa có mã định danh)</span>
                        </label>
                      )}
                    </div>
                  );
                });
                })()}
              </div>
            </div>

            {(selectedBooking.booking_rooms || selectedBooking.rooms)?.length > 0 && (
              <div className="border-t border-[#E5E0D8] pt-3">
                <div className="font-semibold text-[#44403C] mb-2">Phòng</div>
                {(selectedBooking.booking_rooms || selectedBooking.rooms).map((r: any, i: number) => (
                  <div key={i} className="flex justify-between items-center py-1.5 border-b border-[#F4F2EE] last:border-0">
                    <div>
                      <span className="font-medium">{r.room_type_name}</span>
                      {r.room_number && <span className="ml-2 font-mono text-[#B4532A]">({r.room_number})</span>}
                      {r.pricing_snapshot?.nightly_prices?.map((n:any)=><p key={n.date} className="text-xs">{n.date.split('-').reverse().join('/')} · {n.label} · {formatMoney(n.price)}</p>)}
                      {r.pricing_snapshot?.features?.length>0&&<p className="text-[11px] text-[#78716C] mt-1">{r.pricing_snapshot.features.map((f:any)=>`${f.name}: +${formatMoney(f.extra_price_per_night)}/đêm`).join(' · ')}</p>}
                      {r.pricing_snapshot?.extra_bed&&<p className="text-[11px] text-[#78716C]">Nệm phụ: +{formatMoney(r.pricing_snapshot.extra_bed_price_per_night)}/đêm · {r.pricing_snapshot.nights} đêm</p>}
                      {!r.room_id && <span className="ml-1 italic text-[#78716C]">chưa gán</span>}
                    </div>
                    {operate && r.id && ['confirmed','checked_in'].includes(selectedBooking.booking_status) &&
                      <Button size="sm" variant="secondary" onClick={()=>setMove({bookingId:selectedBooking.id,line:r})}>
                        {r.room_id?'Đổi phòng':'Gán phòng'}
                      </Button>}
                    <span className="font-mono font-bold">{formatMoney(r.pricing_snapshot ? Number(r.unit_price||0)+Number(r.pricing_snapshot.extra_bed_total||0) : r.base_price)}</span>
                  </div>
                ))}
              </div>
            )}

            {selectedBooking.room_assignments?.length>0 && (
              <div className="border-t border-[#E5E0D8] pt-3">
                <h3 className="font-semibold mb-2">Lịch sử phân phòng</h3>
                {selectedBooking.room_assignments.map((leg:any)=>(
                  <p key={leg.id}>Phòng {leg.room_number} · {formatDateTime(leg.started_at)} đến {leg.ended_at ? formatDateTime(leg.ended_at) : 'hiện tại'}
                    {leg.reason ? ' · '+leg.reason : ''}{leg.staff_name ? ' · '+leg.staff_name : ''}</p>
                ))}
              </div>
            )}
            {selectedBooking.services?.length > 0 && (
              <div className="border-t border-[#E5E0D8] pt-3">
                <div className="font-semibold text-[#44403C] mb-2">Dịch vụ thêm</div>
                {selectedBooking.services.map((s: any, i: number) => (
                  <div key={s.id || i} className="flex justify-between items-center py-1 border-b border-[#F4F2EE] last:border-0">
                    <div>
                      <span className="font-medium">{s.service_name}</span>
                      <span className="ml-1.5 text-[#78716C]">× {s.quantity}</span>
                      {s.note && <div className="text-[10px] text-[#78716C]">{s.note}</div>}
                    </div>
                    <span className="font-mono font-bold">{formatMoney(s.total_price)}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="border-t border-[#E5E0D8] pt-3 space-y-1.5">
              <div className="font-semibold text-[#44403C] mb-1">Chi tiết thanh toán &amp; quyết toán</div>
              <div className="flex justify-between text-[#78716C]">
                <span>Tiền phòng</span>
                <span className="font-mono text-[#1C1917]">
                  {formatMoney(selectedBooking.room_bill_total ?? Math.max(0, Number(selectedBooking.total_price ?? selectedBooking.total_amount ?? 0) - Number(selectedBooking.services_total || 0) - Number(selectedBooking.compensation_amount || 0)))}
                </span>
              </div>
              {Number(selectedBooking.services_total || 0) > 0 && (
                <div className="flex justify-between text-[#78716C]">
                  <span>Phí dịch vụ thêm</span>
                  <span className="font-mono text-[#1C1917]">+{formatMoney(selectedBooking.services_total)}</span>
                </div>
              )}
              {Number(selectedBooking.compensation_amount || 0) > 0 && (
                <div className="flex justify-between text-[#B4532A]">
                  <span>
                    Phí đền bù / bồi thường
                    {selectedBooking.compensation_reason ? ` (${selectedBooking.compensation_reason})` : ''}
                  </span>
                  <span className="font-mono font-semibold">+{formatMoney(selectedBooking.compensation_amount)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold border-t border-dashed border-[#E5E0D8] pt-1.5">
                <span>Tổng giá trị đơn</span>
                <span className="font-mono text-[#B4532A]">{formatMoney(selectedBooking.total_price ?? selectedBooking.total_amount ?? 0)}</span>
              </div>

              <div className="flex justify-between mt-1 text-[#78716C]">
                <span>Đã thanh toán ban đầu</span>
                <span className="font-mono text-[#1C1917]">
                  {formatMoney(selectedBooking.initial_paid_amount ?? Math.max(0, Number(selectedBooking.paid_amount || 0) - Number(selectedBooking.later_paid_amount || 0)))}
                </span>
              </div>
              {Number(selectedBooking.later_paid_amount || 0) > 0 && (
                <div className="bg-[#F8F6F1] border border-[#E5E0D8] rounded-[6px] p-2 space-y-1">
                  <div className="flex justify-between font-medium text-[#2A694E]">
                    <span>Thanh toán phát sinh lúc sau</span>
                    <span className="font-mono">+{formatMoney(selectedBooking.later_paid_amount)}</span>
                  </div>
                  {(selectedBooking.later_payments || []).map((lp: any, idx: number) => (
                    <div key={idx} className="flex justify-between text-[11px] text-[#78716C]">
                      <span className="truncate pr-2">• {lp.note}</span>
                      <span className="font-mono whitespace-nowrap">{formatMoney(lp.amount)}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex justify-between font-semibold border-t border-[#E5E0D8] pt-1.5">
                <span>Tổng đã nhận thanh toán</span>
                <span className="font-mono text-[#2A694E]">{formatMoney(selectedBooking.paid_amount || 0)}</span>
              </div>
              <div className="flex justify-between mt-1">
                <span>Còn cần thu</span>
                <span className="font-mono font-semibold text-[#B4532A]">{formatMoney(selectedBooking.remaining_amount ?? Math.max(0, Number(selectedBooking.total_price || selectedBooking.total_amount || 0) - Number(selectedBooking.paid_amount || 0)))}</span>
              </div>
              {refundDue > 0 && (
                <div className="flex justify-between mt-1 text-[#2A694E] font-semibold">
                  <span>Hoàn về ví khách lúc check-out</span>
                  <span className="font-mono">{formatMoney(refundDue)}</span>
                </div>
              )}
              {selectedBooking.refund_amount && (
                <div className="flex justify-between text-[#2A694E] mt-1">
                  <span>Đã hoàn tiền</span>
                  <span className="font-mono">{formatMoney(selectedBooking.refund_amount)}</span>
                </div>
              )}
            </div>

            {selectedBooking.cancel_reason && (
              <div className="bg-[#FDF2F2] border border-[#FECACA] rounded-[6px] p-2.5">
                <span className="text-[#78716C]">Lý do hủy: </span>
                <span className="text-[#DC2626]">{selectedBooking.cancel_reason}</span>
              </div>
            )}
          </div>
          );
        })()}
      </Drawer>

      {/* ===== MODAL: TẠO BOOKING 3 BƯỚC ===== */}
      {hourlyCheckout && <HourlyCheckout bookingId={hourlyCheckout} close={()=>setHourlyCheckout(undefined)}
        done={amount=>{setHourlyCheckout(undefined);onShowToast('Đã quyết toán '+formatMoney(amount),'success');void fetchBookings();fetchDateCounts();}}/>}
      {careRefund && <MaintenanceRefund booking={careRefund} close={()=>setCareRefund(undefined)} done={()=>{
        setCareRefund(undefined);onShowToast('Đã hủy đơn và xử lý hoàn tiền theo số thực thu.','success');void fetchBookings();void fetchDateCounts();
      }}/>}
      {move && <MoveRoom bookingId={move.bookingId} line={move.line} close={()=>setMove(undefined)}
        done={async()=>{setMove(undefined);onShowToast('Đã cập nhật phòng','success');void fetchBookings();
          if(showDetailDrawer){setShowDetailDrawer(false);setSelectedBooking(null);}}}/>}
      <Modal
        isOpen={showWizard}
        onClose={() => { if (!wizardSubmitting.current) setShowWizard(false); }}
        title={wizardStep < 4 ? `Tạo đơn tại quầy — Bước ${wizardStep}/3` : 'Tạo đơn thành công'}
        footer={wizardStep < 4 ? (
          <div className="flex justify-between gap-2 w-full">
            <Button
              variant="secondary" size="md"
              onClick={() => {
                if (wizardStep === 1) setShowWizard(false);
                else setWizardStep(s => s - 1);
              }}
              disabled={wizardLoading || Boolean(wCreatedBooking)}
            >
              {wizardStep === 1 ? 'Hủy' : '← Quay lại'}
            </Button>
            <Button
              variant="primary" size="md"
              onClick={handleWizardNext}
              disabled={wizardLoading || (wizardStep === 3 && !isAmountMatched)}
            >
              {wizardLoading ? 'Đang xử lý...' : wizardStep === 3 ? 'Xác nhận đã thu ✓' : 'Tiếp theo →'}
            </Button>
          </div>
        ) : undefined}
      >
        {/* Progress indicator */}
        {wizardStep < 4 && (
          <div className="flex items-center gap-2 mb-4">
            {[1, 2, 3].map(s => (
              <React.Fragment key={s}>
                <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold ${
                  s < wizardStep ? 'bg-[#2A694E] text-white' :
                  s === wizardStep ? 'bg-[#B4532A] text-white' :
                  'bg-[#E5E0D8] text-[#78716C]'
                }`}>{s < wizardStep ? '✓' : s}</div>
                {s < 3 && <div className={`flex-1 h-0.5 ${s < wizardStep ? 'bg-[#2A694E]' : 'bg-[#E5E0D8]'}`} />}
              </React.Fragment>
            ))}
          </div>
        )}

        {wizardStep === 1 && renderWizardStep1()}
        {wizardStep === 2 && renderWizardStep2()}
        {wizardStep === 3 && renderWizardStep3()}
        {wizardStep === 4 && renderWizardResult()}
      </Modal>

      {/* ===== MODAL CHECK-OUT & QUYẾT TOÁN HÓA ĐƠN ===== */}
      <Modal
        isOpen={showInspectionModal}
        onClose={() => { if (!inspectionSubmitting) { setShowInspectionModal(false); setInspectionTarget(null); } }}
        title={`Quyết toán & Check-out — ${inspectionTarget?.booking_code || ''}`}
        maxWidth="lg"
        footer={(() => {
          const compAmount = Math.max(0, Number(inspectionSurcharge || 0));
          const missingCompReason = compAmount > 0 && !inspectionNote.trim();
          const servicesTotal = Number(inspectionTarget?.services_total || 0);
          const currentBookingTotal = Number(inspectionTarget?.total_price ?? inspectionTarget?.total_amount ?? 0);
          const roomTotal = Number(inspectionTarget?.room_bill_total ?? Math.max(0, currentBookingTotal - servicesTotal));
          const finalBillTotal = roomTotal + servicesTotal + compAmount;
          const paidAmount = Number(inspectionTarget?.paid_amount || 0);
          const remainingToCollect = Math.max(0, finalBillTotal - paidAmount);
          const enteredCollected = parseInt(checkoutCollectedAmount.replace(/[^\d]/g, '') || '0', 10);
          const missingCollected =
            remainingToCollect > 0 &&
            checkoutPaymentMethod !== 'wallet' &&
            enteredCollected !== remainingToCollect;

          return (
            <div className="flex items-center justify-end gap-2 w-full">
              <Button
                variant="secondary"
                size="md"
                onClick={() => { setShowInspectionModal(false); setInspectionTarget(null); }}
                disabled={inspectionSubmitting}
              >
                Hủy
              </Button>
              <Button
                variant="primary"
                size="md"
                disabled={inspectionSubmitting || missingCompReason || missingCollected}
                onClick={handleConfirmInspectionCheckout}
              >
                {inspectionSubmitting ? 'Đang xử lý...' : 'Xác nhận Check-out'}
              </Button>
            </div>
          );
        })()}
      >
        {inspectionTarget && (() => {
          const servicesTotal = Number(inspectionTarget.services_total || 0);
          const currentBookingTotal = Number(inspectionTarget.total_price ?? inspectionTarget.total_amount ?? 0);
          const roomTotal = Number(inspectionTarget.room_bill_total ?? Math.max(0, currentBookingTotal - servicesTotal));
          const compAmount = Math.max(0, Number(inspectionSurcharge || 0));
          const finalBillTotal = roomTotal + servicesTotal + compAmount;
          const paidAmount = Number(inspectionTarget.paid_amount || 0);
          const remainingToCollect = Math.max(0, finalBillTotal - paidAmount);
          const refundToWallet = Math.max(0, paidAmount - finalBillTotal);
          const walletBalance = Number(inspectionTarget.customer_wallet_balance || 0);
          const canUseWallet = Boolean(inspectionTarget.customer_id) && walletBalance >= remainingToCollect;

          return (
          <div className="space-y-4 text-xs">
            {/* Tóm tắt thông tin đơn và phòng */}
            <div className="p-3 bg-[#FAF8F5] border border-[#E5E0D8] rounded-[8px] flex items-center justify-between">
              <div>
                <div className="text-[11px] text-[#78716C]">Mã đặt phòng</div>
                <div className="font-mono font-bold text-sm text-[#B4532A]">{inspectionTarget.booking_code}</div>
                <div className="text-[#44403C] mt-0.5">
                  Khách hàng: <span className="font-medium">{inspectionTarget.customer_name || 'Khách vãng lai'}</span>
                  {inspectionTarget.customer_phone && <span className="text-[#78716C] ml-1">({inspectionTarget.customer_phone})</span>}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-[#78716C]">Phòng lưu trú</div>
                <div className="font-bold text-[#1C1917]">
                  {inspectionTarget.rooms?.map((r: any) => r.room_number || r.room_type_name).join(', ') || 'Chưa gán số phòng'}
                </div>
                <Badge variant="info" size="sm">Đang lưu trú</Badge>
              </div>
            </div>

            {/* 2 field nhập đền bù / phụ thu */}
            <div className="p-3.5 bg-[#FAF8F5] border border-[#E5E0D8] rounded-[8px] space-y-2.5">
              <div className="font-semibold text-[#1C1917]">Thông tin đền bù / hư hỏng (nếu có)</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#44403C] mb-1">Số tiền đền bù (VNĐ)</label>
                  <input
                    type="number"
                    min={0}
                    placeholder="0"
                    value={inspectionSurcharge}
                    onChange={(e) => setInspectionSurcharge(e.target.value)}
                    className="w-full border border-[#E5E0D8] rounded-[6px] px-3 py-1.5 text-xs font-mono text-[#1C1917] bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#44403C] mb-1">
                    Lý do đền bù {compAmount > 0 && <span className="text-[#DC2626]">*</span>}
                  </label>
                  <input
                    type="text"
                    placeholder="VD: Vỡ ly, hỏng thiết bị, minibar..."
                    value={inspectionNote}
                    onChange={(e) => setInspectionNote(e.target.value)}
                    className={`w-full border rounded-[6px] px-3 py-1.5 text-xs text-[#1C1917] bg-white focus:outline-none ${
                      compAmount > 0 && !inspectionNote.trim()
                        ? 'border-[#DC2626]'
                        : 'border-[#E5E0D8] focus:ring-1 focus:ring-[#B4532A]'
                    }`}
                  />
                </div>
              </div>
            </div>

            {/* Bill quyết toán đơn giản (không hiển thị giảm giá) */}
            <div className="bg-white border border-[#E5E0D8] rounded-[8px] p-4 space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-[#44403C] border-b border-dashed border-[#E5E0D8] pb-2">
                HÓA ĐƠN QUYẾT TOÁN CHECK-OUT
              </div>

              <div className="flex justify-between py-0.5">
                <span className="text-[#78716C]">Tiền phòng</span>
                <span className="font-mono font-medium text-[#1C1917]">{formatMoney(roomTotal)}</span>
              </div>
              <div className="flex justify-between py-0.5">
                <span className="text-[#78716C]">Phí dịch vụ thêm</span>
                <span className="font-mono font-medium text-[#1C1917]">{formatMoney(servicesTotal)}</span>
              </div>
              <div className="flex justify-between py-0.5">
                <span className="text-[#78716C]">Phí đền bù</span>
                <span className="font-mono font-medium text-[#1C1917]">{formatMoney(compAmount)}</span>
              </div>

              <div className="border-t border-dashed border-[#E5E0D8] pt-2 flex justify-between text-sm font-bold">
                <span className="text-[#1C1917]">Tổng hóa đơn</span>
                <span className="font-mono text-[#1C1917]">{formatMoney(finalBillTotal)}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-[#78716C]">Đã thanh toán</span>
                <span className="font-mono font-medium text-[#2A694E]">-{formatMoney(paidAmount)}</span>
              </div>

              <div className="border-t border-[#E5E0D8] pt-2.5 flex justify-between items-center text-sm font-bold">
                {refundToWallet > 0 ? (
                  <>
                    <span className="text-[#2A694E]">Hoàn về số dư ví khách</span>
                    <span className="font-mono text-base text-[#2A694E]">{formatMoney(refundToWallet)}</span>
                  </>
                ) : (
                  <>
                    <span className="text-[#B4532A]">Còn cần thanh toán</span>
                    <span className="font-mono text-base text-[#B4532A]">{formatMoney(remainingToCollect)}</span>
                  </>
                )}
              </div>
            </div>

            {/* Chọn phương thức thanh toán nếu còn cần thu */}
            {remainingToCollect > 0 && (
              <div className="p-3 bg-[#FDF7EE] border border-[#F7DCB4] rounded-[8px] space-y-2">
                <div className="font-semibold text-[#44403C]">Phương thức thanh toán phần còn lại</div>
                <div className="flex flex-wrap gap-3">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      checked={checkoutPaymentMethod === 'counter_cash'}
                      onChange={() => setCheckoutPaymentMethod('counter_cash')}
                    />
                    <span>Tiền mặt tại quầy</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      checked={checkoutPaymentMethod === 'bank_transfer'}
                      onChange={() => setCheckoutPaymentMethod('bank_transfer')}
                    />
                    <span>Chuyển khoản</span>
                  </label>
                  {inspectionTarget.customer_id && (
                    <label className={`flex items-center gap-1.5 ${canUseWallet ? 'cursor-pointer' : 'opacity-50 cursor-not-allowed'}`}>
                      <input
                        type="radio"
                        disabled={!canUseWallet}
                        checked={checkoutPaymentMethod === 'wallet'}
                        onChange={() => setCheckoutPaymentMethod('wallet')}
                      />
                      <span>Ví thành viên (Số dư: {formatMoney(walletBalance)})</span>
                    </label>
                  )}
                </div>

                {checkoutPaymentMethod !== 'wallet' && (() => {
                  const entered = parseInt(checkoutCollectedAmount.replace(/[^\d]/g, '') || '0', 10);
                  const matched = Boolean(checkoutCollectedAmount) && entered === remainingToCollect;
                  return (
                    <div className="pt-2 border-t border-[#F7DCB4]">
                      <label className="block text-[11px] font-medium text-[#44403C] mb-1">
                        Số tiền đã thu từ khách (VNĐ) *
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={checkoutCollectedAmount}
                        onChange={(e) => setCheckoutCollectedAmount(e.target.value.replace(/[^\d]/g, ''))}
                        placeholder={String(remainingToCollect)}
                        className={`w-full border rounded-[6px] px-3 py-1.5 text-xs font-mono focus:outline-none focus:ring-1 ${
                          checkoutCollectedAmount && !matched
                            ? 'border-[#DC2626] bg-[#FDF2F2] focus:ring-[#DC2626]'
                            : matched
                            ? 'border-[#2A694E] bg-[#F0FAF5] focus:ring-[#2A694E]'
                            : 'border-[#E5E0D8] bg-white focus:ring-[#B4532A]'
                        }`}
                      />
                      {checkoutCollectedAmount && !matched && (
                        <div className="text-[11px] text-[#DC2626] mt-1">
                          ⚠️ Chưa khớp! Cần thu đủ {formatMoney(remainingToCollect)} mới có thể Check-out.
                        </div>
                      )}
                      {matched && (
                        <div className="text-[11px] text-[#2A694E] mt-1">
                          ✅ Đã thu đủ {formatMoney(remainingToCollect)} — Sẵn sàng Check-out
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
          );
        })()}
      </Modal>

      {/* ===== CONFIRM: CHECK-OUT SỚM ===== */}
      <ConfirmDialog
        isOpen={showEarlyCheckoutConfirm}
        onClose={() => { setShowEarlyCheckoutConfirm(false); setEarlyCheckoutTarget(null); }}
        onConfirm={handleEarlyCheckout}
        title="Xác nhận check-out sớm"
        message={`Xác nhận check-out sớm cho đơn ${earlyCheckoutTarget?.booking_code}? Trạng thái đơn sẽ chuyển sang Hoàn tất và phòng sẽ chuyển sang Cần dọn dẹp.`}
        confirmLabel="Check-out sớm"
        variant="primary"
      />

      {/* ===== CONFIRM: HỦY GIỮ CHỖ ===== */}
      <ConfirmDialog
        isOpen={showCancelPendingConfirm}
        onClose={() => { setShowCancelPendingConfirm(false); setCancelPendingTarget(null); }}
        onConfirm={handleCancelPending}
        title="Hủy giữ chỗ"
        message={`Xác nhận hủy giữ chỗ đơn ${cancelPendingTarget?.booking_code}?`}
        confirmLabel="Hủy giữ chỗ"
        variant="danger"
        reasonRequired={true}
        reasonValue={cancelPendingReason}
        onReasonChange={setCancelPendingReason}
      />

      {/* ===== MODAL CHỈNH SỬA ĐƠN ===== */}
      {showEditModal && editTarget && (
        <Modal
          isOpen={showEditModal}
          onClose={() => setShowEditModal(false)}
          title={`Chỉnh sửa đơn ${editTarget.booking_code}`}
          maxWidth="xl"
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setShowEditModal(false)}>Hủy</Button>
              <Button variant="primary" onClick={handleSaveEdit} disabled={editSaving || editHasConflict}>
                {editSaving ? 'Đang lưu...' : 'Lưu chỉnh sửa'}
              </Button>
            </div>
          }
        >
          <div className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
            {/* Banner trạng thái */}
            {editTarget.booking_status === 'checked_in' ? (
              <div className="bg-[#EFF6FF] border border-[#BFDBFE] rounded-[6px] p-2.5 text-xs text-[#1E40AF]">
                🏨 <strong>Khách đang lưu trú</strong> (Phòng: <span className="font-mono font-bold text-[#B4532A]">{editTarget.rooms?.[0]?.room_number || '—'}</span>).
                Ngày nhận phòng đã qua nên được giữ nguyên. Bạn có thể gia hạn ngày trả phòng (tăng số ngày ở) và đổi loại phòng / phòng nếu cần.
              </div>
            ) : editTarget.booking_status === 'checked_out' ? (
              <div className="bg-[#F4F2EE] border border-[#E5E0D8] rounded-[6px] p-2.5 text-xs text-[#44403C]">
                ✅ <strong>Đơn đã hoàn tất</strong>. Ngày check-in cũ được giữ nguyên; bạn có thể đổi chi nhánh, loại phòng, phòng và gia hạn ngày trả phòng nếu cần. Mọi thay đổi đều bắt buộc nhập lý do.
              </div>
            ) : (
              <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-[6px] p-2.5 text-xs text-[#166534]">
                📋 <strong>Đơn đã xác nhận (Chưa nhận phòng)</strong>.
                Bạn có thể đổi chi nhánh, loại phòng, gán phòng cụ thể và dời ngày check-in/check-out (số đêm mới phải ≥ số đêm gốc).
              </div>
            )}

            {/* Chi nhánh & Danh sách nhiều phòng / loại phòng (đổi phòng hoặc thêm phòng, không giảm phòng) */}
            <div className="bg-[#FAF8F5] p-3 rounded-[6px] border border-[#E5E0D8] space-y-3">
              <div>
                <label className="text-xs font-semibold text-[#44403C] block mb-1">🏢 Chi nhánh *</label>
                {editTarget.booking_status === 'checked_in' ? (
                  <div className="text-xs font-medium py-2 px-3 bg-white border border-[#E5E0D8] rounded-[6px] text-[#78716C]">
                    {branchesList.find(b => b.id === Number(editBranchId))?.name || 'Chi nhánh hiện tại'}
                  </div>
                ) : (
                  <select
                    value={editBranchId}
                    onChange={e => handleEditBranchChange(Number(e.target.value))}
                    disabled={currentUser.role !== 'admin'}
                    className="w-full border border-[#E5E0D8] rounded-[6px] px-2.5 py-1.5 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
                  >
                    {branchesList.map(b => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex items-center justify-between pt-1">
                <div className="text-xs font-semibold text-[#44403C]">
                  🛏️ Danh sách phòng trong đơn ({editRooms.length} phòng — chỉ đổi hoặc thêm mới)
                </div>
                <Button variant="outline" size="sm" onClick={handleAddEditRoomRow}>
                  + Thêm phòng / loại phòng
                </Button>
              </div>

              <div className="space-y-2">
                {editRooms.map((row, rIdx) => {
                  const rowCandidates = editCandidatesByType[row.room_type_id] || [];
                  const otherPickedIds = new Set(
                    editRooms.filter((_, i) => i !== rIdx).map(x => x.room_id).filter((id): id is number => id !== null)
                  );

                  return (
                    <div key={row.booking_room_id || `added-${rIdx}`} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-end bg-white p-2.5 rounded-[6px] border border-[#E5E0D8]">
                      <div className="md:col-span-5">
                        <label className="text-[11px] font-medium text-[#78716C] block mb-1">
                          Phòng #{rIdx + 1} {row.isNew ? '(Thêm mới)' : ''} — Loại phòng *
                        </label>
                        <select
                          value={row.room_type_id}
                          onChange={e => handleEditRowRoomTypeChange(rIdx, Number(e.target.value))}
                          className="w-full border border-[#E5E0D8] rounded-[6px] px-2.5 py-1.5 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
                        >
                          <option value={0}>-- Chọn loại phòng --</option>
                          {editAvailableRoomTypes.map(rt => (
                            <option key={rt.id} value={rt.id}>
                              {rt.name} ({formatMoney(rt.base_price)}/đêm)
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className={row.isNew ? 'md:col-span-6' : 'md:col-span-7'}>
                        <label className="text-[11px] font-medium text-[#78716C] block mb-1">🚪 Phòng cụ thể</label>
                        <select
                          value={row.room_id || ''}
                          onChange={e => handleEditRowRoomIdChange(rIdx, e.target.value ? Number(e.target.value) : null)}
                          className="w-full border border-[#E5E0D8] rounded-[6px] px-2.5 py-1.5 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
                        >
                          <option value="">-- Chưa gán phòng cụ thể --</option>
                          {rowCandidates.map(r => {
                            const takenInForm = otherPickedIds.has(Number(r.room_id));
                            return (
                              <option key={r.room_id} value={r.room_id} disabled={!r.is_available || takenInForm}>
                                Phòng {r.room_number} — {takenInForm ? 'Đã chọn ở dòng khác' : r.reason}
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      {row.isNew && (
                        <div className="md:col-span-1 flex justify-end">
                          <Button variant="ghost" size="sm" onClick={() => handleRemoveNewEditRoomRow(rIdx)} className="!text-[#DC2626]">
                            Bỏ
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Thời gian lưu trú (Check-in & Check-out) */}
            <div className="bg-[#FAF8F5] p-3 rounded-[6px] border border-[#E5E0D8] space-y-2">
              <div className="text-xs font-semibold text-[#44403C]">📅 Thời gian lưu trú</div>
              <div className="grid grid-cols-2 gap-3">
                {/* Check-in */}
                <div>
                  <label className="text-[11px] font-medium text-[#78716C] block mb-1">
                    Ngày Check-in {editTarget.booking_status === 'checked_in' && '(Đã nhận phòng)'}
                  </label>
                  <DateInput
                    disabled={editTarget.booking_status === 'checked_in'}
                    min={todayVN()}
                    value={editNewCheckIn}
                    onValueChange={dateValue => handleEditCheckInChange(dateValue)}
                    className={`w-full border rounded-[6px] px-3 py-1.5 text-xs focus:outline-none ${
                      editTarget.booking_status === 'checked_in'
                        ? 'bg-[#E5E0D8]/40 text-[#78716C] cursor-not-allowed border-[#E5E0D8]'
                        : 'bg-white border-[#E5E0D8] focus:ring-1 focus:ring-[#B4532A]'
                    }`}
                  />
                </div>

                {/* Check-out */}
                <div>
                  <label className="text-[11px] font-medium text-[#78716C] block mb-1">
                    Ngày Check-out * {editTarget.booking_status === 'checked_in' && '(Chỉ được gia hạn tăng)'}
                  </label>
                  <DateInput
                    min={
                      editTarget.booking_status === 'checked_in'
                        ? addDays(editTarget.booked_end_time, 1)
                        : (editNewCheckIn ? addDays(editNewCheckIn, 1) : todayVN())
                    }
                    value={editNewCheckout}
                    onValueChange={dateValue => handleEditCheckoutChange(dateValue)}
                    className="w-full border border-[#E5E0D8] rounded-[6px] px-3 py-1.5 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
                  />
                </div>
              </div>

              {/* Thông báo số đêm & kiểm tra trùng lịch */}
              {(() => {
                const { oldNights, newNights } = calcEditTotals();
                return (
                  <div className="text-[11px] text-[#78716C] flex items-center justify-between pt-1">
                    <span>
                      Thời lượng: <strong className="text-[#1C1917]">{newNights} đêm</strong> (Đơn gốc: {oldNights} đêm)
                    </span>
                    {newNights < oldNights && (
                      <span className="text-[#DC2626] font-bold">🚫 Không được giảm số đêm</span>
                    )}
                  </div>
                );
              })()}

              {editConflictMsg && (
                <div
                  className={`text-xs px-3 py-2 rounded-[6px] ${
                    editHasConflict
                      ? 'bg-[#FDF2F2] border border-[#FECACA] text-[#DC2626]'
                      : 'bg-[#EDF5F1] border border-[#86EFAC] text-[#2A694E]'
                  }`}
                >
                  {editHasConflict ? '🚫' : '✅'} {editConflictMsg}
                </div>
              )}
            </div>

            {/* Danh mục dịch vụ homestay */}
            <div>
              <label className="text-xs font-semibold text-[#44403C] block mb-2">🛎️ Thêm dịch vụ homestay</label>
              {editTarget.services?.length > 0 && (
                <div className="mb-2.5 p-2.5 bg-[#FAF8F5] border border-[#E5E0D8] rounded-[6px] text-[11px] space-y-1">
                  <div className="font-semibold text-[#44403C]">Dịch vụ đã ghi nhận trước đó:</div>
                  {editTarget.services.map((s: any, idx: number) => (
                    <div key={s.id || idx} className="flex justify-between text-[#78716C]">
                      <span>{s.service_name} × {s.quantity}</span>
                      <span className="font-mono font-medium text-[#1C1917]">{formatMoney(s.total_price)}</span>
                    </div>
                  ))}
                </div>
              )}
              {(() => {
                const svcList = catalogServices.length > 0
                  ? catalogServices
                  : HOMESTAY_EXTRA_SERVICES.map(hs => ({ id: hs.id, name: hs.name, price: hs.price, unit: hs.unit, categoryLabel: hs.categoryLabel }));
                const categories = Array.from(new Set(svcList.map(s => s.categoryLabel)));
                return categories.map(catLabel => (
                  <div key={catLabel} className="mb-2.5">
                    <div className="text-[11px] font-semibold text-[#78716C] uppercase tracking-wide mb-1">{catLabel}</div>
                    {svcList.filter(s => s.categoryLabel === catLabel).map(svc => {
                      const existing = editServices.find(e => e.serviceId === svc.id);
                      const qty = existing?.quantity || 0;
                      return (
                        <div key={svc.id} className="flex items-center gap-2 py-1 border-b border-[#F4F2EE]">
                          <div className="flex-1 text-xs text-[#1C1917]">{svc.name}</div>
                          <div className="text-xs text-[#78716C] font-mono whitespace-nowrap">
                            {svc.price.toLocaleString('vi-VN')}đ/{svc.unit}
                          </div>
                          {(() => {
                            const totalG = Math.max(1, Number(editTarget?.adults || 1) + Number(editTarget?.children || 0));
                            const maxQty = getServiceQuotaForGuests(totalG, Math.max(1, calcNights(`${editNewCheckIn}T14:00:00`, `${editNewCheckout}T12:00:00`)));
                            return (
                              <input
                                type="number" min={0} max={maxQty} value={qty}
                                title={`Định mức tối đa theo ${totalG} khách: ${maxQty}`}
                                onChange={e => {
                                  const v = Math.min(maxQty, Math.max(0, Number(e.target.value)));
                                  setEditServices(prev => {
                                    const idx2 = prev.findIndex(x => x.serviceId === svc.id);
                                    if (v === 0) return prev.filter(x => x.serviceId !== svc.id);
                                    if (idx2 >= 0) { const n = [...prev]; n[idx2] = { serviceId: svc.id, quantity: v }; return n; }
                                    return [...prev, { serviceId: svc.id, quantity: v }];
                                  });
                                }}
                                className="w-14 border border-[#E5E0D8] rounded-[4px] px-2 py-1 text-xs text-center focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
                              />
                            );
                          })()}
                          <div className="text-xs font-mono text-[#B4532A] w-24 text-right">
                            {qty > 0 ? `${(qty * svc.price).toLocaleString('vi-VN')}đ` : '—'}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ));
              })()}
            </div>

            {/* Tóm tắt chênh lệch tiền xử lý lúc Check-out */}
            {(() => {
              const {
                rawRoomDiff,
                servicesCost,
                newNights,
                oldRoomTotal,
                newRoomTotal,
                newBookingTotal,
                paidAmount,
                remainingToCollect,
                refundToWallet,
              } = calcEditTotals();
              return (
                <div className="bg-[#FDF7EE] border border-[#F7DCB4] rounded-[6px] p-3 text-xs space-y-1">
                  <div className="font-semibold text-[#78716C] mb-1">TỔNG HỢP CHI PHÍ &amp; CHÊNH LỆCH CHECK-OUT:</div>
                  <div className="flex justify-between">
                    <span className="text-[#78716C]">Tiền phòng ({editRooms.length} phòng × {newNights} đêm):</span>
                    <span className="font-mono">{newRoomTotal.toLocaleString('vi-VN')}đ (Gốc: {oldRoomTotal.toLocaleString('vi-VN')}đ)</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#78716C]">Chênh lệch đổi / thêm phòng:</span>
                    <span className={`font-mono font-bold ${rawRoomDiff > 0 ? 'text-[#B4532A]' : rawRoomDiff < 0 ? 'text-[#2A694E]' : 'text-[#44403C]'}`}>
                      {rawRoomDiff > 0 ? `+${rawRoomDiff.toLocaleString('vi-VN')}đ` : `${rawRoomDiff.toLocaleString('vi-VN')}đ`}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#78716C]">Tổng đơn mới / Đã thanh toán:</span>
                    <span className="font-mono">{newBookingTotal.toLocaleString('vi-VN')}đ / {paidAmount.toLocaleString('vi-VN')}đ</span>
                  </div>
                  {servicesCost > 0 && (
                    <div className="flex justify-between">
                      <span className="text-[#78716C]">Dịch vụ phát sinh:</span>
                      <span className="font-mono font-bold">+{servicesCost.toLocaleString('vi-VN')}đ</span>
                    </div>
                  )}
                  <div className="flex justify-between border-t border-[#F7DCB4] pt-1.5 text-sm">
                    <span className="font-bold text-[#1C1917]">
                      {refundToWallet > 0 ? 'Hoàn về ví khách lúc Check-out:' : 'Còn cần thanh toán lúc Check-out:'}
                    </span>
                    <span className={`font-mono font-bold ${refundToWallet > 0 ? 'text-[#2A694E]' : 'text-[#B4532A]'}`}>
                      {editIsFree
                        ? '0đ (Miễn phí ưu đãi)'
                        : refundToWallet > 0
                        ? `${refundToWallet.toLocaleString('vi-VN')}đ`
                        : `${remainingToCollect.toLocaleString('vi-VN')}đ`}
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* Thu phí / Miễn phí */}
            <div className="flex gap-4 flex-wrap items-center">
              <label className="flex items-center gap-2 cursor-pointer text-xs">
                <input type="radio" checked={!editIsFree} onChange={() => setEditIsFree(false)} /> Có thu phí
              </label>
              <label className="flex items-center gap-2 cursor-pointer text-xs">
                <input type="radio" checked={editIsFree} onChange={() => setEditIsFree(true)} /> Miễn phí (0đ)
              </label>
              {!editIsFree && (
                <select
                  value={editFeeOption}
                  onChange={e => setEditFeeOption(e.target.value as 'pay_now' | 'pay_at_checkout')}
                  className="text-xs border border-[#E5E0D8] rounded-[4px] px-2.5 py-1 focus:outline-none"
                >
                  <option value="pay_now">Thu ngay</option>
                  <option value="pay_at_checkout">Thu khi check-out</option>
                </select>
              )}
            </div>

            {/* Lý do bắt buộc */}
            <div>
              <label className="text-xs font-semibold text-[#44403C] block mb-1">
                Lý do chỉnh sửa <span className="text-[#DC2626]">*</span>
              </label>
              <textarea
                rows={2}
                value={editReason}
                onChange={e => setEditReason(e.target.value)}
                placeholder="Nhập lý do chỉnh sửa đơn (bắt buộc)..."
                className="w-full border border-[#E5E0D8] rounded-[6px] px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-[#B4532A]"
              />
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
