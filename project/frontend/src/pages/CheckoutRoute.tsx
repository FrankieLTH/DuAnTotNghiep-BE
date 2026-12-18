import { useEffect, useState } from 'react';
import { CheckoutPage } from './CheckoutPage';
import { readCheckoutSession, saveCheckoutSession, type CheckoutStep } from '../services/bookingNavigation';
import { customerError, customerService } from '../services/customerService';
import { getCustomerToken } from '../services/customerSession';
import type { BookingDraft } from '../services/dataService';

export function CheckoutRoute({ id, step, seed, onStep, onBack, onComplete }: {
  id: string;
  step: CheckoutStep;
  seed?: BookingDraft;
  onStep: (step: CheckoutStep) => void;
  onBack: () => void;
  onComplete: () => void;
}) {
  const [saved] = useState(() => readCheckoutSession(id));
  const [draft, setDraft] = useState(saved?.serverId ? undefined : saved?.draft ?? seed);
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);

  useEffect(() => {
    if (!saved?.serverId) return;
    const serverId = saved.serverId;
    const scope = saved.scope ?? 'lookup';
    const alternate = scope === 'lookup' ? 'account' : 'lookup';
    let active = true;
    setError('');
    customerService.checkout(serverId, scope)
      .catch(err => {
        if (!getCustomerToken(alternate)) throw err;
        return customerService.checkout(serverId, alternate);
      })
      .then(restored => { if (active) setDraft(restored); })
      .catch(err => { if (active) setError(customerError(err)); });
    return () => { active = false; };
  }, [saved, attempt]);

  if (!draft) {
    return (
      <main className="mx-auto max-w-xl p-6 text-[#3E2C23]">
        <h1 className="mb-3 text-2xl font-bold">Thanh toán</h1>
        {error ? <p role="alert">{error}</p> :
          saved?.serverId ? <p role="status">Đang tải thông tin đã lưu…</p> :
            <p>Phiên chọn phòng đã hết hoặc được mở ở thẻ khác. Vui lòng quay lại kết quả tìm phòng.</p>}
        {error && <button className="mr-4 mt-4 underline" onClick={() => retry(n => n + 1)}>Thử lại</button>}
        <button className="mt-4 underline" onClick={onBack}>Quay lại chọn phòng</button>
      </main>
    );
  }

  const availableStep = draft.server_booking_id
    ? step === 'payment' && draft.resume_stage !== 'payment' ? 'guests' : step
    : 'booker';

  return (
    <CheckoutPage
      bookingData={draft}
      routeStep={availableStep}
      onStepChange={onStep}
      onDraftChange={next => {
        saveCheckoutSession(id, next);
        setDraft(next);
      }}
      onGoBack={onBack}
      onCompleteBooking={onComplete}
    />
  );
}
