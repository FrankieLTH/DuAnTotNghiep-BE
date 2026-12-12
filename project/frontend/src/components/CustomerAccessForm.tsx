import React, { useEffect, useRef, useState } from 'react';
import { customerError, customerService, CustomerProfile, CustomerScope } from '../services/customerService';

export function CustomerAccessForm({ onAuthenticated }: { onAuthenticated: (data: { customer: CustomerProfile; scope: CustomerScope }) => void }) {
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const emailInput = useRef<HTMLInputElement>(null);
  const otpInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!cooldown) return;
    const timer = window.setTimeout(() => setCooldown(value => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  useEffect(() => {
    if (sent) otpInput.current?.focus();
  }, [sent]);

  const send = async (event?: React.FormEvent) => {
    event?.preventDefault();
    setError(''); setNotice('');
    const target = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target)) {
      setError('Vui lòng nhập địa chỉ email hợp lệ.');
      return;
    }
    setBusy(true);
    try {
      if (tab === 'login') {
        const check = await customerService.lookupCheck(target);
        if (!check.has_bookings && !check.has_customer) {
          setError('Email này chưa có tài khoản hoặc đơn đặt phòng. Hãy chọn Đăng ký thành viên.');
          return;
        }
      }
      const data = await customerService.requestOtp(target, 'account');
      setEmail(target);
      // TUYỆT ĐỐI ĐỂ TRỐNG Ô OTP ĐỂ NGƯỜI DÙNG TỰ NHẬP TAY TỪ EMAIL
      setCode('');
      setSent(true);
      setCooldown(data.retry_after || 60);
      setNotice('Mã xác thực đã được gửi đến email của bạn. Vui lòng kiểm tra hộp thư.');
    } catch (err) {
      setError(customerError(err));
    } finally {
      setBusy(false);
    }
  };

  const verify = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(''); setNotice('');
    const submittedCode = code.replace(/\D/g, '');
    if (!/^\d{6}$/.test(submittedCode)) {
      setError('Vui lòng nhập đủ 6 chữ số mã xác thực từ email.');
      return;
    }
    setBusy(true);
    try {
      const data = await customerService.verifyOtp(email, 'account', submittedCode);
      if (!data.customer) {
        setSent(false);
        setNotice('Xác thực email thành công nhưng chưa tìm thấy hồ sơ tài khoản.');
        return;
      }
      onAuthenticated({ customer: data.customer, scope: data.scope || 'account' });
    } catch (err) {
      setError(customerError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="w-full">
      {/* 2 Tabs chuyển đổi phía trên card */}
      <div className="flex items-center bg-[#F4EFEA] p-1 rounded-2xl mb-6">
        <button
          type="button"
          onClick={() => { setTab('login'); setError(''); setNotice(''); }}
          className={`flex-1 py-2 text-xs font-semibold rounded-xl transition-all cursor-pointer ${
            tab === 'login'
              ? 'bg-white text-[#241C18] shadow-xs'
              : 'text-[#82786F] hover:text-[#241C18]'
          }`}
        >
          Đăng nhập &amp; Tra cứu
        </button>
        <button
          type="button"
          onClick={() => { setTab('register'); setError(''); setNotice(''); }}
          className={`flex-1 py-2 text-xs font-semibold rounded-xl transition-all cursor-pointer ${
            tab === 'register'
              ? 'bg-white text-[#241C18] shadow-xs'
              : 'text-[#82786F] hover:text-[#241C18]'
          }`}
        >
          Đăng ký thành viên
        </button>
      </div>

      {/* Tiêu đề & Mô tả */}
      <div className="mb-5">
        <h2 className="text-2xl font-serif font-bold text-[#241C18]">
          {sent ? 'Nhập mã xác thực OTP' : tab === 'login' ? 'Đăng nhập & Tra cứu' : 'Đăng ký thành viên mới'}
        </h2>
        <p className="text-xs text-[#71675E] mt-1.5 leading-relaxed">
          {sent
            ? `Vui lòng nhập 6 chữ số đã được gửi tới email ${email}`
            : tab === 'login'
            ? 'Nhập email để quản lý đặt phòng và ví hoàn tiền'
            : 'Đăng ký nhanh chóng bằng email, không cần ghi nhớ mật khẩu'}
        </p>
      </div>

      {/* Thông báo kết quả / lỗi */}
      {error && (
        <div className="mb-4 p-3 rounded-xl bg-[#FDF2F2] border border-[#F5C2C2] text-[#A83232] text-xs flex items-center gap-2">
          <span>⚠️</span>
          <span>{error}</span>
        </div>
      )}

      {notice && !error && (
        <div className="mb-4 p-3 rounded-xl bg-[#EDF5F1] border border-[#C6E7D2] text-[#2A694E] text-xs flex items-center gap-2">
          <span>✓</span>
          <span>{notice}</span>
        </div>
      )}

      {!sent ? (
        /* BƯỚC 1: NHẬP EMAIL */
        <form onSubmit={send} className="space-y-4">
          <div>
            <label htmlFor="customer-email" className="block text-[11px] font-bold uppercase tracking-wider text-[#71675E] mb-1.5">
              ĐỊA CHỈ EMAIL
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 text-sm">
                ✉
              </span>
              <input
                ref={emailInput}
                id="customer-email"
                name="email"
                type="email"
                autoComplete="email"
                maxLength={254}
                required
                value={email}
                disabled={busy}
                onChange={event => { setEmail(event.target.value); setNotice(''); setError(''); }}
                placeholder="ví dụ: demo-contact-18@example.test"
                className="w-full pl-9 pr-4 py-3 rounded-xl border border-[#DFD7CE] bg-[#FAF8F5] text-sm text-[#241C18] outline-none transition-all focus:border-[#A65330] focus:bg-white focus:ring-1 focus:ring-[#A65330] placeholder:text-gray-400"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy || cooldown > 0}
            className="w-full py-3.5 px-6 rounded-xl bg-[#A65330] hover:bg-[#8F4425] text-white font-semibold text-sm transition-all duration-200 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer"
          >
            {busy ? (
              <>
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                <span>Đang gửi mã OTP…</span>
              </>
            ) : cooldown ? (
              `Gửi lại sau ${cooldown}s`
            ) : (
              'Tiếp tục nhận mã OTP →'
            )}
          </button>

          <div className="text-center pt-2">
            <span className="text-xs text-[#71675E]">
              {tab === 'login' ? 'Chưa có tài khoản Đồi Bông Gòn? ' : 'Đã có tài khoản? '}
            </span>
            <button
              type="button"
              onClick={() => { setTab(tab === 'login' ? 'register' : 'login'); setError(''); setNotice(''); }}
              className="text-xs font-semibold text-[#A65330] hover:underline"
            >
              {tab === 'login' ? 'Đăng ký ngay' : 'Đăng nhập ngay'}
            </button>
          </div>
        </form>
      ) : (
        /* BƯỚC 2: NHẬP MÃ OTP (BẮT BUỘC NGƯỜI DÙNG TỰ GÕ TAY) */
        <form onSubmit={verify} className="space-y-4" noValidate>
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="customer-otp" className="block text-[11px] font-bold uppercase tracking-wider text-[#71675E]">
                MÃ XÁC THỰC OTP
              </label>
              <button
                type="button"
                onClick={() => { setSent(false); setCode(''); setNotice(''); setError(''); }}
                className="text-xs text-[#A65330] hover:underline"
              >
                Đổi email khác
              </button>
            </div>

            <input
              ref={otpInput}
              id="customer-otp"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              disabled={busy}
              onChange={event => { setCode(event.target.value.replace(/\D/g, '').slice(0, 6)); setError(''); }}
              placeholder="Nhập 6 chữ số từ email"
              className="w-full py-3.5 px-4 text-center font-mono text-xl tracking-[0.3em] font-bold rounded-xl border border-[#DFD7CE] bg-[#FAF8F5] text-[#241C18] outline-none transition-all focus:border-[#A65330] focus:bg-white focus:ring-2 focus:ring-[#A65330]/15 placeholder:text-gray-400 placeholder:text-sm placeholder:tracking-normal placeholder:font-sans"
            />
            <p className="text-[11px] text-[#8C7E74] mt-1.5">
              Vui lòng mở email kiểm tra hộp thư đến (hoặc hòm thư rác/Spam) và nhập mã 6 số vào đây.
            </p>
          </div>

          <button
            type="submit"
            disabled={busy || code.length < 6}
            className="w-full py-3.5 px-6 rounded-xl bg-[#A65330] hover:bg-[#8F4425] text-white font-semibold text-sm transition-all duration-200 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer"
          >
            {busy ? (
              <>
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                <span>Đang xác thực…</span>
              </>
            ) : (
              'Xác nhận mã OTP & Đăng nhập →'
            )}
          </button>

          <div className="text-center pt-1">
            <button
              type="button"
              disabled={busy || cooldown > 0}
              onClick={() => send()}
              className="text-xs text-[#71675E] hover:text-[#A65330] transition-colors disabled:opacity-50"
            >
              {cooldown ? `Chưa nhận được mã? Gửi lại sau ${cooldown}s` : 'Chưa nhận được mã? Bấm gửi lại'}
            </button>
          </div>
        </form>
      )}

      {/* Footer bảo mật chuẩn SSL */}
      <div className="mt-6 pt-4 border-t border-[#F0EAE1] flex items-center justify-center gap-1.5 text-[11px] text-[#8C7E74]">
        <span>🔒</span>
        <span>Bảo mật thông tin cá nhân chuẩn SSL 256-bit</span>
      </div>
    </div>
  );
}
