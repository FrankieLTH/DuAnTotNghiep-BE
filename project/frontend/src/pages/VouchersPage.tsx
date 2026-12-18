import { formatDate } from '../utils/dateDisplay';
import React, { useEffect, useState } from 'react';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { customerService, type VoucherPublic } from '../services/customerService';

interface VouchersPageProps {
  onGoHome: () => void;
  onBookNow: (voucherCode?: string) => void;
}

const vnd = (value: number) => Math.round(value).toLocaleString('vi-VN');
const voucherDate = (value?: string | null) => value ? formatDate(value) : 'Không giới hạn';

const describeVoucher = (voucher: VoucherPublic) => {
  const parts = [
    voucher.discount_type === 'percentage'
      ? `Giảm ${voucher.discount_value}%`
      : `Giảm ${vnd(voucher.discount_value)}đ`,
  ];
  if (voucher.max_discount_amount > 0) parts.push(`tối đa ${vnd(voucher.max_discount_amount)}đ`);
  if (voucher.min_order_value > 0) parts.push(`đơn từ ${vnd(voucher.min_order_value)}đ`);
  return parts.join(' · ');
};

export const VouchersPage: React.FC<VouchersPageProps> = ({ onGoHome, onBookNow }) => {
  const [vouchers, setVouchers] = useState<VoucherPublic[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    customerService.listVouchers()
      .then((rows) => { if (active) setVouchers(Array.isArray(rows) ? rows : []); })
      .catch(() => { if (active) setLoadError('Không tải được danh sách voucher. Vui lòng thử lại sau.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const useVoucher = (code: string) => {
    const normalized = code.trim().toUpperCase();
    navigator.clipboard?.writeText(normalized).catch(() => {});
    sessionStorage.setItem('pending_voucher_code', normalized);
    setCopiedCode(normalized);
    setTimeout(() => setCopiedCode(null), 2000);
    onBookNow(normalized);
  };

  const featured = vouchers[0];

  return (
    <div className="bg-[#FAF7F2] min-h-screen pb-16 font-sans">
      <div className="bg-[#FAF7F2] border-b border-secondary-sand/70 pt-6 pb-10 text-center">
        <div className="max-w-4xl mx-auto px-4">
          <nav className="flex items-center justify-center text-xs font-sans text-brand-earth/60 space-x-2 mb-4">
            <button onClick={onGoHome} className="hover:text-brand-terracotta">Trang chủ</button>
            <span>/</span>
            <span className="text-brand-earth font-semibold">Ưu đãi & Voucher</span>
          </nav>
          <span className="text-xs font-bold tracking-widest uppercase text-brand-terracotta bg-brand-tint px-3.5 py-1 rounded-full inline-block mb-3">
            BOUTIQUE SANCTUARY PRIVILEGES
          </span>
          <h1 className="text-3xl md:text-5xl font-serif font-bold text-brand-earth">
            Ưu Đãi & Đặc Quyền Dành Riêng Cho Bạn
          </h1>
          <p className="text-sm font-sans text-brand-earth/80 mt-3 max-w-2xl mx-auto leading-relaxed">
            Tiết kiệm hơn khi đặt phòng trực tiếp tại website chính thức. Mã đang hiệu lực được đồng bộ từ hệ thống quản trị.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 mt-6">
            <Badge variant="signature">🏷️ Giá thấp hơn OTA 12-15%</Badge>
            <Badge variant="smartpin">🔑 Check-in không tiếp xúc 24/7</Badge>
            <Badge variant="feature-green">🎁 Quà chào đón bản địa</Badge>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-10">
        {featured && (
          <div className="bg-brand-earth text-white rounded-3xl overflow-hidden shadow-lg border border-brand-earth/20 grid grid-cols-1 lg:grid-cols-12 mb-12">
            <div className="lg:col-span-7 p-8 lg:p-10 flex flex-col justify-between space-y-6">
              <div>
                <span className="text-xs font-bold text-brand-amber uppercase tracking-widest bg-white/10 px-3 py-1 rounded-full">
                  ƯU ĐÃI NỔI BẬT • ĐẶT TRỰC TIẾP
                </span>
                <h2 className="text-3xl lg:text-4xl font-serif font-bold text-white mt-4">{featured.title}</h2>
                <p className="text-xs lg:text-sm font-sans text-secondary-sand/90 mt-2 leading-relaxed">
                  {describeVoucher(featured)}. Áp dụng tại bước thanh toán, hệ thống tự kiểm tra điều kiện trước khi trừ tiền.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs text-secondary-sand/80">
                <span>📅 HSD: {voucherDate(featured.end_date)}</span>
                {featured.min_order_value > 0 && <><span>•</span><span>Đơn từ {vnd(featured.min_order_value)}đ</span></>}
              </div>
            </div>
            <div className="lg:col-span-5 bg-[#2E2019] p-8 lg:p-10 flex flex-col items-center justify-center text-center border-t lg:border-t-0 lg:border-l border-white/10 space-y-4">
              <span className="text-xs text-secondary-sand/70">MÃ ƯU ĐÃI ĐẶC QUYỀN</span>
              <div className="bg-black/40 border border-brand-amber/40 px-6 py-3 rounded-2xl text-2xl font-mono font-bold text-brand-amber tracking-widest">
                {featured.code}
              </div>
              <Button variant="primary" size="md" onClick={() => useVoucher(featured.code)}>
                {copiedCode === featured.code ? '✓ Đã Áp Dụng' : '📋 Sao Chép & Áp Dụng Ngay'}
              </Button>
            </div>
          </div>
        )}

        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-secondary-sand pb-4">
            <h3 className="text-xl font-serif font-bold text-brand-earth">
              Voucher & Khuyến Mãi Khả Dụng
            </h3>
            <span className="text-xs text-brand-earth/60">{loading ? 'Đang tải…' : `${vouchers.length} mã đang hiệu lực`}</span>
          </div>

          {loadError && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">{loadError}</p>}
          {!loading && !loadError && vouchers.length === 0 && (
            <p className="text-sm text-brand-earth/70 bg-white border border-secondary-sand rounded-2xl p-6">
              Hiện chưa có mã khuyến mãi nào đang hiệu lực. Vui lòng quay lại sau.
            </p>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {vouchers.map((voucher) => (
              <div key={voucher.id} className="bg-white rounded-2xl border border-secondary-sand p-6 shadow-xs hover:shadow-md transition-all flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <Badge variant="signature">
                      {voucher.discount_type === 'percentage' ? `Giảm ${voucher.discount_value}%` : `Giảm ${vnd(voucher.discount_value)}đ`}
                    </Badge>
                    <span className="text-[11px] text-brand-earth/60 font-medium">HSD: {voucherDate(voucher.end_date)}</span>
                  </div>
                  <h4 className="text-base font-serif font-bold text-brand-earth">{voucher.title}</h4>
                  <p className="text-xs text-brand-earth/70 leading-relaxed">{describeVoucher(voucher)}</p>
                </div>
                <div className="pt-3 border-t border-secondary-sand/50 flex items-center justify-between">
                  <div className="bg-secondary-cream px-3 py-1.5 rounded-lg border border-secondary-sand text-xs font-mono font-bold text-brand-earth">
                    {voucher.code}
                  </div>
                  <Button variant="outline" size="sm" onClick={() => useVoucher(voucher.code)}>
                    {copiedCode === voucher.code ? '✓ Đã chép' : 'Dùng mã ngay'}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-16 bg-white p-8 rounded-3xl border border-secondary-sand text-center space-y-8">
          <span className="text-xs font-bold text-brand-terracotta uppercase tracking-widest">QUY TRÌNH ÁP DỤNG</span>
          <h2 className="text-2xl md:text-3xl font-serif font-bold text-brand-earth">3 Bước Sử Dụng Voucher Tinh Gọn</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-left">
            <div className="bg-secondary-cream p-5 rounded-2xl border border-secondary-sand space-y-2">
              <span className="text-2xl font-bold font-mono text-brand-terracotta">01</span>
              <h4 className="text-sm font-bold text-brand-earth">Chọn phòng & Ngày lưu trú</h4>
              <p className="text-xs text-brand-earth/70">Chọn chi nhánh, phòng và ngày nhận – trả phòng.</p>
            </div>
            <div className="bg-secondary-cream p-5 rounded-2xl border border-secondary-sand space-y-2">
              <span className="text-2xl font-bold font-mono text-brand-terracotta">02</span>
              <h4 className="text-sm font-bold text-brand-earth">Áp dụng mã tại bước thanh toán</h4>
              <p className="text-xs text-brand-earth/70">Nhập mã vào ô “Mã giảm giá”. Hệ thống kiểm tra hạn, lượt dùng và đơn tối thiểu rồi trừ ngay.</p>
            </div>
            <div className="bg-secondary-cream p-5 rounded-2xl border border-secondary-sand space-y-2">
              <span className="text-2xl font-bold font-mono text-brand-terracotta">03</span>
              <h4 className="text-sm font-bold text-brand-earth">Nhận mã PIN nhận phòng</h4>
              <p className="text-xs text-brand-earth/70">Sau khi thanh toán và hồ sơ được duyệt, PIN được gửi qua email và hiển thị trong tra cứu.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
