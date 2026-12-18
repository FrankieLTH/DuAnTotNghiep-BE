import { GradeRooms } from './GradeRooms';
import { bedCapacity } from '@shared/occupancy';
import { useEffect, useState } from 'react';
import { Drawer } from '../../AdminUI';
import api from '../../../../services/api';
import { RoomTypeImageGallery } from './RoomTypeImageGallery';
import { cash, errorText } from './PropertyUI';
import { RoomCatalogModal, type CatalogItem } from './RoomCatalogModal';

const template = {
  code: '',
  name: '',
  description: '',
  bed_config: '1 giường đôi',
  base_price: 600000,
  max_occupancy: 2,
  child_capacity: 2,
  max_extra_beds: 1,
  extra_bed_price: 200000,
  child_surcharge: 150000,
  area: 26,
  is_active: true,
  images: [] as string[],
  amenity_ids: [] as number[],
};
export type Grade = typeof template & { id?: number; revision?: number; branches?: number; total_rooms?: number };
const fields = {
  base_price: 'Giá cơ bản (đ)',
  area: 'Diện tích (m²)',
  max_extra_beds: 'Giường phụ',
  extra_bed_price: 'Giá giường phụ (đ)',
  child_surcharge: 'Phụ thu trẻ em (đ)',
};

export function Grades({ grades, refresh }: { grades: Grade[]; refresh: () => void }) {
  const [detail, setDetail] = useState<Grade>();
  const [form, set] = useState<Grade>();
  const [beds, setBeds] = useState(['0', '1']);
  const [changingBeds, changeBeds] = useState(false);
  const capacity = beds.every(n => /^\d+$/.test(n)) ? bedCapacity(Number(beds[0]), Number(beds[1])) : null;
  const [files, setFiles] = useState<File[]>([]);
  const [amenities, setAmenities] = useState<CatalogItem[]>([]);
  const [manageAmenities, setManageAmenities] = useState(false);
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    api
      .get<CatalogItem[]>('/admin/amenities')
      .then((r) => setAmenities(r.data))
      .catch((e) => setError(errorText(e)));
  }, []);
  function open(g: Grade) {
    set({ ...g, is_active: !!g.is_active, description: g.description || '' });
    const label = g.bed_config || '';
    const single = label.match(/(\d+)\s*giường đơn/i)?.[1] || '0';
    const double = label.match(/(\d+)\s*giường (?:đôi|king|queen)/i)?.[1] || '0';
    setBeds([single, double]);
    changeBeds(!g.id);
    setFiles([]);
    setError('');
  }
  async function save() {
    if (!form || busy) return;
    if (changingBeds && !capacity) return setError('Nhập số giường nguyên không âm, tổng ít nhất một giường.');
    const old = grades.find((g) => g.id === form.id);
    if (
      old &&
      !confirm(
        'Áp dụng trên ' +
          old.total_rooms +
          ' phòng tại ' +
          old.branches +
          ' chi nhánh? Giá ' +
          cash(old.base_price) +
          ' → ' +
          cash(form.base_price) +
          (form.is_active ? '' : ' · Ngừng bán hạng này.'),
      )
    )
      return;
    setBusy(true);
    try {
      const body = new FormData();
      body.append(
        'payload',
        JSON.stringify({
          ...form,
          ...(changingBeds && { ...capacity, single_beds: Number(beds[0]), double_beds: Number(beds[1]) }),
          ...Object.fromEntries(Object.keys(fields).map((k) => [k, Number(form[k as keyof Grade])])),
        }),
      );
      files.forEach((f) => body.append('images', f));
      await api.post('/admin/grades', body, { headers: { 'Content-Type': 'multipart/form-data' } });
      set(undefined);
      refresh();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="bar spread">
        <p>Một bảng giá chung cho mọi chi nhánh. Đơn đã chốt giữ nguyên giá.</p>
        <div className="bar">
          <button onClick={() => setManageAmenities(true)}>Tiện ích chung</button>
          <button className="primary" onClick={() => open(template)}>
            + Thêm hạng phòng
          </button>
        </div>
      </div>
      <div className="cards">
        {grades.map((g) => (
          <article className="prop-card form-stack" key={g.id}>
            <div className="bar spread">
              <small>
                {g.code} · {g.is_active ? 'Đang dùng' : 'Đã ẩn'}
              </small>
              <b>{cash(g.base_price)}</b>
            </div>
            <div>
              <h3>{g.name}</h3>
              <p>
                {g.area} m² · {g.max_occupancy} người lớn · {g.child_capacity} trẻ em
              </p>
              <p>{g.bed_config}</p>
            </div>
            <div className="bar spread">
              <span>
                {g.total_rooms} phòng · {g.branches} chi nhánh
              </span>
              <div className="bar">
                <button onClick={() => setDetail(g)}>Xem chi tiết</button>
                <button onClick={() => open(g)}>Chỉnh sửa</button>
              </div>
            </div>
          </article>
        ))}
      </div>
      {detail?.id && (
        <Drawer isOpen title={detail.name} onClose={() => setDetail(undefined)}>
          <div className="property form-stack">
            <div>
              <b>{detail.code} · Giá gốc {cash(detail.base_price)}/đêm</b>
              <p>{detail.bed_config} · {detail.max_occupancy} người lớn · {detail.child_capacity} trẻ em</p>
            </div>
            <GradeRooms gradeId={detail.id} />
          </div>
        </Drawer>
      )}
      {error && !form && <p role="alert">{error}</p>}
      {manageAmenities && (
        <RoomCatalogModal kind="amenities" items={amenities} onClose={() => setManageAmenities(false)}
          onChange={async () => {
            setAmenities((await api.get<CatalogItem[]>('/admin/amenities')).data);
            refresh();
          }}
        />
      )}
      {form && (
        <Drawer
          isOpen
          title={form.id ? 'Chỉnh sửa hạng phòng' : 'Thêm hạng phòng'}
          onClose={() => !busy && set(undefined)}
        >
          <div className="property form-stack">
            <div className="pair">
              {Object.entries({ code: 'Mã hạng', name: 'Tên hạng' }).map(
                ([k, title]) => (
                  <label key={k}>
                    {title}
                    <input
                      value={String(form[k as keyof Grade])}
                      onChange={(e) => set({ ...form, [k]: e.target.value })}
                    />
                  </label>
                ),
              )}
              {['Số giường đơn', 'Số giường đôi'].map((label, index) => (
                <label key={label}>{label}
                  <input type="number" min={0} step={1} value={beds[index]} onChange={e => {
                    setBeds(beds.map((n,i) => i === index ? e.target.value : n));
                    changeBeds(true);
                  }}/>
                </label>
              ))}
              <div style={{gridColumn:'1 / -1'}} aria-live="polite">
                {changingBeds
                  ? capacity ? `Sức chứa: ${capacity.max_occupancy} người lớn · ${capacity.child_capacity} trẻ em` : 'Cần ít nhất một giường hợp lệ.'
                  : `Giữ cấu hình cũ: ${form.bed_config} · ${form.max_occupancy} người lớn · ${form.child_capacity} trẻ em. Thay đổi số giường để tính lại.`}
              </div>
              {Object.entries(fields).map(([k, title]) => (
                <label key={k}>
                  {title}
                  <input
                    type="number"
                    min={0}
                    value={String(form[k as keyof Grade])}
                    onChange={(e) => set({ ...form, [k]: e.target.value })}
                  />
                </label>
              ))}
            </div>
            <label>
              Mô tả
              <textarea value={form.description} onChange={(e) => set({ ...form, description: e.target.value })} />
            </label>
            <h3>Tiện ích chung</h3>
            <div className="bar">
              {amenities.filter((item) => item.is_active || form.amenity_ids.includes(item.id)).map((f) => (
                <label key={f.id}>
                  <input
                    type="checkbox"
                    checked={form.amenity_ids.includes(f.id)}
                    onChange={(e) =>
                      set({
                        ...form,
                        amenity_ids: e.target.checked
                          ? [...form.amenity_ids, f.id]
                          : form.amenity_ids.filter((id) => id !== f.id),
                      })
                    }
                  />
                  {f.name}{!f.is_active && ' · Đã ẩn'}
                </label>
              ))}
            </div>
            <RoomTypeImageGallery
              urls={form.images}
              files={files}
              readOnly={false}
              saving={busy}
              onUrlsChange={(images) => set({ ...form, images })}
              onFilesChange={setFiles}
            />
            <label>
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => set({ ...form, is_active: e.target.checked })}
              />
              Hiển thị hạng này cho khách trên toàn hệ thống
            </label>
            {error && <p role="alert">{error}</p>}
            <button className="primary" disabled={busy} onClick={save}>
              Lưu hạng phòng
            </button>
          </div>
        </Drawer>
      )}
    </>
  );
}
