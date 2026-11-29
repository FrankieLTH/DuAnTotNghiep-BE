import React, { useState } from 'react';
import { customerError, customerService, CustomerProfile } from '../services/customerService';

const today = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);

export function CustomerProfileForm({ profile, welcome = false, onSaved }: { profile: CustomerProfile; welcome?: boolean; onSaved: (profile: CustomerProfile) => void }) {
  const [name, setName] = useState(profile.full_name);
  const [phone, setPhone] = useState(profile.phone || '');
  const [dateOfBirth, setDateOfBirth] = useState(profile.date_of_birth || '');
  const [idType, setIdType] = useState<'cccd' | 'passport' | ''>(profile.id_type || '');
  const [idNumber, setIdNumber] = useState(profile.id_number || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true); setError(''); setNotice('');

    const normalizedPhone = phone.replace(/[\s.-]/g, '');
    const normalizedId = idNumber.trim();
    if (normalizedPhone && !/^(?:0|\+84)\d{9}$/.test(normalizedPhone)) {
      setError('Số điện thoại cần bắt đầu bằng 0 hoặc +84 và có 10 chữ số.');
      setBusy(false);
      return;
    }
    if (!!idType !== !!normalizedId) {
      setError('Vui lòng nhập đủ loại và số giấy tờ, hoặc để trống cả hai.');
      setBusy(false);
      return;
    }
    if (idType === 'cccd' && normalizedId && !/^(?:\d{9}|\d{12})$/.test(normalizedId)) {
      setError('Số CCCD phải gồm 9 hoặc 12 chữ số.');
      setBusy(false);
      return;
    }
    if (idType === 'passport' && normalizedId && !/^[A-Za-z0-9]{6,15}$/.test(normalizedId)) {
      setError('Số hộ chiếu phải gồm 6–15 chữ cái hoặc chữ số.');
      setBusy(false);
      return;
    }

    try {
      const data = await customerService.updateProfile({
        full_name: name.trim(),
        phone: normalizedPhone,
        date_of_birth: dateOfBirth || null,
        id_type: idType || null,
        id_number: normalizedId || null,
      });
      const customer = data.customer;
      setName(customer.full_name);
      setPhone(customer.phone || '');
      setDateOfBirth(customer.date_of_birth || '');
      setIdType(customer.id_type || '');
      setIdNumber(customer.id_number || '');
      onSaved(customer);
      setNotice(welcome ? 'Đã xác nhận thông tin tài khoản.' : 'Đã lưu thông tin tài khoản.');
    } catch (err) {
      setError(customerError(err));
    } finally {
      setBusy(false);
    }
  };

  return <section className="ca-profile-layout" aria-labelledby="profile-heading">
    <div>
      <h2 id="profile-heading">Thông tin cá nhân</h2>
      <p className="ca-muted">Thông tin này được dùng để điền sẵn khi bạn đặt phòng. Email đã xác thực là địa chỉ sở hữu các booking của bạn.</p>
      <p className="ca-small">Ngày sinh và giấy tờ là thông tin khách lưu trú; bạn có thể bổ sung sau nếu đơn trước chưa có. Cần đổi email, vui lòng liên hệ lễ tân.</p>
    </div>
    <form className="ca-panel ca-form" onSubmit={save} aria-busy={busy}>
      <label htmlFor="profile-name">Họ và tên</label>
      <input id="profile-name" autoComplete="name" maxLength={150} required value={name} onChange={event => { setName(event.target.value); setNotice(''); }} disabled={busy} />

      <label htmlFor="profile-email">Email đã xác thực</label>
      <input id="profile-email" type="email" value={profile.email} readOnly aria-describedby="profile-email-note" />
      <p id="profile-email-note" className="ca-muted">Email được giữ cố định để bảo vệ quyền truy cập booking.</p>

      <label htmlFor="profile-phone">Số điện thoại</label>
      <input id="profile-phone" type="tel" autoComplete="tel" maxLength={30} value={phone} onChange={event => { setPhone(event.target.value); setNotice(''); }} disabled={busy} aria-describedby="profile-phone-note" />
      <p id="profile-phone-note" className="ca-muted">Có thể để trống; nhập số Việt Nam bắt đầu bằng 0 hoặc +84.</p>

      <label htmlFor="profile-dob">Ngày sinh</label>
      <input id="profile-dob" type="date" max={today} value={dateOfBirth} onChange={event => { setDateOfBirth(event.target.value); setNotice(''); }} disabled={busy} />

      <label htmlFor="profile-id-type">Loại giấy tờ</label>
      <select id="profile-id-type" value={idType} onChange={event => { const next = event.target.value as 'cccd' | 'passport' | ''; setIdType(next); if (!next) setIdNumber(''); setNotice(''); }} disabled={busy}>
        <option value="">Chưa có giấy tờ</option>
        <option value="cccd">CCCD</option>
        <option value="passport">Hộ chiếu</option>
      </select>

      <label htmlFor="profile-id-number">Số giấy tờ</label>
      <input id="profile-id-number" value={idNumber} maxLength={50} onChange={event => { setIdNumber(event.target.value); setNotice(''); }} disabled={busy || !idType} aria-describedby="profile-id-note" />
      <p id="profile-id-note" className="ca-muted">CCCD gồm 9 hoặc 12 chữ số; hộ chiếu gồm 6–15 chữ cái hoặc chữ số.</p>

      {error && <p className="ca-alert" role="alert">{error}</p>}
      {notice && <p className="ca-notice" role="status">{notice}</p>}
      <button className="ca-button" disabled={busy || !name.trim()}>{busy ? 'Đang lưu…' : welcome ? 'Xác nhận thông tin' : 'Lưu thông tin'}</button>
    </form>
  </section>;
}
