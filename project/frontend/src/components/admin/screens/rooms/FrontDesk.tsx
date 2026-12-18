import { counterCheckout } from '@shared/front-desk';
import { STAY_TYPE_FACTORS } from '@shared/stay-window';
import { formatDate } from '../../../../utils/dateDisplay';
import { DateInput } from '../../../ui/DateInput';
import { useEffect, useState } from 'react';
import api from '../../../../services/api';
import { Button, Modal } from '../../AdminUI';
import { cash, errorText, today, when } from './PropertyUI';
import { addDaysBangkok } from '../../../../utils/bangkokDate';

type Kind = 'hourly' | 'daily' | 'overnight' | 'extended';
type Offer = { room_id: number; room_number: string; room_type_id: number; grade: string; price: number };
export type CounterDraft = {
  branch: number;
  room: Offer;
  kind: Exclude<Kind, 'hourly'>;
  from: string;
  to: string;
  checkoutTime: string;
  adults: number;
  children: number;
};
type Guest = { name: string; dob: string; document: string };
const shift = (date: string, days: number) => addDaysBangkok(days, new Date(date + 'T12:00:00+07:00'));
const blankGuest = (): Guest => ({ name: '', dob: '', document: '' });

export function CounterBooking({
  branch,
  roomId,
  close,
  booked,
  continueBooking,
}: {
  branch: number;
  roomId?: number;
  close: () => void;
  booked: (code: string) => void;
  continueBooking: (draft: CounterDraft) => void;
}) {
  const [kind, setKind] = useState<Kind>('hourly');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(() => shift(today(), 1));
  const [checkoutTime, setCheckoutTime] = useState('');
  const [hourlyDay, setHourlyDay] = useState(today);
  const [adults, setAdults] = useState(1);
  const [children, setChildren] = useState(0);
  const [guests, setGuests] = useState([blankGuest()]);
  const [offers, setOffers] = useState<Offer[] | undefined>();
  const [dayOffers, setDayOffers] = useState<Record<string, Offer[]>>({});
  const [chosen, choose] = useState<Offer>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [requestId] = useState(() => crypto.randomUUID());

  function reset() {
    setOffers(undefined);
    setDayOffers({});
    choose(undefined);
    setError('');
  }
  function size(a: number, c: number) {
    setAdults(a);
    setChildren(c);
    setGuests((current) =>
      Array.from({ length: Math.max(0, Math.min(20, a + c)) }, (_, i) => current[i] || blankGuest()),
    );
    reset();
  }
  const last = kind === 'hourly' ? hourlyDay : kind === 'daily' ? from : to;
  const checkout = last + 'T' + checkoutTime;
  function checkoutError() {
    const end = counterCheckout(checkout);
    if (!end) return 'Vui lòng nhập đủ ngày và giờ trả phòng.';
    if (+end <= Date.now()) return 'Giờ trả phòng phải sau thời điểm hiện tại.';
    if (kind !== 'hourly' && (!from || checkout <= from + 'T' + STAY_TYPE_FACTORS[kind].checkIn))
      return 'Giờ trả phải sau giờ nhận phòng.';
    return '';
  }
  async function findRooms() {
    reset();
    const issue = checkoutError();
    if (issue) return setError(issue);
    setBusy(true);
    try {
      const request = (start: string, end: string) =>
        api.post<Offer[]>('/admin/branches/' + branch + '/front-desk/offers', {
          kind,
          from: start,
          to: end,
          check_out: end + 'T' + checkoutTime,
          adults,
          children,
        });
      let data: Offer[];
      if (kind === 'daily') {
        const dates = [...new Set([from, ...[0, 1, 2].map((d) => shift(today(), d))])];
        const results = await Promise.all(
          dates.map(
            async (day) =>
              [
                day,
                Date.parse(day + 'T' + checkoutTime + ':00+07:00') <= Date.now()
                  ? []
                  : (await request(day, day)).data,
              ] as const,
          ),
        );
        const byDay = Object.fromEntries(results);
        setDayOffers(byDay);
        data = byDay[from];
      } else data = (await request(from, last)).data;
      setOffers(data);
      choose(data.find((r) => r.room_id === roomId));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function submit() {
    if (!chosen || busy) return;
    const issue = checkoutError();
    if (issue) return setError(issue);
    if (kind !== 'hourly') {
      continueBooking({ branch, room: chosen, kind, from, to: last, checkoutTime, adults, children });
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post('/admin/branches/' + branch + '/front-desk/hourly', {
        room_id: chosen.room_id,
        room_type_id: chosen.room_type_id,
        request_id: requestId,
        check_out: checkout,
        guests,
        children,
      });
      booked(data.booking_code);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal isOpen title="Đặt tại quầy" onClose={() => !busy && close()} maxWidth="lg">
      <form
        className="property form-stack"
        onSubmit={(e) => {
          e.preventDefault();
          void (chosen ? submit() : findRooms());
        }}
      >
        <div className="pair">
          <label>
            Gói lưu trú
            <select
              disabled={busy}
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as Kind);
                setCheckoutTime('');
                reset();
              }}
            >
              <option value="hourly">Theo giờ · nhận ngay</option>
              <option value="daily">Trong ngày</option>
              <option value="overnight">Qua đêm</option>
              <option value="extended">Qua ngày / nhiều ngày</option>
            </select>
          </label>
          {kind !== 'hourly' && (
            <label>
              Ngày nhận phòng
              <DateInput
                min={today()}
                value={from}
                required
                disabled={busy}
                onValueChange={(dateValue) => {
                  setFrom(dateValue);
                  if (dateValue && to <= dateValue) setTo(shift(dateValue, 1));
                  reset();
                }}
              />
            </label>
          )}
          {kind !== 'hourly' && kind !== 'daily' && (
            <label>
              Ngày trả phòng
              <DateInput
                min={from ? shift(from, 1) : undefined}
                value={to}
                required
                disabled={busy}
                onValueChange={(dateValue) => {
                  setTo(dateValue);
                  reset();
                }}
              />
            </label>
          )}
          {kind === 'hourly' && (
            <label>
              Ngày trả phòng *
              <DateInput
                min={today()}
                required
                disabled={busy}
                value={hourlyDay}
                onValueChange={(v) => {
                  setHourlyDay(v);
                  reset();
                }}
              />
            </label>
          )}
          <label>
            Giờ trả phòng * (giờ Việt Nam)
            <input
              type="time"
              required
              disabled={busy}
              value={checkoutTime}
              onChange={(e) => {
                setCheckoutTime(e.target.value);
                reset();
              }}
            />
          </label>
          <label>
            Người lớn
            <input
              type="number"
              min="1"
              max="12"
              required
              disabled={busy}
              value={adults}
              onChange={(e) => size(+e.target.value, children)}
            />
          </label>
          <label>
            Trẻ em
            <input
              type="number"
              min="0"
              max="8"
              required
              disabled={busy}
              value={children}
              onChange={(e) => size(adults, +e.target.value)}
            />
          </label>
        </div>
        {kind === 'daily' && (
          <div className="bar" aria-label="Lịch 3 ngày tới">
            {[0, 1, 2].map((d) => {
              const date = shift(today(), d);
              return (
                <button
                  type="button"
                  aria-pressed={from === date}
                  key={date}
                  disabled={busy}
                  onClick={() => {
                    setFrom(date);
                    setError('');
                    setOffers(dayOffers[date]);
                    choose(dayOffers[date]?.find((r) => r.room_id === roomId));
                  }}
                >
                  {formatDate(date)}
                  {dayOffers[date] ? ' · ' + dayOffers[date].length + ' phòng' : ''}
                </button>
              );
            })}
          </div>
        )}
        {kind === 'hourly' && (
          <p>
            Kiểm tra phòng trống đến giờ trả đã chọn. Bắt đầu tính giờ khi giao phòng. Giờ đầu 40% giá qua
            đêm, mỗi giờ sau 10%.
          </p>
        )}
        <div>
          <button type="button" disabled={busy} onClick={() => void findRooms()}>
            Tìm phòng trống
          </button>
        </div>
        {offers?.length === 0 && <p role="status">Không còn phòng đủ điều kiện.</p>}
        {!!offers?.length && (
          <label>
            Phòng sẵn sàng
            <select
              required
              value={chosen?.room_id || ''}
              disabled={busy}
              onChange={(e) => choose(offers.find((r) => r.room_id === +e.target.value))}
            >
              <option value="">Chọn phòng</option>
              {offers.map((r) => (
                <option key={r.room_id} value={r.room_id}>
                  {r.room_number} · {r.grade} · {cash(r.price)}
                  {kind === 'hourly' ? ' giờ đầu' : ''}
                </option>
              ))}
            </select>
          </label>
        )}
        {chosen &&
          kind === 'hourly' &&
          guests.map((g, i) => (
            <fieldset key={i} className="prop-card form-stack">
              <legend>Khách {i + 1}</legend>
              {(
                [
                  ['name', 'Họ và tên', 'text'],
                  ['dob', 'Ngày sinh', 'date'],
                  ['document', 'CCCD (9–12 chữ số)', 'text'],
                ] as const
              ).map(([key, label, type]) => (
                <label key={key}>
                  {label}
                  <input
                    type={type}
                    required
                    disabled={busy}
                    inputMode={key === 'document' ? 'numeric' : undefined}
                    pattern={key === 'document' ? '[0-9]{9,12}' : undefined}
                    value={g[key]}
                    onChange={(e) => {
                      const value = e.target.value;
                      setGuests((list) =>
                        list.map((guest, j) => (i === j ? { ...guest, [key]: value } : guest)),
                      );
                    }}
                  />
                </label>
              ))}
            </fieldset>
          ))}
        {chosen && (
          <b>
            Trả phòng dự kiến · {formatDate(last)} lúc {checkoutTime}
          </b>
        )}
        {error && <p role="alert">{error}</p>}
        {chosen && (
          <Button type="submit" disabled={busy}>
            {kind === 'hourly' ? 'Xác nhận giao phòng' : 'Tiếp tục tạo đơn'}
          </Button>
        )}
      </form>
    </Modal>
  );
}

export function HourlyCheckout({
  bookingId,
  close,
  done,
}: {
  bookingId: number;
  close: () => void;
  done: (amount: number) => void;
}) {
  const [bill, setBill] = useState<{ hours: number; total: number; started_at: string }>();
  const [method, setMethod] = useState('counter_cash');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function quote() {
    setBusy(true);
    setError('');
    try {
      setBill((await api.get('/admin/bookings/' + bookingId + '/hourly-checkout')).data);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void quote();
  }, [bookingId]);
  async function finish() {
    if (!bill || busy) return;
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post('/admin/bookings/' + bookingId + '/hourly-checkout', {
        expected_total: bill.total,
        method,
      });
      done(data.final_total);
    } catch (e) {
      setError(errorText(e));
      setBill(undefined);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal isOpen title="Quyết toán theo giờ" onClose={() => !busy && close()}>
      <div className="property form-stack">
        {bill && (
          <>
            <p>Giao phòng lúc {when(bill.started_at)}</p>
            <p>
              <strong>
                {bill.hours} giờ · {cash(bill.total)}
              </strong>
            </p>
          </>
        )}
        <label>
          Phương thức thu
          <select value={method} disabled={busy} onChange={(e) => setMethod(e.target.value)}>
            <option value="counter_cash">Tiền mặt</option>
            <option value="bank_transfer">Chuyển khoản</option>
          </select>
        </label>
        {error && <p role="alert">{error}</p>}
        <div className="bar">
          <button disabled={busy} onClick={() => void quote()}>
            Cập nhật số tiền
          </button>
          <Button disabled={busy || !bill} onClick={() => void finish()}>
            Đã thu tiền và trả phòng
          </Button>
        </div>
      </div>
    </Modal>
  );
}
