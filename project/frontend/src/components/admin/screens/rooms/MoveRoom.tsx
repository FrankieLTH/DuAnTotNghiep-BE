import { useEffect, useState } from 'react';
import api from '../../../../services/api';
import { Button, Modal } from '../../AdminUI';
import { errorText } from './PropertyUI';

type Candidate = { room_id: number; room_number: string; is_available: boolean; reason: string };
export function MoveRoom({
  bookingId,
  line,
  close,
  done,
}: {
  bookingId: number;
  line: { id: number; room_id?: number; room_types_id: number; room_type_name: string };
  close: () => void;
  done: () => void;
}) {
  const [rooms, setRooms] = useState<Candidate[]>([]);
  const [target, setTarget] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    api
      .get('/admin/bookings/' + bookingId + '/room-candidates', {
        params: { room_type_id: line.room_types_id },
      })
      .then(({ data }) => {
        if (active) setRooms(data.rooms.filter((r: Candidate) => r.room_id !== line.room_id));
      })
      .catch((e) => {
        if (active) setError(errorText(e));
      });
    return () => {
      active = false;
    };
  }, [bookingId, line.room_id, line.room_types_id]);
  async function save() {
    if (!target || !reason.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      await api.put('/admin/bookings/' + bookingId + '/change-room', {
        booking_room_id: line.id,
        new_room_id: Number(target),
        reason: reason.trim(),
      });
      done();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      isOpen
      title={line.room_id ? 'Đổi phòng cùng hạng' : 'Gán phòng cho đơn'}
      onClose={() => !busy && close()}
    >
      <div className="property form-stack">
        <p>{line.room_type_name}</p>
        <label>
          Phòng
          <select value={target} onChange={(e) => setTarget(e.target.value)} disabled={busy}>
            <option value="">Chọn phòng</option>
            {rooms.map((r) => (
              <option key={r.room_id} value={r.room_id} disabled={!r.is_available}>
                {r.room_number} · {r.reason}
              </option>
            ))}
          </select>
        </label>
        <label>
          Lý do
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={400}
            disabled={busy}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <Button disabled={busy || !target || !reason.trim()} onClick={() => void save()}>
          Xác nhận
        </Button>
      </div>
    </Modal>
  );
}
