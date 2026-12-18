import { useEffect, useState } from 'react';
import api from '../../../../services/api';
import { Modal, formatMoney } from '../../AdminUI';
import { errorText } from './PropertyUI';

export function MaintenanceRefund({
  booking,
  close,
  done,
}: {
  booking: { id: number; code: string };
  close: () => void;
  done: () => void;
}) {
  const base = '/admin/bookings/' + booking.id + '/maintenance-refund/';
  const [quote, setQuote] = useState<{ amount: number; rooms: number; token: string }>();
  const [password, setPassword] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    api
      .post(base + 'preview', {})
      .then(({ data }) => {
        if (live) setQuote(data);
      })
      .catch((e) => {
        if (live) setError(errorText(e));
      });
    return () => {
      live = false;
    };
  }, [base]);
  async function confirm() {
    if (!quote || !password || !agreed || busy) return;
    setBusy(true);
    setError('');
    try {
      await api.post(base + 'confirm', { token: quote.token, password });
      done();
    } catch (e) {
      setError(errorText(e));
      setPassword('');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal isOpen title={'Xử lý hoàn tiền · ' + booking.code} onClose={() => !busy && close()}>
      <div className="property form-stack">
        {quote ? (
          <>
            <b>Hủy toàn bộ đơn gồm {quote.rooms} phòng</b>
            <p>
              Hoàn vào ví khách hàng {formatMoney(quote.amount)} sau khi trừ các khoản đã hoàn. Hệ thống sẽ
              gửi email xác nhận hủy đơn.
            </p>
            {!quote.amount && <p>Đơn không còn tiền cần hoàn. Xác nhận sẽ hủy đơn.</p>}
            <label>
              <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} /> Khách
              đã đồng ý hủy toàn bộ đơn và số tiền hoàn.
            </label>
            <label>
              Nhập lại mật khẩu của bạn
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
          </>
        ) : (
          !error && <p>Đang kiểm tra thanh toán…</p>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="bar spread">
          <button disabled={busy} onClick={close}>
            Quay lại
          </button>
          {quote && (
            <button className="primary" disabled={busy || !password || !agreed} onClick={confirm}>
              {quote.amount ? 'Xác nhận hủy và hoàn tiền' : 'Xác nhận hủy đơn'}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
