import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { customerError, customerService, CustomerBooking, CustomerProfile, CustomerScope, VoucherPublic } from '../services/customerService';
import './customer-account.css';
import { clearCustomerToken, getCustomerToken } from '../services/customerSession';
import { useCustomerToken } from '../hooks/useCustomerToken';
import { CustomerProfileForm } from '../components/CustomerProfileForm';
import { CustomerAccessForm } from '../components/CustomerAccessForm';

type Section = 'bookings' | 'vouchers' | 'profile';
const statuses: Record<string, string> = { draft: 'Chờ hoàn tất thông tin', pending_payment: 'Chờ thanh toán', confirmed: 'Đã xác nhận', checked_in: 'Đang lưu trú', checked_out: 'Đã trả phòng', expired: 'Hết hạn', cancelled: 'Đã hủy' };
const paymentLabels: Record<string, string> = { unpaid: 'Chưa thanh toán', partial: 'Thanh toán một phần', paid: 'Đã thanh toán' };
const money = (n: number) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(n);
const date = (s: string) => new Date(s).toLocaleString('vi-VN', { timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short' });
const voucherDate = (s?: string | null) => s ? new Date(s).toLocaleDateString('vi-VN') : 'Không giới hạn';
const describeVoucher = (voucher: VoucherPublic) => {
  const parts = [voucher.discount_type === 'percentage' ? `Giảm ${voucher.discount_value}%` : `Giảm ${Math.round(voucher.discount_value).toLocaleString('vi-VN')}đ`];
  if (voucher.max_discount_amount > 0) parts.push(`tối đa ${Math.round(voucher.max_discount_amount).toLocaleString('vi-VN')}đ`);
  if (voucher.min_order_value > 0) parts.push(`đơn từ ${Math.round(voucher.min_order_value).toLocaleString('vi-VN')}đ`);
  return parts.join(' · ');
};

interface Props { onGoHome: () => void; onBookRoom: () => void; initialMode?: CustomerScope; onResumeCheckout?: (id: number, scope: CustomerScope) => Promise<void> }

const readInitialSection = (): Section => {
  const stateSection = window.history.state?.accountSection;
  if (stateSection === 'profile' || stateSection === 'vouchers') return stateSection;
  const querySection = new URLSearchParams(window.location.search).get('section');
  return querySection === 'profile' || querySection === 'vouchers' ? querySection : 'bookings';
};

export const CustomerAccountPage: React.FC<Props> = ({ onGoHome, onBookRoom, onResumeCheckout, initialMode = getCustomerToken('account') || window.location.pathname === '/account' ? 'account' : 'lookup' }) => {
  const [section, setSection] = useState<Section>(readInitialSection);
  const [welcome, setWelcome] = useState(() => !!window.history.state?.accountWelcome || new URLSearchParams(window.location.search).get('welcome') === '1');
  const [mode, setMode] = useState<CustomerScope>(initialMode);
  const token = useCustomerToken(mode);
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [items, setItems] = useState<CustomerBooking[]>([]); const [total, setTotal] = useState(0);
  const [status, setStatus] = useState(''); const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [vouchers, setVouchers] = useState<VoucherPublic[]>([]);
  const [vouchersLoading, setVouchersLoading] = useState(false);
  const [voucherError, setVoucherError] = useState('');
  const [activationBooking, setActivationBooking] = useState<{ id: number; code: string } | null>(null);
  const [activationBusy, setActivationBusy] = useState(false);
  const [activationError, setActivationError] = useState('');
  const [resuming, setResuming] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    if (!token) { setProfile(null); setItems([]); setLoading(false); return; }
    setProfile(null); setItems([]);
    setLoading(true);
    customerService.me(mode).then(data => { if (active) setProfile(data.customer); })
      .catch(err => { if (active && !(axios.isAxiosError(err) && err.response?.status === 401)) setError(customerError(err)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token, mode]);

  useEffect(() => {
    if (!profile) return;
    let active = true;
    setLoading(true); setError(''); setItems([]);
    customerService.list(status, page, mode).then(data => { if (active) { setItems(data.items); setTotal(data.total); } })
      .catch(err => { if (!active) return; if (axios.isAxiosError(err) && err.response?.status === 401) { clearCustomerToken(undefined, mode); setProfile(null); } setError(customerError(err)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [profile, status, page, refresh, mode]);

  useEffect(() => {
    if (section !== 'vouchers' || mode !== 'account' || !profile) return;
    let active = true;
    setVouchersLoading(true); setVoucherError('');
    customerService.listVouchers()
      .then(rows => { if (active) setVouchers(Array.isArray(rows) ? rows : []); })
      .catch(() => { if (active) setVoucherError('Không tải được danh sách ưu đãi. Vui lòng thử lại sau.'); })
      .finally(() => { if (active) setVouchersLoading(false); });
    return () => { active = false; };
  }, [section, mode, profile]);

  useEffect(() => {
    if (mode !== 'lookup' || !profile) { setActivationBooking(null); return; }
    let active = true;
    customerService.list('', 1, 'lookup')
      .then(data => {
        const paid = data.items.find(booking => booking.payment_status === 'paid' || booking.payments?.some(payment => payment.status === 'paid'));
        if (active) setActivationBooking(paid ? { id: paid.id, code: paid.booking_code } : null);
      })
      .catch(() => { if (active) setActivationBooking(null); });
    return () => { active = false; };
  }, [mode, profile]);

  const createAccount = async () => {
    if (!activationBooking) return;
    setActivationBusy(true); setActivationError(''); setError('');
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

  const logout = async () => {
    setError('');
    try { await customerService.logout(mode); } catch (err) { setError(customerError(err)); }
    setProfile(null); setItems([]); setPage(1); setWelcome(false);
  };
  const openDetail = (id: number) => { onResumeCheckout?.(id, mode).catch(err => setError(customerError(err))); };
  const continueBooking = async (id: number) => {
    if (!onResumeCheckout || resuming) return;
    setResuming(id); setError('');
    try { await onResumeCheckout(id, mode); } catch (err) { setError(customerError(err)); }
    finally { setResuming(null); }
  };
  const useVoucher = (code: string) => {
    sessionStorage.setItem('pending_voucher_code', code.trim().toUpperCase());
    onBookRoom();
  };

  return <main className="customer-account"><div className="ca-container">
    <button className="ca-back" onClick={onGoHome}>← Trang chủ</button>
    <header className="ca-header">
      <div>
        <h1>{profile ? (mode === 'account' ? 'Tài khoản của bạn' : 'Đơn đặt phòng của bạn') : 'Đăng nhập hoặc tra cứu'}</h1>
        <p className="ca-muted">{profile ? `${profile.full_name} · ${profile.email}` : 'Đồi Bông Gòn · Tìm lại những chuyến đi của bạn.'}</p>
      </div>
      {profile && <button className="ca-button ca-secondary" onClick={logout}>Đăng xuất</button>}
    </header>

    {welcome && mode === 'account' && profile && <p className="ca-notice" role="status">Tài khoản đã được tạo. Vui lòng kiểm tra và xác nhận thông tin bên dưới.</p>}
        {profile && (
      <section className="bg-gradient-to-r from-[#FAF6F0] via-[#F7EFE6] to-[#F2E5D5] border border-[#DFCBB5] rounded-2xl p-5 mb-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-[#C4572E]/15 text-[#C4572E] flex items-center justify-center text-2xl font-bold flex-shrink-0 shadow-inner">
            💳
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#A84A24]">Số dư ví tài khoản</span>
              <span className="text-[10px] bg-[#E8D6C0] text-[#5C3D2E] px-2 py-0.5 rounded-full font-medium">Hoàn tiền tự động</span>
            </div>
            <div className="text-2xl md:text-3xl font-serif font-bold text-[#241C18] mt-0.5">
              {money(profile.wallet_available || 0)}
            </div>
            <p className="text-xs text-[#71675E] mt-1">
              Số dư được hoàn từ các đơn hủy/đổi phòng hợp lệ. Bạn có thể dùng trực tiếp để thanh toán hoặc trừ vào lần đặt tiếp theo (phần thiếu thanh toán tiếp qua PayOS).
            </p>
          </div>
        </div>
        <button
          onClick={onBookRoom}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#C4572E] text-white font-semibold text-sm hover:bg-[#AB4720] transition-colors shadow-sm self-start md:self-auto cursor-pointer"
        >
          Đặt phòng dùng số dư →
        </button>
      </section>
    )}
    {error && (mode === 'account' || profile) && <div className="ca-alert" role="alert">{error}</div>}

    {!profile ? <section className="ca-auth" aria-busy={loading}>
      <div className="ca-auth-copy">
        <h2>Tài khoản cho những chuyến đi.</h2>
        <p>Đăng nhập bằng email và mã xác thực để xem đơn, thanh toán, mã PIN và gửi yêu cầu hỗ trợ cho kỳ lưu trú.</p>
        <p>Không cần mật khẩu. Nếu email chưa có tài khoản, hệ thống vẫn cho bạn tra cứu các đơn đã đặt.</p>
      </div>
      <div className="ca-panel">
        {loading ? <p role="status">Đang kiểm tra phiên đăng nhập…</p> : <CustomerAccessForm onAuthenticated={data => { setProfile(data.customer); setMode(data.scope); setSection('bookings'); setWelcome(false); }} />}
      </div>
    </section> : <>
      <nav className="ca-tabs ca-account-tabs" aria-label="Quản lý tài khoản">
        <button aria-pressed={section === 'bookings'} onClick={() => setSection('bookings')}>{mode === 'account' ? 'Đơn đặt phòng' : 'Các đơn đã tra cứu'}</button>
        {mode === 'account' && <button aria-pressed={section === 'vouchers'} onClick={() => setSection('vouchers')}>Ưu đãi</button>}
        {mode === 'account' && <button aria-pressed={section === 'profile'} onClick={() => setSection('profile')}>Thông tin cá nhân</button>}
        <button onClick={onBookRoom}>Đặt phòng mới</button>
      </nav>

      {mode === 'lookup' && (activationBooking ? <section className="ca-panel ca-account-upgrade">
        <div>
          <h2>Tạo tài khoản từ đơn đã thanh toán</h2>
          <p className="ca-muted">Đơn <strong>{activationBooking.code}</strong> đã thanh toán. Tạo tài khoản để lần đặt sau thông tin được điền sẵn, không phải nhập lại.</p>
          {activationError && <p className="ca-alert" role="alert">{activationError}</p>}
        </div>
        <button className="ca-button" onClick={createAccount} disabled={activationBusy}>{activationBusy ? 'Đang tạo tài khoản…' : 'Tạo tài khoản'}</button>
      </section> : <p className="ca-notice">Bạn đang tra cứu bằng email người đặt. Tài khoản được tạo sau khi đơn đầu tiên được thanh toán; khi đó thông tin sẽ được điền sẵn cho lần đặt sau.</p>)}

      {section === 'profile' && mode === 'account' ? <CustomerProfileForm key={profile.id} profile={profile} welcome={welcome} onSaved={customer => { setProfile(customer); setWelcome(false); }} /> : section === 'vouchers' && mode === 'account' ? <section className="ca-list" aria-busy={vouchersLoading}>
        <div className="ca-section-title"><h2>Ưu đãi đang chạy</h2><span>{vouchersLoading ? 'Đang tải…' : `${vouchers.length} mã`}</span></div>
        {voucherError && <div className="ca-alert" role="alert">{voucherError}</div>}
        {vouchersLoading ? <p className="ca-empty" role="status">Đang tải ưu đãi…</p> : !vouchers.length ? <div className="ca-empty"><h3>Chưa có mã ưu đãi</h3><p>Hiện chưa có mã khuyến mãi đang chạy. Bạn vẫn có thể đặt phòng với giá hiện tại.</p><button className="ca-button" onClick={onBookRoom}>Tìm phòng</button></div> : vouchers.map(voucher => <article key={voucher.id} className="ca-voucher">
          <div className="ca-row"><span className="ca-code">{voucher.code}</span><span className="ca-muted">HSD: {voucherDate(voucher.end_date)}</span></div>
          <h3>{voucher.title}</h3>
          <p className="ca-muted">{describeVoucher(voucher)}</p>
          <div className="ca-actions ca-booking-actions"><button className="ca-button ca-secondary" onClick={() => useVoucher(voucher.code)}>Dùng cho đơn mới</button></div>
        </article>)}
      </section> : <>
        <div className="ca-toolbar"><label htmlFor="booking-status">Trạng thái booking <select id="booking-status" value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}><option value="">Tất cả</option>{Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><button className="ca-link" onClick={() => { setRefresh(value => value + 1); customerService.me(mode).then(data => setProfile(data.customer)).catch(() => {}); }} disabled={loading}>Làm mới</button></div>
        <div className="ca-workspace ca-workspace-list"><section className="ca-list" aria-label="Danh sách booking" aria-busy={loading}><div className="ca-section-title"><h2>Các đơn đặt phòng</h2><span>{loading ? 'Đang tải…' : `${total} đơn`}</span></div>
          {loading ? <p className="ca-empty" role="status">Đang tải booking…</p> : !items.length ? <div className="ca-empty"><h3>{error ? 'Chưa tải được booking' : 'Chưa có booking phù hợp'}</h3><p>{error ? 'Vui lòng thử làm mới danh sách.' : 'Booking liên kết theo email người đặt. Nếu đặt hộ, hãy dùng email đứng tên đặt phòng.'}</p><button className="ca-button" onClick={onBookRoom}>Tìm phòng cho chuyến đi</button></div> : items.map(booking => <article key={booking.id} className="ca-booking">
            <div className="ca-row"><span className="ca-code">{booking.booking_code}</span><span className={`ca-status ca-status-${booking.booking_status}`}>{statuses[booking.booking_status] || booking.booking_status}</span></div><h3>{booking.apartment_name || 'Chưa có chi nhánh'}</h3><p className="ca-muted">{booking.rooms.map(room => room.room_type_name || 'Loại phòng').join(' · ') || 'Chưa phân phòng'}</p><p className="ca-dates">{date(booking.booked_start_time)} → {date(booking.booked_end_time)}</p><div className="ca-row"><div><strong>{money(booking.total_price)}</strong><span className="ca-payment">{paymentLabels[booking.payment_status]}</span></div><div className="ca-actions ca-booking-actions">{booking.can_continue && onResumeCheckout && <button className="ca-button" disabled={resuming !== null} onClick={() => continueBooking(booking.id)}>{resuming === booking.id ? 'Đang mở đơn…' : booking.booking_status === 'draft' ? 'Hoàn tất thông tin' : 'Tiếp tục thanh toán'}</button>}<button className="ca-button ca-secondary" onClick={() => openDetail(booking.id)}>Xem chi tiết</button></div></div>
          </article>)}
          {total > 10 && <nav className="ca-pagination" aria-label="Phân trang booking"><button className="ca-link" disabled={page === 1 || loading} onClick={() => setPage(page - 1)}>Trang trước</button><span>Trang {page} / {Math.ceil(total / 10)}</span><button className="ca-link" disabled={page * 10 >= total || loading} onClick={() => setPage(page + 1)}>Trang sau</button></nav>}
        </section></div>
      </>}
    </>}
  </div></main>;
};

