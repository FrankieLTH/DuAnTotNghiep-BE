import { useEffect, useState } from 'react';
import api from '../../../../services/api';
import { Button, Modal } from '../../AdminUI';
import { when } from './PropertyUI';

type Warning = {
  id: number;
  booking_code: string;
  start_at: string;
  room_id: number;
  room_number: string;
  overdue: number;
};
const keyOf = (w: Warning) => [w.room_id, w.id, w.start_at].join(':');

export function ArrivalReminder({
  branch,
  onBooking,
}: {
  branch: number;
  onBooking: (code: string) => void;
}) {
  const [warnings, setWarnings] = useState<Warning[]>([]);
  const [seen, setSeen] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    let active = true,
      loading = false;
    const refresh = async () => {
      if (loading) return;
      loading = true;
      try {
        const { data } = await api.get<Warning[]>(
          '/admin/branches/' + branch + '/front-desk/arrival-warnings',
        );
        if (active) {
          setWarnings(data);
          const current = new Set(data.map(keyOf));
          setSeen((old) => new Set([...old].filter((k) => current.has(k))));
        }
      } catch {
        /* A failed refresh does not acknowledge unresolved reminders. */
      } finally {
        loading = false;
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30000);
    const resume = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', resume);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [branch]);
  const unseen = warnings.filter((w) => !seen.has(keyOf(w)));
  const acknowledge = () => setSeen(new Set(warnings.map(keyOf)));
  return (
    <Modal
      isOpen={unseen.length > 0}
      title="Nhắc vận hành · Phòng chưa trả"
      onClose={acknowledge}
      footer={<Button onClick={acknowledge}>Đã xem</Button>}
    >
      <ul className="property form-stack">
        {unseen.map((w) => (
          <li key={keyOf(w)} className="prop-card form-stack">
            <strong>Phòng {w.room_number} vẫn đang có khách</strong>
            <span>
              {w.overdue ? 'Đã đến giờ nhận' : 'Lượt tiếp theo nhận'} · {when(w.start_at)}
            </span>
            <button
              onClick={() => {
                acknowledge();
                onBooking(w.booking_code);
              }}
            >
              Mở đơn {w.booking_code}
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
