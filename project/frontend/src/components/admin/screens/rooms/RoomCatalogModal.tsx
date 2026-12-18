import { FormEvent, useState } from 'react';
import api from '../../../../services/api';
import { Modal } from '../../AdminUI';
import { errorText } from './PropertyUI';

export type CatalogItem = {
  id: number;
  name: string;
  category: string | null;
  is_active: boolean | number;
};

const featureCategories = {
  view: 'Tầm nhìn',
  sunlight: 'Ánh sáng',
  comfort: 'Tiện nghi',
  amenity: 'Tiện ích trong phòng',
};

export function RoomCatalogModal({
  kind,
  items,
  onClose,
  onChange,
}: {
  kind: 'amenities' | 'room-features';
  items: CatalogItem[];
  onClose: () => void;
  onChange: () => Promise<void> | void;
}) {
  const common = kind === 'amenities';
  const title = common ? 'Tiện ích chung' : 'Đặc điểm riêng';
  const endpoint = '/admin/' + kind;
  const initial = { id: 0, name: '', category: common ? '' : 'view' };
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function mutate(action: () => Promise<unknown>, clear = false) {
    setBusy(true);
    setError('');
    try {
      await action();
      if (clear) setForm(initial);
      await onChange();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (busy || !form.name.trim()) return;
    const payload = { name: form.name.trim(), category: form.category.trim() || null };
    void mutate(() => (form.id ? api.put(endpoint + '/' + form.id, payload) : api.post(endpoint, payload)), true);
  }

  function visibility(item: CatalogItem) {
    const url = endpoint + '/' + item.id;
    void mutate(() =>
      common
        ? api.put(url + '/visibility', { is_active: !item.is_active })
        : api.post(url + '/toggle'),
    );
  }

  return (
    <Modal isOpen onClose={() => !busy && onClose()} title={title} maxWidth="lg">
      <div className="property form-stack">
        <form className="form-stack prop-card" onSubmit={save}>
          <h3>{form.id ? 'Chỉnh sửa' : 'Thêm mới'}</h3>
          <div className="pair">
            <label>
              Tên {title.toLowerCase()}
              <input
                required
                maxLength={255}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </label>
            <label>
              Nhóm
              {common ? (
                <input maxLength={255} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
              ) : (
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                  {Object.entries(featureCategories).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              )}
            </label>
          </div>
          <div className="bar">
            <button className="primary" disabled={busy || !form.name.trim()}>
              {form.id ? 'Lưu thay đổi' : 'Thêm'}
            </button>
            {!!form.id && <button type="button" disabled={busy} onClick={() => setForm(initial)}>Hủy sửa</button>}
          </div>
        </form>
        {error && <p role="alert">{error}</p>}
        {!items.length && <p>Danh mục chưa có mục nào.</p>}
        {items.map((item) => (
          <div className="bar spread prop-card" key={item.id}>
            <div>
              <b>{item.name}</b>
              <p>
                {(common ? item.category : featureCategories[item.category as keyof typeof featureCategories]) || 'Chưa phân nhóm'}
                {' · '}{item.is_active ? 'Đang hiện' : 'Đã ẩn'}
              </p>
            </div>
            <div className="bar">
              <button disabled={busy} onClick={() => setForm({ id: item.id, name: item.name, category: item.category ?? initial.category })}>
                Chỉnh sửa
              </button>
              <button disabled={busy} onClick={() => visibility(item)}>{item.is_active ? 'Ẩn' : 'Hiện lại'}</button>
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}
