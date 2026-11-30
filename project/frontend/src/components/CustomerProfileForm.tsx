import React, { useState } from 'react';
import { customerError, customerService, CustomerProfile } from '../services/customerService';

const today = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);

export function CustomerProfileForm({
  profile,
  welcome = false,
  onSaved,
}: {
  profile: CustomerProfile;
  welcome?: boolean;
  onSaved: (profile: CustomerProfile) => void;
}) {
  const [name, setName] = useState(profile.full_name);
  const [phone, setPhone] = useState(profile.phone || '');
  const [dateOfBirth, setDateOfBirth] = useState(profile.date_of_birth || '');
  const [gender, setGender] = useState('Nữ');
  const [address, setAddress] = useState('TP. Hồ Chí Minh');
  const [idType, setIdType] = useState<'cccd' | 'passport' | ''>(profile.id_type || '');
  const [idNumber, setIdNumber] = useState(profile.id_number || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const resetForm = () => {
    setName(profile.full_name);
    setPhone(profile.phone || '');
    setDateOfBirth(profile.date_of_birth || '');
    setIdType(profile.id_type || '');
    setIdNumber(profile.id_number || '');
    setError('');
    setNotice('');
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');

    const normalizedPhone = phone.replace(/[\s.-]/g, '');
    const normalizedId = idNumber.trim();
    if (normalizedPhone && !/^(?:0|\+84)\d{9}$/.test(normalizedPhone)) {
      setError('Số điện thoại cần bắt đầu bằng 0 hoặc +84 và gồm 10 chữ số.');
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
      setNotice(welcome ? 'Đã xác nhận thông tin tài khoản thành công.' : 'Đã cập nhật thông tin thành công.');
    } catch (err) {
      setError(customerError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Profile Section */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#F0EAE1]">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-[#FAF0E6] text-[#C4572E] flex items-center justify-center text-xl flex-shrink-0">
            👤
          </div>
          <div>
            <h2 className="text-base font-bold text-[#241C18]">Thông tin cá nhân cơ bản</h2>
            <p className="text-xs text-[#71675E] mt-0.5">
              Cập nhật thông tin định danh và liên hệ lưu trú của quý khách
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#EBF5EF] text-[#2B6D45] text-xs font-medium self-start sm:self-auto border border-[#CDE5D5]">
          <span className="text-emerald-600 font-bold">✓</span>
          <span>Đã đồng bộ tài khoản</span>
        </div>
      </div>

      {/* Thông báo kết quả / lỗi */}
      {error && (
        <div className="p-3.5 rounded-xl bg-[#FDF2F2] border border-[#F5C2C2] text-[#A83232] text-xs flex items-center gap-2">
          <span>⚠️</span>
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="p-3.5 rounded-xl bg-[#EDF5F1] border border-[#C6E7D2] text-[#2A694E] text-xs flex items-center gap-2">
          <span>✓</span>
          <span>{notice}</span>
        </div>
      )}

      {/* Form Cập Nhật 2 Cột */}
      <form onSubmit={save} className="space-y-4" aria-busy={busy}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Họ và tên */}
          <div>
            <label htmlFor="profile-name" className="block text-xs font-medium text-[#4F4741] mb-1.5">
              Họ và tên
            </label>
            <input
              id="profile-name"
              autoComplete="name"
              maxLength={150}
              required
              value={name}
              onChange={event => { setName(event.target.value); setNotice(''); }}
              disabled={busy}
              placeholder="Nhập họ và tên"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#DFD7CE] bg-white text-sm text-[#241C18] outline-none focus:border-[#C4572E] focus:ring-1 focus:ring-[#C4572E]"
            />
          </div>

          {/* Số điện thoại liên hệ */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="profile-phone" className="block text-xs font-medium text-[#4F4741]">
                Số điện thoại liên hệ
              </label>
              {phone && (
                <span className="text-[10px] text-[#2B6D45] bg-[#EBF5EF] px-2 py-0.5 rounded-full font-medium">
                  ✓ Đã xác thực
                </span>
              )}
            </div>
            <input
              id="profile-phone"
              type="tel"
              autoComplete="tel"
              maxLength={30}
              value={phone}
              onChange={event => { setPhone(event.target.value); setNotice(''); }}
              disabled={busy}
              placeholder="0976 172 343"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#DFD7CE] bg-white text-sm text-[#241C18] outline-none focus:border-[#C4572E] focus:ring-1 focus:ring-[#C4572E]"
            />
          </div>

          {/* Email nhận thông tin */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="profile-email" className="block text-xs font-medium text-[#4F4741]">
                Email nhận thông tin
              </label>
              <span className="text-[10px] text-[#6E645A] bg-[#F2ECE4] px-2 py-0.5 rounded font-medium">
                Đã liên kết
              </span>
            </div>
            <input
              id="profile-email"
              type="email"
              value={profile.email}
              readOnly
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5DDD2] bg-[#FAF8F5] text-sm text-[#71675E] outline-none cursor-not-allowed"
            />
          </div>

          {/* Ngày sinh & Giới tính */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="profile-dob" className="block text-xs font-medium text-[#4F4741] mb-1.5">
                Ngày sinh
              </label>
              <input
                id="profile-dob"
                type="date"
                max={today}
                value={dateOfBirth}
                onChange={event => { setDateOfBirth(event.target.value); setNotice(''); }}
                disabled={busy}
                className="w-full px-3 py-2.5 rounded-xl border border-[#DFD7CE] bg-white text-xs text-[#241C18] outline-none focus:border-[#C4572E]"
              />
            </div>
            <div>
              <label htmlFor="profile-gender" className="block text-xs font-medium text-[#4F4741] mb-1.5">
                Giới tính
              </label>
              <select
                id="profile-gender"
                value={gender}
                onChange={e => setGender(e.target.value)}
                disabled={busy}
                className="w-full px-3 py-2.5 rounded-xl border border-[#DFD7CE] bg-white text-xs text-[#241C18] outline-none focus:border-[#C4572E]"
              >
                <option value="Nữ">Nữ</option>
                <option value="Nam">Nam</option>
                <option value="Khác">Khác</option>
              </select>
            </div>
          </div>

          {/* Địa chỉ thường trú (Full width) */}
          <div className="md:col-span-2">
            <label htmlFor="profile-address" className="block text-xs font-medium text-[#4F4741] mb-1.5">
              Địa chỉ thường trú / Thành phố
            </label>
            <input
              id="profile-address"
              type="text"
              value={address}
              onChange={e => setAddress(e.target.value)}
              disabled={busy}
              placeholder="TP. Hồ Chí Minh"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#DFD7CE] bg-white text-sm text-[#241C18] outline-none focus:border-[#C4572E] focus:ring-1 focus:ring-[#C4572E]"
            />
          </div>
        </div>

        {/* Footer Form Action */}
        <div className="pt-5 border-t border-[#F0EAE1] flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={resetForm}
            disabled={busy}
            className="px-4 py-2.5 text-xs font-medium text-[#71675E] hover:text-[#241C18] transition-colors cursor-pointer"
          >
            Hủy thay đổi
          </button>

          <button
            type="submit"
            disabled={busy || !name.trim()}
            className="inline-flex items-center gap-1.5 px-6 py-2.5 rounded-xl bg-[#B4532A] hover:bg-[#9B4420] text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-50"
          >
            <span>✓</span>
            <span>{busy ? 'Đang lưu…' : 'Lưu thay đổi'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
