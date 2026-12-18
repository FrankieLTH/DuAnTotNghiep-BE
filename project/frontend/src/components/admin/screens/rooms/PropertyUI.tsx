import { formatDate, formatDateTime } from '../../../../utils/dateDisplay';
import { DateInput } from '../../../ui/DateInput';
import { useState } from 'react';
import api from '../../../../services/api';
import { BranchItem } from '../../../../services/adminService';
import { bangkokDateString } from '../../../../utils/bangkokDate';
import { Drawer } from '../../AdminUI';
import './property.css';

export type Branch = BranchItem & {
  price_zone: number;
  branch_code: string;
  room_prefix: string;
  rooms_per_floor: number | null;
  assigned_rooms: number;
  floor_count: number;
};
export type Floor = {
  template_id?: number;
  template_revision?: number;
  floor: number;
  label: string;
  is_hidden: number;
};
export const cash = (amount: number) => Number(amount).toLocaleString('vi-VN') + 'đ';
export const when = formatDateTime;
export function errorText(err: unknown) {
  const message = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
  return typeof message === 'string' ? message : 'Không hoàn tất được thao tác. Vui lòng thử lại.';
}
export const today = () => bangkokDateString();

type Impact = {
  id: number;
  code: string;
  status: string;
  start: string;
  end: string;
  email: string;
  paid: number;
  amount: number;
  refunded: number;
  blocked: string | null;
  contact?: {name:string;phone:string;room:string;grade:string;features:string;note:string};
  move?: { from: string; number: string };
};
type Preview = { token: string; total: number; impacts: Impact[] };

export function Schedule({
  branch,
  rooms,
  close,
  done,
}: {
  branch: Branch;
  rooms?: { room_id: number; room_number: string }[];
  close: () => void;
  done: (message: string) => void;
}) {
  const [start, setStart] = useState(today());
  const [end, setEnd] = useState(today());
  const [indefinite, setIndefinite] = useState(false);
  const [reason, setReason] = useState('');
  const [preview, setPreview] = useState<Preview>();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reporting,setReporting]=useState(false);
  const careCount=rooms && preview ? new Set(preview.impacts.filter(i=>i.contact && i.blocked).map(i=>i.id)).size : 0;
  const cancelling = !rooms && preview?.impacts.some((x) => !x.move);
  async function save() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post(
        '/admin/branches/' + branch.id + '/closure/' + (preview ? 'confirm' : 'preview'),
        {
          start,
          end: indefinite ? null : end,
          reason,
          room_ids: rooms?.map((r) => r.room_id),
          token: preview?.token,
          password,
          report_care: reporting,
        },
      );
      if (!preview) setPreview(data);
      else {
        if(data.reported) {
          done('Đã đưa '+data.reported+' đơn vào Quản lý đơn → Chờ xử lý. Kiểm tra và lưu lại lịch bảo trì sau khi xử lý.');
          return;
        }
        const notices = [];
        if (data.moved)
          notices.push('Đã chuyển ' + data.moved + ' đơn sang phòng cùng hạng và xếp lịch gửi email.');
        if (data.count)
          notices.push(
            'Đã hủy ' + data.count + ' đơn, hoàn ' + cash(data.total) + ' và xếp lịch gửi email xin lỗi.',
          );
        done(notices.join(' ') || 'Đã lưu lịch.');
      }
    } catch (e) {
      setError(errorText(e));
      if ((e as any).response?.status === 409) {setPreview(undefined);setReporting(false);}
    } finally {
      setBusy(false);
      setPassword('');
    }
  }
  return (
    <Drawer
      isOpen
      title={rooms ? 'Bảo trì ' + rooms.length + ' phòng' : 'Tạm đóng chi nhánh'}
      onClose={() => !busy && close()}
    >
      <div className="property form-stack">
        <h3>{branch.name}</h3>
        {rooms && <p>Phòng {rooms.map((r) => r.room_number).join(' · ')}</p>}
        {rooms && <p>Giữ nguyên hạng, đặc điểm riêng và giá. Nếu thiếu phòng phù hợp, báo CSKH liên hệ khách trước khi tiếp tục. Không tự hủy đơn hoặc hoàn tiền.</p>}
        {!preview ? (
          <>
            <label>
              Hình thức
              <select value={Number(indefinite)} onChange={(e) => setIndefinite(e.target.value === '1')}>
                <option value="0">Bảo trì có ngày kết thúc</option>
                <option value="1">{rooms ? 'Bảo trì đến khi mở lại' : 'Tạm đóng đến khi mở lại'}</option>
              </select>
            </label>
            <label>
              Từ ngày
              <DateInput
                min={today()}
                value={start}
                onValueChange={(value) => {
                  setStart(value);
                  if (value > end) setEnd(value);
                }}
              />
            </label>
            {!indefinite && (
              <label>
                Đến hết ngày
                <DateInput min={start} value={end} onValueChange={(dateValue) => setEnd(dateValue)} />
              </label>
            )}
            <label>
              Lý do nội bộ
              <textarea maxLength={400} value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
            <p>Giờ Việt Nam. Hệ thống kiểm tra toàn bộ thời gian lưu trú giao với lịch này.</p>
            {!rooms && branch.closure_start && <p>Lịch mới sẽ thay thế lịch hiện có.</p>}
          </>
        ) : (
          <>
            <p>
              {formatDate(start)} → {indefinite ? 'Đến khi mở lại' : formatDate(end)} · {reason}
            </p>
            <h3>
              {new Set(preview.impacts.map(i=>i.id)).size} đơn bị ảnh hưởng{' '}
              {cancelling && '· ' + cash(preview.total) + ' dự kiến hoàn'}
            </h3>
            {preview.impacts.map((x) => (
              <div className="prop-card" key={x.id + ':' + (x.contact?.room || x.move?.from || '')}>
                <b>
                  {x.code} · {x.status}
                </b>
                <p>
                  {when(x.start)} – {when(x.end)}
                </p>
                <p>{x.email}</p>
                {x.contact ? <section className="rounded-lg bg-amber-50 p-3">
                  <b>Chờ trao đổi với khách · {x.contact.name}</b>
                  <p>Phòng {x.contact.room} · {x.contact.grade} · {x.contact.features || 'Không có đặc điểm riêng'}</p>
                  {x.contact.note && <p>Ghi chú · {x.contact.note}</p>}
                  {x.contact.phone ? <a className="underline" href={'tel:'+x.contact.phone}>Gọi {x.contact.phone}</a> : 'Chưa có số điện thoại, kiểm tra hồ sơ khách.'}
                </section> : x.move ? (
                  <>
                    <b>
                      Chuyển phòng {x.move.from} → {x.move.number}
                    </b>
                    <p>
                      Giữ nguyên giá và gửi email thông báo.
                      {x.status === 'checked_in' && ' Xác nhận khách đã sẵn sàng chuyển trước khi lưu.'}
                    </p>
                  </>
                ) : (
                  <>
                    {rooms?.length === 1 && <p>Không còn phòng cùng hạng phù hợp.</p>}
                    <p>
                      Đã trả {cash(x.paid)} · Đã hoàn {cash(x.refunded)}
                    </p>
                    <b>Hoàn thêm {cash(x.amount)}</b>
                  </>
                )}
                {x.blocked && <p role="alert">{x.blocked}</p>}
              </div>
            ))}
            {careCount>0 && <section className="prop-panel form-stack">
              <b>{careCount} đơn cần CSKH liên hệ khách</b>
              <p>Hãy báo CSKH bên ngoài hệ thống. Sau khi xác nhận, các đơn thiếu phòng phù hợp sẽ vào Quản lý đơn → Chờ xử lý. Chưa chuyển phòng, hoàn tiền hoặc lưu lịch bảo trì.</p>
              {reporting && <label>Nhập lại mật khẩu của bạn
                <input autoFocus type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/>
              </label>}
            </section>}
            {cancelling && (
              <>
                <p role="alert">
                  Chỉ các đơn đề xuất hoàn tiền sẽ bị hủy và hoàn đủ vào ví. Mở lại sẽ không khôi phục đơn.
                </p>
                <label>
                  Nhập lại mật khẩu của bạn
                  <input
                    autoComplete="current-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>
              </>
            )}
            <button
              disabled={busy}
              onClick={() => {
                if(reporting) setReporting(false); else setPreview(undefined);
                setPassword('');
                setError('');
              }}
            >
              Quay lại
            </button>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <button
          className="primary"
          disabled={
            busy || !reason.trim() || (careCount>0 ? reporting && !password : preview?.impacts.some((i) => i.blocked) || !!(cancelling && !password))
          }
          onClick={()=>careCount>0 && !reporting ? setReporting(true) : void save()}
        >
          {busy
            ? 'Đang xử lý…'
            : !preview
              ? 'Kiểm tra đơn bị ảnh hưởng'
              : careCount>0 ? (reporting?'Xác nhận chuyển sang Chờ xử lý':'Xác nhận báo cho CSKH') : preview.impacts.some(x=>x.blocked) ? 'Cần xử lý đơn trước' : cancelling
                ? 'Xác thực và áp dụng phương án hoàn tiền'
                : preview.impacts.length
                  ? 'Xác nhận chuyển phòng và lưu lịch'
                  : 'Xác nhận lưu lịch'}
        </button>
      </div>
    </Drawer>
  );
}
