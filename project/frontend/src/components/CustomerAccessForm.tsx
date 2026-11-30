import React, { useEffect, useRef, useState } from 'react';
import { customerError, customerService, CustomerProfile, CustomerScope } from '../services/customerService';

export function CustomerAccessForm({ onAuthenticated }: { onAuthenticated: (data: { customer: CustomerProfile; scope: CustomerScope }) => void }) {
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
      // Gửi mã OTP với purpose 'account' để luôn đăng nhập được vào tài khoản & ví tiền
      const data = await customerService.requestOtp(target, 'account');
      setEmail(target);
      setCode(data.dev_code || '');
      setSent(true);
      setCooldown(data.retry_after || 60);
      setNotice(data.message || `Mã xác thực đã được gửi đến ${target}`);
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
      setError('Vui lòng nhập đủ 6 chữ số trong email hoặc mã hiển thị.');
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

  return <div className="ca-access">
    <div className="ca-row"><h2>Đăng nhập / Tra cứu tài khoản</h2></div>
    <p className="ca-muted">
      Nhập email của bạn để nhận mã xác thực OTP. Đăng nhập để quản lý đơn phòng, kiểm tra số dư ví hoàn tiền và sử dụng số dư để thanh toán cho các kỳ lưu trú.
    </p>
    <form onSubmit={send} className="ca-form" aria-busy={busy}>
      <label htmlFor="customer-email">Địa chỉ Email của bạn</label>
      <input
        ref={emailInput}
        id="customer-email"
        name="email"
        type="email"
        autoComplete="email"
        maxLength={254}
        required
        value={email}
        disabled={busy || sent}
        onChange={event => { setEmail(event.target.value); setNotice(''); setError(''); }}
        placeholder="ví dụ: khachhang@gmail.com"
      />
      {!sent
        ? <button className="ca-button" disabled={busy || cooldown > 0}>{busy ? 'Đang gửi mã…' : cooldown ? `Gửi lại sau ${cooldown}s` : 'Nhận mã xác thực OTP'}</button>
        : <div className="ca-actions">
            <button className="ca-link" type="button" disabled={busy} onClick={() => { setSent(false); setCode(''); setNotice(''); setError(''); }}>Đổi email</button>
            <button className="ca-link" type="button" disabled={busy || cooldown > 0} onClick={() => send()}>{cooldown ? `Gửi lại sau ${cooldown}s` : 'Gửi lại mã OTP'}</button>
          </div>}
    </form>

    {sent && <form onSubmit={verify} className="ca-form ca-otp" noValidate>
      <label htmlFor="customer-otp">Nhập mã xác thực gồm 6 chữ số</label>
      <input
        ref={otpInput}
        id="customer-otp"
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={code}
        disabled={busy}
        aria-describedby="customer-otp-note"
        onChange={event => { setCode(event.target.value.replace(/\D/g, '').slice(0, 6)); setError(''); }}
        onPaste={event => {
          const digits = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
          if (digits) { event.preventDefault(); setCode(digits); setError(''); }
        }}
        placeholder="123456"
      />
      <p id="customer-otp-note" className="ca-muted">Dùng 6 chữ số trong email hoặc mã gợi ý trên màn hình. Mã có hiệu lực 5 phút.</p>
      <button type="submit" className="ca-button" disabled={busy}>{busy ? 'Đang xác thực…' : 'Xác thực & Vào tài khoản'}</button>
    </form>}

    {error && <p className="ca-alert" role="alert">{error}</p>}
    {notice && <p className="ca-notice" role="status">{notice}</p>}
    <p className="ca-small">Hệ thống đăng nhập bảo mật bằng mã OTP không cần mật khẩu. An toàn và tiện lợi.</p>
  </div>;
}
