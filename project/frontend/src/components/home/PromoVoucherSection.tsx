import { useEffect, useState } from 'react';
import { customerService, type VoucherPublic } from '../../services/customerService';

const money = (amount: number) => `${Number(amount).toLocaleString('vi-VN')} đ`;

export function PromoVoucherSection({ onViewVouchers }: { onViewVouchers: () => void }) {
  const [voucher, setVoucher] = useState<VoucherPublic | null>();
  const [failed, setFailed] = useState(false);
  const [copyStatus, setCopyStatus] = useState('');

  useEffect(() => {
    let active = true;
    customerService.listVouchers()
      .then(rows => { if (active) setVoucher(rows[0] ?? null); })
      .catch(() => { if (active) { setFailed(true); setVoucher(null); } });
    return () => { active = false; };
  }, []);

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopyStatus('Đã sao chép mã');
    } catch {
      setCopyStatus('Bạn có thể bôi đen và sao chép mã.');
    }
  }

  return (
    <section className="mx-auto max-w-7xl px-5 py-14 sm:px-8 md:py-20 lg:px-12" aria-labelledby="home-voucher">
      <div className="home-ticket">
        <div className="home-ticket-main">
          <h2 id="home-voucher" className="text-sm font-semibold uppercase tracking-[.19em] text-[#f5c3a1]">Ưu đãi & voucher</h2>
          {voucher ? <>
            <p className="home-ticket-offer font-serif">
              Giảm {voucher.discount_type === 'percentage' ? `${voucher.discount_value}%` : money(voucher.discount_value)}
            </p>
            <p className="mt-2 text-lg">{voucher.title}</p>
            <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm text-[#f6e5d9]">
              {voucher.min_order_value > 0 && <li>Đơn từ {money(voucher.min_order_value)}</li>}
              {voucher.max_discount_amount > 0 && <li>Giảm tối đa {money(voucher.max_discount_amount)}</li>}
              {voucher.end_date && <li>Đến {new Date(voucher.end_date).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</li>}
            </ul>
          </> : <p className="mt-4 text-[#f6e5d9]" role="status">
            {failed ? 'Chưa tải được voucher.' : voucher === null ? 'Hiện chưa có mã đang áp dụng.' : 'Đang tải ưu đãi…'}
          </p>}
        </div>
        <div className="home-ticket-stub">
          {voucher && <>
            <span className="text-xs font-semibold uppercase tracking-[.17em]">Mã ưu đãi</span>
            <code className="my-1 break-all text-2xl font-bold tracking-[.12em] sm:text-3xl">{voucher.code}</code>
            <button type="button" className="home-ticket-copy" onClick={() => void copyCode(voucher.code)}>Sao chép mã</button>
            <span role="status" className="min-h-5 text-xs">{copyStatus}</span>
          </>}
          <button type="button" onClick={onViewVouchers} className="text-sm font-semibold underline underline-offset-4">Xem các ưu đãi →</button>
        </div>
      </div>
    </section>
  );
}
