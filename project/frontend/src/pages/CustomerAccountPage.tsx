import { formatDate, formatDateTime } from '../utils/dateDisplay';
import {paymentService, WalletLine} from '../services/paymentService';
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { customerError, customerService, CustomerBooking, CustomerProfile, CustomerScope, VoucherPublic } from '../services/customerService';
import './customer-account.css';
import { clearCustomerToken, getCustomerToken } from '../services/customerSession';
import { useCustomerToken } from '../hooks/useCustomerToken';
import { CustomerProfileForm } from '../components/CustomerProfileForm';
import { CustomerAccessForm } from '../components/CustomerAccessForm';

type Section = 'bookings' | 'vouchers' | 'profile';

const statusConfig: Record<string, { label: string; badgeClass: string; note: string }> = {
  confirmed: { label: '● Sắp nhận phòng', badgeClass: 'bg-[#EAF5EF] text-[#2D7A4F] border-[#CDE8D8]', note: 'Đã thanh toán 100%' },
  checked_in: { label: '● Đang lưu trú', badgeClass: 'bg-[#EBF3FA] text-[#24639C] border-[#CCE0F5]', note: 'Đang mở khóa phòng' },
  checked_out: { label: '● Đã hoàn thành', badgeClass: 'bg-[#EAF5EF] text-[#2D7A4F] border-[#CDE8D8]', note: 'Thanh toán thành công' },
  pending_payment: { label: 'Chờ thanh toán', badgeClass: 'bg-[#FDF4EA] text-[#B86A1B] border-[#F6DEC0]', note: 'Chưa thanh toán' },
  draft: { label: 'Chờ hoàn tất', badgeClass: 'bg-[#FDF4EA] text-[#B86A1B] border-[#F6DEC0]', note: 'Chưa hoàn tất thông tin' },
  expired: { label: 'Đã hết hạn', badgeClass: 'bg-[#FDF0E9] text-[#B85429] border-[#F8DACB]', note: 'Chưa thanh toán' },
  cancelled: { label: 'Đã hủy', badgeClass: 'bg-[#FDF0E9] text-[#B85429] border-[#F8DACB]', note: 'Đã hoàn tất thủ tục hủy' },
};

const formatVND = (n: number) => {
  return new Intl.NumberFormat('vi-VN').format(Math.round(n)) + ' đ';
};

const formatDateRange = (start: string, end: string) =>
  `${formatDateTime(start)} → ${formatDateTime(end)}`;

const voucherDate = (s?: string | null) => s ? formatDate(s) : 'Không giới hạn';
const describeVoucher = (voucher: VoucherPublic) => {
  const parts = [voucher.discount_type === 'percentage' ? `Giảm ${voucher.discount_value}%` : `Giảm ${formatVND(voucher.discount_value)}`];
  if (voucher.max_discount_amount > 0) parts.push(`tối đa ${formatVND(voucher.max_discount_amount)}`);
  if (voucher.min_order_value > 0) parts.push(`đơn từ ${formatVND(voucher.min_order_value)}`);
  return parts.join(' · ');
};

const readInitialSection = (): Section => {
  const stateSection = window.history.state?.accountSection;
  if (stateSection === 'profile' || stateSection === 'vouchers') return stateSection;
  const querySection = new URLSearchParams(window.location.search).get('section');
  return querySection === 'profile' || querySection === 'vouchers' ? querySection : 'bookings';
};

interface Props {
  onGoHome: () => void;
  onBookRoom: () => void;
  onRebook?: (booking: CustomerBooking) => void;
  initialMode?: CustomerScope;
  onResumeCheckout?: (id: number, scope: CustomerScope) => Promise<void>;
}

export const CustomerAccountPage: React.FC<Props> = ({
  onGoHome,
  onBookRoom,
  onRebook,
  onResumeCheckout,
  initialMode = getCustomerToken('account') || window.location.pathname === '/account' ? 'account' : 'lookup',
}) => {
  const [section, setSection] = useState<Section>(readInitialSection);
  const [mode, setMode] = useState<CustomerScope>(initialMode);
  const token = useCustomerToken(mode);
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [items, setItems] = useState<CustomerBooking[]>([]);
  const [total, setTotal] = useState(0);
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [welcome, setWelcome] = useState(() => !!window.history.state?.accountWelcome || new URLSearchParams(window.location.search).get('welcome') === '1');
  const [vouchers, setVouchers] = useState<VoucherPublic[]>([]);
  const [vouchersLoading, setVouchersLoading] = useState(false);
  const [voucherError, setVoucherError] = useState('');
  const [activationBooking, setActivationBooking] = useState<{ id: number; code: string } | null>(null);
  const [activationBusy, setActivationBusy] = useState(false);
  const [activationError, setActivationError] = useState('');
  const [resuming, setResuming] = useState<number | null>(null);
  const [pinsMap, setPinsMap] = useState<Record<number, string>>({});
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [historyLines,setHistoryLines]=useState<WalletLine[]|null>(null);
  const [historyError,setHistoryError]=useState(false);
  useEffect(()=>{
    if(!showHistoryModal||!token)return;
    let active=true;
    setHistoryLines(null);setHistoryError(false);
    Promise.all([paymentService.history(mode),paymentService.wallet(mode)]).then(([rows,wallet])=>{
      if(!active)return;
      setHistoryLines(rows);
      setProfile(prev=>prev&&{...prev,wallet_available:wallet.available,wallet_balance:wallet.balance});
    }).catch(()=>{if(active)setHistoryError(true)});
    return ()=>{active=false};
  },[showHistoryModal,mode,token]);
  const [reviewTarget, setReviewTarget] = useState<CustomerBooking | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState('');

  // Lấy thông tin Profile
  useEffect(() => {
    let active = true;
    if (!token) { setProfile(null); setItems([]); setLoading(false); return; }
    setLoading(true);
    customerService.me(mode)
      .then(data => { if (active) setProfile(data.customer); })
      .catch(err => {
        if (active && !(axios.isAxiosError(err) && err.response?.status === 401)) {
          setError(customerError(err));
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token, mode]);

  // Lấy danh sách Booking
  useEffect(() => {
    if (!profile) return;
    let active = true;
    setLoading(true);
    setError('');
    customerService.list(statusFilter, page, mode)
      .then(async data => {
        if (!active) return;
        setItems(data.items);
        setTotal(data.total);

        // Fetch PIN codes cho các đơn đã thanh toán / xác nhận
        const confirmedBookings = data.items.filter(b => ['confirmed', 'checked_in'].includes(b.booking_status));
        const newPins: Record<number, string> = {};
        await Promise.all(
          confirmedBookings.map(async b => {
            try {
              const res = await customerService.pins(b.id, mode);
              const pinObj = Array.isArray(res) ? (res.find((p: any) => p.pin) || res[0]) : null;
              if (pinObj?.pin) newPins[b.id] = pinObj.pin;
            } catch {}
          })
        );
        if (active) setPinsMap(newPins);
      })
      .catch(err => {
        if (!active) return;
        if (axios.isAxiosError(err) && err.response?.status === 401) {
          clearCustomerToken(undefined, mode);
          setProfile(null);
        }
        setError(customerError(err));
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [profile, statusFilter, page, mode, refresh]);

  useEffect(() => {
    if (section !== 'vouchers' || mode !== 'account' || !profile) return;
    let active = true;
    setVouchersLoading(true);
    setVoucherError('');
    customerService.listVouchers()
      .then(rows => { if (active) setVouchers(Array.isArray(rows) ? rows : []); })
      .catch(() => { if (active) setVoucherError('Không tải được danh sách ưu đãi. Vui lòng thử lại sau.'); })
      .finally(() => { if (active) setVouchersLoading(false); });
    return () => { active = false; };
  }, [section, mode, profile]);

  useEffect(() => {
    if (mode !== 'lookup' || !profile) { setActivationBooking(null); return; }
    const paid = items.find(booking => booking.payment_status === 'paid' || booking.payments?.some(payment => payment.status === 'paid'));
    setActivationBooking(paid ? { id: paid.id, code: paid.booking_code } : null);
  }, [mode, profile, items]);

  const logout = async () => {
    setError('');
    try { await customerService.logout(mode); } catch (err) { setError(customerError(err)); }
    setProfile(null);
    setItems([]);
    setPage(1);
    setWelcome(false);
    setSection('bookings');
  };

  const openDetail = (id: number) => {
    onResumeCheckout?.(id, mode).catch(err => setError(customerError(err)));
  };

  const continueBooking = async (id: number) => {
    if (!onResumeCheckout || resuming) return;
    setResuming(id);
    setError('');
    try { await onResumeCheckout(id, mode); } catch (err) { setError(customerError(err)); }
    finally { setResuming(null); }
  };

  const createAccount = async () => {
    if (!activationBooking || activationBusy) return;
    setActivationBusy(true);
    setActivationError('');
    setError('');
    try {
      const data = await customerService.activateAccount(activationBooking.id, 'lookup');
      setProfile(data.customer);
      setMode('account');
      setWelcome(true);
      setSection('profile');
      setActivationBooking(null);
    } catch (err) {
      setActivationError(customerError(err));
    } finally {
      setActivationBusy(false);
    }
  };

  const useVoucher = (code: string) => {
    sessionStorage.setItem('pending_voucher_code', code.trim().toUpperCase());
    onBookRoom();
  };

  return (
    <div className="min-h-screen text-[#241C18] font-sans">
      {/* ========================================================================= */}
      {/* MÀN HÌNH CHƯA ĐĂNG NHẬP: CHUẨN XÁC 100% THEO ẢNH BẠN GỬI                   */}
      {/* ========================================================================= */}
      {!profile ? (
        <div className="bg-[#FAF7F2] pb-14 sm:pb-20">
          <div
            className="min-h-[85vh] lg:min-h-[90vh] relative bg-cover bg-center flex flex-col justify-between p-4 sm:p-8 rounded-b-3xl sm:rounded-b-[2.5rem] shadow-xl overflow-hidden"
            style={{
              backgroundImage: `linear-gradient(rgba(0, 0, 0, 0.25), rgba(0, 0, 0, 0.45)), url('https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=2000&q=85')`,
            }}
          >
            {/* Top: Nút Quay lại trang chủ */}
            <div>
              <button
                onClick={onGoHome}
                className="inline-flex items-center gap-2 text-white/90 hover:text-white text-xs font-semibold uppercase tracking-wider py-2 px-3 rounded-xl bg-black/20 hover:bg-black/35 backdrop-blur-xs transition-colors cursor-pointer"
              >
                <span>←</span>
                <span>QUAY LẠI TRANG CHỦ</span>
              </button>
            </div>

            {/* Center: Bố cục 2 Cột chuẩn ảnh */}
            <div className="max-w-6xl w-full mx-auto my-auto py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              {/* Cột trái: Giới thiệu Đồi Bông Gòn */}
              <div className="lg:col-span-7 text-white space-y-6">
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/20 backdrop-blur-sm border border-white/25 text-[#FFD8C7] text-xs font-bold tracking-wider uppercase">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#C4572E]"></span>
                  <span>ĐỒI BÔNG GÒN SANCTUARY</span>
                </div>

                <h1 className="text-4xl sm:text-5xl lg:text-6xl font-serif font-bold text-white leading-tight">
                  Chào mừng bạn trở lại
                </h1>

                <p className="text-sm sm:text-base text-white/85 max-w-lg leading-relaxed font-normal">
                  Không gian nghỉ dưỡng mộc &amp; tự động hoá 24/7. Trải nghiệm lưu trú yên tĩnh giữa lòng phố biển Vũng Tàu.
                </p>

                {/* 3 Pills tính năng bên dưới */}
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/15 backdrop-blur-sm border border-white/20 text-white text-xs font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#E88C64]"></span>
                    <span>Nhận phòng tự động 24/7</span>
                  </div>
                  <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/15 backdrop-blur-sm border border-white/20 text-white text-xs font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#E88C64]"></span>
                    <span>Khóa thông minh TTLock</span>
                  </div>
                  <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/15 backdrop-blur-sm border border-white/20 text-white text-xs font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#E88C64]"></span>
                    <span>Ví hoàn tiền tức thì</span>
                  </div>
                </div>
              </div>

              {/* Cột phải: Card Form Đăng nhập & Tra cứu */}
              <div className="lg:col-span-5">
                <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-2xl border border-white/30 backdrop-blur-xs">
                  {loading ? (
                    <div className="py-12 text-center text-xs text-[#71675E] flex flex-col items-center justify-center gap-2">
                      <div className="w-5 h-5 border-2 border-[#A65330] border-t-transparent rounded-full animate-spin"></div>
                      <span>Đang kiểm tra phiên đăng nhập…</span>
                    </div>
                  ) : (
                    <CustomerAccessForm
                      onAuthenticated={data => {
                        setProfile(data.customer);
                        setMode(data.scope);
                        setSection('bookings');
                        setWelcome(false);
                      }}
                    />
                  )}
                </div>
              </div>
            </div>

            {/* Bottom spacer */}
            <div className="h-6"></div>
          </div>
        </div>
      ) : (
        /* ========================================================================= */
        /* MÀN HÌNH ĐÃ ĐĂNG NHẬP: CHUẨN XÁC, GỌN GÀNG, KHÔNG RỚT DÒNG ĐƠN ĐỘC       */
        /* ========================================================================= */
        <div className="bg-[#FAF7F2] min-h-screen py-6 px-4 sm:px-6 lg:px-8">
          <div className="max-w-6xl mx-auto space-y-4">
            {/* Top Bar: Breadcrumb & Trạng thái */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#82786F] pb-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                <button onClick={onGoHome} className="hover:text-[#241C18] transition-colors cursor-pointer">Trang chủ</button>
                <span>/</span>
                <span className="hover:text-[#241C18] cursor-pointer">Tra cứu</span>
                <span>/</span>
                <span className="text-[#3D352E] font-medium">Trung tâm tài khoản khách lưu trú</span>
              </div>

              <div className="flex items-center gap-1.5 text-[#2D7A4F] text-[11px] font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-[#2D7A4F] animate-pulse"></span>
                <span>Hệ thống khóa thông minh TTLock &amp; Check-in online hoạt động</span>
              </div>
            </div>

            {welcome && mode === 'account' && (
              <div className="rounded-2xl border border-[#CDE5D5] bg-[#EBF5EF] px-4 py-3 text-xs text-[#2B6D45]">
                Tài khoản đã được tạo. Vui lòng kiểm tra và xác nhận thông tin cá nhân bên dưới.
              </div>
            )}

            {mode === 'lookup' && activationBooking && (
              <div className="rounded-2xl border border-[#E4D4C3] bg-[#FCF8F2] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-bold text-[#241C18]">Tạo tài khoản từ đơn {activationBooking.code}</div>
                  <div className="text-[#71675E] mt-1">Lưu hồ sơ để lần đặt sau được điền sẵn thông tin.</div>
                  {activationError && <div className="text-[#A83232] mt-1">{activationError}</div>}
                </div>
                <button onClick={createAccount} disabled={activationBusy} className="px-4 py-2 rounded-xl bg-[#A65330] text-white font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap">
                  {activationBusy ? 'Đang tạo tài khoản…' : 'Tạo tài khoản'}
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* =================================================================== */}
              {/* CỘT TRÁI (SIDEBAR - 4 COLS)                                         */}
              {/* =================================================================== */}
              <div className="lg:col-span-4 space-y-4">
                {/* CARD 1: THÔNG TIN TÀI KHOẢN */}
                <div className="bg-white border border-[#EDE8E1] rounded-2xl p-4 shadow-xs flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-xl bg-[#F9EDE4] text-[#C4572E] flex items-center justify-center font-serif font-bold text-xl flex-shrink-0">
                      {profile.full_name?.charAt(0)?.toUpperCase() || 'M'}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-sm text-[#241C18] truncate max-w-[120px]">
                          {profile.full_name?.split(' ')?.[0] || 'My'}
                        </span>
                        <span className="text-[10px] bg-[#EAF5EF] text-[#2D7A4F] px-2 py-0.5 rounded-full font-medium border border-[#D5ECDF]">
                          ● Thành viên
                        </span>
                      </div>
                      <div className="text-[11px] text-[#8C8278] truncate mt-0.5">
                        {profile.email} {profile.phone ? `• ${profile.phone.slice(0, 5)}...` : ''}
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={logout}
                    className="px-2.5 py-1.5 rounded-lg border border-[#E2DDD5] bg-white hover:bg-[#FAF8F5] text-[11px] font-medium text-[#554E48] transition-colors whitespace-nowrap cursor-pointer flex-shrink-0"
                  >
                    Đăng xuất
                  </button>
                </div>

                {/* CARD 2: VÍ THÀNH VIÊN */}
                <div className="rounded-3xl p-5 bg-gradient-to-b from-[#F9EBD7] via-[#F3DEC0] to-[#E3C9A0] border border-[#E2CEAB] shadow-sm space-y-4 text-[#241C18]">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wider text-[#241C18]">
                        VÍ THÀNH VIÊN
                      </div>
                      <div className="text-[10px] text-[#716353]">
                        Đồi Bông Gòn Credits
                      </div>
                    </div>

                    <span className="text-[10px] bg-white/85 text-[#4A3E31] px-2.5 py-0.5 rounded-full font-medium border border-[#E8DCCB] shadow-xs">
                      ● Bảo chứng PayOS
                    </span>
                  </div>

                  <div className="rounded-2xl bg-white/95 p-4 border border-[#F0E4D0] shadow-xs space-y-3">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-[#8C7E70] uppercase tracking-wider text-[10px]">
                        SỐ DƯ KHẢ DỤNG
                      </span>
                      <span className="text-[10px] text-[#2D7A4F] bg-[#EAF5EF] px-2 py-0.5 rounded-full font-medium">
                        ● Sẵn sàng thanh toán
                      </span>
                    </div>

                    <div className="text-3xl font-serif font-bold text-[#241C18] tracking-tight">
                      {formatVND(profile.wallet_available || 0)}
                    </div>

                    <div className="pt-2.5 border-t border-[#F0EAE1] flex items-center justify-between text-[11px] text-[#71675E]">
                      <span className="text-[#2D7A4F]">✓ Tự động trừ khi đặt phòng</span>
                      <span className="text-[#8C7E70]">Khấu trừ tới 100%</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      onClick={onBookRoom}
                      className="flex-1 py-2.5 px-3 rounded-xl bg-[#1C1714] hover:bg-black text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-all shadow-sm cursor-pointer whitespace-nowrap"
                    >
                      Đặt phòng dùng số dư
                    </button>

                    <button
                      onClick={() => setShowHistoryModal(true)}
                      className="py-2.5 px-3 rounded-xl bg-white/90 hover:bg-white text-[#241C18] font-semibold text-xs flex items-center gap-1 border border-[#E5D7C2] transition-colors shadow-xs cursor-pointer whitespace-nowrap"
                    >
                      Lịch sử
                    </button>
                  </div>
                </div>

                {/* CARD 3: HỖ TRỢ */}
                <div className="bg-white border border-[#EDE8E1] rounded-2xl p-4 shadow-xs flex items-center justify-between gap-2 text-xs">
                  <span className="text-[11px] text-[#554E48] leading-normal">
                    Cần trợ giúp đổi phòng hoặc thanh toán đặc biệt?
                  </span>
                  <a
                    href="tel:0908888888"
                    className="font-bold text-xs text-[#241C18] underline tracking-wider whitespace-nowrap hover:text-[#A65330]"
                  >
                    0908.888.888
                  </a>
                </div>
              </div>

              {/* =================================================================== */}
              {/* CỘT PHẢI (MAIN CONTENT - 8 COLS)                                    */}
              {/* =================================================================== */}
              <div className="lg:col-span-8 bg-white border border-[#EDE8E1] rounded-3xl p-5 sm:p-7 shadow-xs space-y-6">
                {/* TABS CHÍNH */}
                <div className="flex items-center justify-between gap-3 border-b border-[#F0EAE1] pb-4">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setSection('bookings')}
                      className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                        section === 'bookings'
                          ? 'bg-[#1C1714] text-white shadow-sm'
                          : 'text-[#71675E] hover:text-[#241C18] hover:bg-[#F8F5F0]'
                      }`}
                    >
                      Đơn đặt phòng <span className="opacity-80">({total})</span>
                    </button>

                    {mode === 'account' && (
                      <button
                        onClick={() => setSection('vouchers')}
                        className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                          section === 'vouchers'
                            ? 'bg-[#1C1714] text-white shadow-sm'
                            : 'text-[#71675E] hover:text-[#241C18] hover:bg-[#F8F5F0]'
                        }`}
                      >
                        Ưu đãi
                      </button>
                    )}

                    {mode === 'account' && (
                      <button
                        onClick={() => setSection('profile')}
                        className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                          section === 'profile'
                            ? 'bg-[#1C1714] text-white shadow-sm'
                            : 'text-[#71675E] hover:text-[#241C18] hover:bg-[#F8F5F0]'
                        }`}
                      >
                        Hồ sơ cá nhân
                      </button>
                    )}
                  </div>

                  <button
                    onClick={onBookRoom}
                    className="text-xs font-bold text-[#A84A24] hover:underline flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <span>+ Đặt phòng mới</span>
                  </button>
                </div>

                {/* ================================================================= */}
                {/* TAB 1: DANH SÁCH ĐƠN PHÒNG                                        */}
                {/* ================================================================= */}
                {section === 'bookings' && (
                  <div className="space-y-4">
                    {/* Toolbar lọc */}
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="text-[#71675E] text-xs whitespace-nowrap">Lọc theo trạng thái:</span>
                        <select
                          value={statusFilter}
                          onChange={e => { setStatusFilter(e.target.value); setPage(1); }}
                          className="px-3 py-1.5 rounded-xl border border-[#DFD7CE] bg-white text-xs text-[#241C18] outline-none cursor-pointer focus:border-[#A65330]"
                        >
                          <option value="">Tất cả trạng thái ({total})</option>
                          <option value="confirmed">Sắp nhận phòng</option>
                          <option value="checked_in">Đang lưu trú</option>
                          <option value="checked_out">Đã hoàn thành</option>
                          <option value="pending_payment">Chờ thanh toán</option>
                          <option value="expired">Đã hết hạn</option>
                          <option value="cancelled">Đã hủy</option>
                        </select>
                      </div>

                      <button
                        onClick={() => {
                          setRefresh(r => r + 1);
                          customerService.me(mode).then(d => setProfile(d.customer)).catch(() => {});
                        }}
                        disabled={loading}
                        className="text-xs text-[#71675E] hover:text-[#241C18] font-medium cursor-pointer whitespace-nowrap"
                      >
                        Làm mới danh sách
                      </button>
                    </div>

                    {/* Danh sách các Cards */}
                    {loading ? (
                      <div className="p-12 text-center text-xs text-[#71675E] flex flex-col items-center justify-center gap-2">
                        <div className="w-5 h-5 border-2 border-[#A65330] border-t-transparent rounded-full animate-spin"></div>
                        <span>Đang tải thông tin đơn phòng…</span>
                      </div>
                    ) : !items.length ? (
                      <div className="p-12 text-center rounded-2xl border border-dashed border-[#DFD7CE] space-y-3">
                        <h3 className="text-sm font-bold text-[#241C18]">Không tìm thấy đơn đặt phòng nào</h3>
                        <p className="text-xs text-[#71675E]">Các đơn đặt phòng mới sẽ tự động hiển thị tại đây.</p>
                        <button onClick={onBookRoom} className="px-5 py-2.5 rounded-xl bg-[#A65330] text-white text-xs font-bold">
                          Đặt phòng ngay
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {items.map(b => {
                          const conf = statusConfig[b.booking_status] || {
                            label: b.booking_status,
                            badgeClass: 'bg-gray-50 text-gray-700 border-gray-200',
                            note: 'Đang xử lý',
                          };
                          const pinCode = pinsMap[b.id];

                          return (
                            <div
                              key={b.id}
                              className="rounded-2xl border border-[#EDE8E1] p-5 bg-white hover:border-[#D5C9BD] transition-all space-y-3 shadow-xs"
                            >
                              {/* Header Card */}
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-mono text-xs font-bold text-[#241C18]">
                                    #{b.booking_code}
                                  </span>
                                  <span className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ${conf.badgeClass}`}>
                                    {conf.label}
                                  </span>
                                  <span className="text-[11px] text-[#8C8278]">
                                    • {conf.note}
                                  </span>
                                </div>

                                <div>
                                  {pinCode ? (
                                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#E8F5EE] border border-[#CDE8D8] text-[11px] text-[#1F5438] font-bold">
                                      <span>Mã PIN cửa TTLock:</span>
                                      <span className="font-mono text-xs text-[#0F3D24] tracking-wider">{pinCode}</span>
                                    </div>
                                  ) : b.booking_status === 'expired' ? (
                                    <span className="text-[11px] text-[#8C8278]">Hết hạn giữ phòng</span>
                                  ) : b.booking_status === 'checked_out' ? (
                                    <span className="text-[11px] text-[#2D7A4F]">✓ Check-out thành công</span>
                                  ) : null}
                                </div>
                              </div>

                              {/* Tên phòng + Ngày giờ + Giá + Nút */}
                              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pt-1">
                                <div className="space-y-1">
                                  <h3 className="font-serif font-bold text-sm sm:text-base text-[#241C18] leading-snug">
                                    {b.apartment_name || 'Đồi Bông Gòn'} | {b.rooms?.map(r => r.room_type_name).join(', ') || 'Deluxe Suite'}
                                  </h3>
                                  <div className="text-xs text-[#8C8278]">
                                    {formatDateRange(b.booked_start_time, b.booked_end_time)}
                                  </div>
                                </div>

                                <div className="flex items-center justify-between md:justify-end gap-3.5 pt-2 md:pt-0 border-t md:border-t-0 border-[#F5F0E8]">
                                  <div className="text-left md:text-right">
                                    <div className="text-[10px] text-[#8C8278] uppercase font-bold tracking-wider whitespace-nowrap">
                                      TỔNG TIỀN ĐƠN
                                    </div>
                                    <div className="font-serif font-bold text-base text-[#241C18] whitespace-nowrap">
                                      {formatVND(b.total_price)}
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap items-center justify-end gap-2">
                                    <button
                                      onClick={() => openDetail(b.id)}
                                      className="px-3.5 py-2 rounded-xl border border-[#DFD7CE] bg-white hover:bg-[#FAF8F5] text-xs font-semibold text-[#3A322C] transition-colors cursor-pointer whitespace-nowrap"
                                    >
                                      Xem chi tiết
                                    </button>

                                    {b.booking_status === 'checked_out' && (
                                      b.review ? (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setReviewTarget(b);
                                            setReviewError('');
                                          }}
                                          className="px-3.5 py-2 rounded-xl border border-[#CDE8D8] bg-[#EAF5EF] hover:bg-[#DCF0E4] text-xs font-semibold text-[#2D7A4F] transition-colors cursor-pointer whitespace-nowrap"
                                        >
                                          ★ {b.review.rating}/5 · Đã đánh giá
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setReviewTarget(b);
                                            setReviewRating(5);
                                            setReviewComment('');
                                            setReviewError('');
                                          }}
                                          className="px-3.5 py-2 rounded-xl bg-[#B4532A] hover:bg-[#9B4420] text-white text-xs font-semibold transition-colors cursor-pointer shadow-xs whitespace-nowrap"
                                        >
                                          Đánh giá phòng
                                        </button>
                                      )
                                    )}

                                    {['confirmed', 'checked_in'].includes(b.booking_status) ? (
                                      <button
                                        onClick={() => openDetail(b.id)}
                                        className="px-4 py-2 rounded-xl bg-[#B4532A] hover:bg-[#9B4420] text-white text-xs font-semibold transition-colors cursor-pointer shadow-xs whitespace-nowrap"
                                      >
                                        Hướng dẫn nhận phòng
                                      </button>
                                    ) : b.can_continue && onResumeCheckout ? (
                                      <button
                                        onClick={() => continueBooking(b.id)}
                                        disabled={resuming !== null}
                                        className="px-4 py-2 rounded-xl bg-[#B4532A] hover:bg-[#9B4420] text-white text-xs font-semibold transition-colors cursor-pointer shadow-xs whitespace-nowrap"
                                      >
                                        {resuming === b.id ? 'Đang mở…' : 'Tiếp tục thanh toán'}
                                      </button>
                                    ) : (
                                      <button
                                        onClick={() => (onRebook ? onRebook(b) : onBookRoom())}
                                        className="px-3.5 py-2 rounded-xl bg-[#FAF0E6] hover:bg-[#F3E2D0] text-[#A84A24] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                                      >
                                        Đặt lại
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {total > 10 && (
                      <nav className="flex items-center justify-center gap-4 pt-2 text-xs" aria-label="Phân trang booking">
                        <button
                          disabled={page === 1 || loading}
                          onClick={() => setPage(value => Math.max(1, value - 1))}
                          className="px-3 py-1.5 rounded-lg border border-[#DFD7CE] bg-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                          ← Trang trước
                        </button>
                        <span className="text-[#71675E]">Trang {page} / {Math.ceil(total / 10)}</span>
                        <button
                          disabled={page * 10 >= total || loading}
                          onClick={() => setPage(value => value + 1)}
                          className="px-3 py-1.5 rounded-lg border border-[#DFD7CE] bg-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                          Trang sau →
                        </button>
                      </nav>
                    )}
                  </div>
                )}

                {/* ================================================================= */}
                {/* TAB 2: ƯU ĐÃI                                                       */}
                {/* ================================================================= */}
                {section === 'vouchers' && mode === 'account' && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="text-base font-bold text-[#241C18]">Ưu đãi đang chạy</h2>
                        <p className="text-xs text-[#71675E] mt-1">Chọn mã để áp dụng cho lần đặt phòng tiếp theo.</p>
                      </div>
                      <span className="text-xs text-[#71675E]">{vouchersLoading ? 'Đang tải…' : `${vouchers.length} mã`}</span>
                    </div>

                    {vouchersLoading ? (
                      <div className="p-10 text-center text-xs text-[#71675E]">Đang tải ưu đãi…</div>
                    ) : voucherError ? (
                      <div className="rounded-xl border border-[#F5C2C2] bg-[#FDF2F2] p-3 text-xs text-[#A83232]">{voucherError}</div>
                    ) : !vouchers.length ? (
                      <div className="p-10 text-center rounded-2xl border border-dashed border-[#DFD7CE] space-y-3">
                        <h3 className="text-sm font-bold text-[#241C18]">Chưa có mã ưu đãi</h3>
                        <p className="text-xs text-[#71675E]">Bạn vẫn có thể đặt phòng với giá hiện tại.</p>
                        <button onClick={onBookRoom} className="px-5 py-2.5 rounded-xl bg-[#A65330] text-white text-xs font-bold">Tìm phòng</button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {vouchers.map(voucher => (
                          <article key={voucher.id} className="rounded-2xl border border-[#E9DED2] bg-[#FCF8F2] p-4 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-sm font-bold text-[#A65330]">{voucher.code}</span>
                              <span className="text-[10px] text-[#8C8278]">HSD: {voucherDate(voucher.end_date)}</span>
                            </div>
                            <h3 className="text-sm font-bold text-[#241C18]">{voucher.title}</h3>
                            <p className="text-xs text-[#71675E]">{describeVoucher(voucher)}</p>
                            <button onClick={() => useVoucher(voucher.code)} className="w-full py-2 rounded-xl border border-[#D9C7B3] bg-white text-xs font-semibold text-[#A65330] hover:bg-[#FAF3EA] cursor-pointer">Dùng cho đơn mới</button>
                          </article>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* ================================================================= */}
                {/* TAB 3: HỒ SƠ CÁ NHÂN                                              */}
                {/* ================================================================= */}
                {section === 'profile' && mode === 'account' && (
                  <CustomerProfileForm
                    key={profile.id}
                    profile={profile}
                    welcome={welcome}
                    onSaved={updated => { setProfile(updated); setWelcome(false); }}
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL LỊCH SỬ VÍ */}
      {showHistoryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-xl space-y-4 border border-[#E5DDD2]">
            <div className="flex items-center justify-between pb-3 border-b border-[#F0EAE1]">
              <h3 className="font-serif font-bold text-base text-[#241C18]">Lịch sử Ví Thành Viên</h3>
              <button
                onClick={() => setShowHistoryModal(false)}
                className="w-7 h-7 rounded-full bg-[#FAF6F0] flex items-center justify-center text-xs text-[#71675E] hover:text-black cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 py-2 text-xs text-[#554E48]">
              <div className="flex items-center justify-between p-3 rounded-xl bg-[#FAF6F0]">
                <div>
                  <div className="font-semibold text-[#241C18]">Số dư khả dụng</div>
                  <div className="text-[11px] text-[#8C8278]">Bảo chứng bởi cổng PayOS</div>
                </div>
                <div className="font-serif font-bold text-sm text-[#241C18]">
                  {formatVND(profile?.wallet_available || 0)}
                </div>
              </div>

              <p className="text-[11px] text-[#8C8278] leading-relaxed">
                Khi cơ sở hủy do bảo trì hoặc tạm đóng, bạn nhận email xin lỗi và được hoàn đủ 100% khoản đã thanh toán vào ví. Khi bạn gửi yêu cầu hủy đơn hoặc đổi phòng hợp lệ, số tiền được duyệt sẽ tự động hoàn trả vào ví thành viên này để trừ trực tiếp cho các kỳ nghỉ tiếp theo.
              </p>
            </div>

            <div className="max-h-[32vh] overflow-y-auto text-xs">
              {historyError?'Không tải được giao dịch.':!historyLines?'Đang tải…':!historyLines.length?'Chưa có giao dịch ví.':historyLines.map(line=><div className="flex justify-between gap-3 border-t py-2" key={line.id}>
              <span>#{line.booking_code}<br/>{formatDateTime(line.created_at)}</span>
              <b className={line.type==='refund'?'text-emerald-800':'text-stone-700'}>{line.type==='refund'?'+':'−'}{formatVND(Number(line.amount))}</b></div>)}
            </div>
            <button
              onClick={() => setShowHistoryModal(false)}
              className="w-full py-2.5 rounded-xl bg-[#1C1714] text-white text-xs font-semibold cursor-pointer"
            >
              Đã hiểu
            </button>
          </div>
        </div>
      )}

      {reviewTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4" onClick={() => !reviewBusy && setReviewTarget(null)}>
          <div className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4 border border-[#E5DDD5]" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[#F2EDE7] pb-3">
              <div>
                <h4 className="font-serif font-bold text-base text-[#241C18]">
                  {reviewTarget.review ? 'Đánh giá của bạn' : 'Đánh giá phòng'}
                </h4>
                <p className="text-xs text-[#8C8278] mt-0.5">
                  #{reviewTarget.booking_code} · {reviewTarget.rooms?.map(r => r.room_type_name).filter(Boolean).join(', ') || reviewTarget.apartment_name}
                </p>
              </div>
              <button
                type="button"
                disabled={reviewBusy}
                onClick={() => setReviewTarget(null)}
                className="text-xs font-semibold text-[#8C8278] hover:text-[#241C18] cursor-pointer"
              >
                Đóng ✕
              </button>
            </div>

            {reviewTarget.review ? (
              <div className="space-y-3 text-sm text-[#3A322C]">
                <div className="text-[#B4532A] font-bold">
                  {'★'.repeat(reviewTarget.review.rating)}{'☆'.repeat(Math.max(0, 5 - reviewTarget.review.rating))}{' '}
                  <span className="text-xs text-[#71675E] font-medium">({reviewTarget.review.rating}/5 sao)</span>
                </div>
                <p className="p-3 rounded-xl bg-[#FAF8F5] border border-[#EDE6DE] text-xs leading-relaxed">
                  {reviewTarget.review.comment}
                </p>
                {reviewTarget.review.admin_reply && (
                  <div className="p-3 rounded-xl bg-[#EAF5EF] border border-[#CDE8D8] text-xs text-[#245C3C]">
                    <strong>Phản hồi từ Homestay:</strong> {reviewTarget.review.admin_reply}
                  </div>
                )}
              </div>
            ) : (
              <form
                className="space-y-4"
                onSubmit={async e => {
                  e.preventDefault();
                  setReviewBusy(true);
                  setReviewError('');
                  try {
                    const res = await customerService.submitReview(
                      reviewTarget.id,
                      { rating: reviewRating, comment: reviewComment.trim() },
                      mode,
                    );
                    const savedReview = res.review || {
                      id: Date.now(),
                      rating: reviewRating,
                      comment: reviewComment.trim(),
                      created_at: new Date().toISOString(),
                    };
                    setItems(prev => prev.map(item => (item.id === reviewTarget.id ? { ...item, review: savedReview } : item)));
                    setReviewTarget(null);
                    setReviewComment('');
                  } catch (err) {
                    setReviewError(customerError(err));
                  } finally {
                    setReviewBusy(false);
                  }
                }}
              >
                <div>
                  <label className="block text-xs font-semibold text-[#3A322C] mb-2">Mức độ hài lòng (1–5 sao)</label>
                  <div className="flex items-center gap-2">
                    {[1, 2, 3, 4, 5].map(star => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setReviewRating(star)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                          reviewRating >= star
                            ? 'bg-[#B4532A] text-white border-[#B4532A]'
                            : 'bg-white text-[#71675E] border-[#DFD7CE] hover:bg-[#FAF8F5]'
                        }`}
                      >
                        {star} ★
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="account-review-comment" className="block text-xs font-semibold text-[#3A322C] mb-1.5">
                    Nhận xét của bạn
                  </label>
                  <textarea
                    id="account-review-comment"
                    required
                    minLength={5}
                    rows={3}
                    value={reviewComment}
                    onChange={e => setReviewComment(e.target.value)}
                    disabled={reviewBusy}
                    placeholder="Chia sẻ trải nghiệm của bạn về phòng và dịch vụ (tối thiểu 5 ký tự)..."
                    className="w-full rounded-xl border border-[#DFD7CE] px-3 py-2 text-xs text-[#241C18] focus:outline-none focus:border-[#B4532A]"
                  />
                </div>

                {reviewError && <p className="text-xs text-[#B85429] bg-[#FDF0E9] px-3 py-2 rounded-xl">{reviewError}</p>}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={reviewBusy}
                    onClick={() => setReviewTarget(null)}
                    className="px-4 py-2 rounded-xl border border-[#DFD7CE] text-xs font-semibold text-[#3A322C] cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={reviewBusy || reviewComment.trim().length < 5}
                    className="px-4 py-2 rounded-xl bg-[#B4532A] hover:bg-[#9B4420] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                  >
                    {reviewBusy ? 'Đang gửi…' : 'Gửi đánh giá'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
