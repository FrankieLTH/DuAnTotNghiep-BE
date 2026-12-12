import { useCallback, useEffect, useState } from 'react';
import { adminApi, BranchDetails, BranchItem, BranchOperation, isValidPhoneNumber } from '../../../services/adminService';
import { bangkokDateString } from '../../../utils/bangkokDate';
import { branchDateLabel } from '../../../utils/branchAvailability';
import { Button, Drawer } from '../AdminUI';
import type { AdminUser } from '../AdminLayout';

interface BranchesScreenProps {
  currentUser: AdminUser;
  onShowToast: (message: string, type?: 'success' | 'error') => void;
  onManageRooms: (id: number, tab: 'rooms' | 'types') => void;
}

const emptyForm = { name: '', address: '', hotline: '', operation: 'active' as BranchOperation, closure_start: '', closure_end: '' };
const inputStyle = 'mt-1 w-full rounded-lg border border-[#DDD7CE] bg-white px-3 py-2.5 text-sm';

export function BranchesScreen({ currentUser, onShowToast, onManageRooms }: BranchesScreenProps) {
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState(false);
  const [editor, setEditor] = useState<{ id?: number; mode: 'details' | 'schedule' } | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const today = bangkokDateString();
  const loadBranches = useCallback(async () => {
    setLoading(true);
    setListError(false);
    try {
      setBranches(await adminApi.getBranches(currentUser.role));
    } catch {
      setListError(true);
    } finally {
      setLoading(false);
    }
  }, [currentUser.role]);
  useEffect(() => { if (currentUser.role === 'admin') void loadBranches(); }, [currentUser.role, loadBranches]);

  function openEditor(mode: 'details' | 'schedule', branch?: BranchItem) {
    setError('');
    setForm(branch ? { name: branch.name, address: branch.address, hotline: branch.hotline || '',
      operation: branch.operation || 'active', closure_start: branch.closure_start || today, closure_end: branch.closure_end || '' } : emptyForm);
    setEditor({ id: branch?.id, mode });
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!editor || saving) return;
    setSaving(true);
    setError('');
    try {
      if (editor.mode === 'details') {
        const details: BranchDetails = { name: form.name.trim(), address: form.address.trim(), hotline: form.hotline.trim() };
        if (!details.name || !details.address || !isValidPhoneNumber(details.hotline)) {
          setError('Nhập tên, địa chỉ và số điện thoại hợp lệ.');
          return;
        }
        if (editor.id) await adminApi.updateBranch(editor.id, details, currentUser.role);
        else await adminApi.createBranch(details, currentUser.role);
      } else if (editor.id) {
        await adminApi.updateBranch(editor.id, {
          operation: form.operation,
          closure_start: form.operation === 'active' ? null : form.closure_start,
          closure_end: form.operation === 'maintenance' ? form.closure_end : null,
        }, currentUser.role);
      }
      setEditor(null);
      onShowToast('Đã lưu chi nhánh.', 'success');
      void loadBranches();
    } catch (cause: any) {
      const message = cause?.response?.data?.message;
      setError(typeof message === 'string' ? message : 'Không lưu được chi nhánh. Vui lòng thử lại.');
    } finally {
      setSaving(false);
    }
  }

  if (currentUser.role !== 'admin') return <p>Bạn không có quyền quản lý chi nhánh.</p>;
  return <div className="space-y-4">
    <div className="flex justify-end"><Button onClick={() => openEditor('details')}>Thêm chi nhánh</Button></div>
    {loading && <p role="status" className="text-sm text-stone-600">Đang tải chi nhánh…</p>}
    {listError && <div role="alert" className="flex items-center gap-3 text-sm text-red-800"><span>Không tải được dữ liệu chi nhánh.</span><Button variant="secondary" onClick={loadBranches}>Thử lại</Button></div>}
    <div className="overflow-x-auto rounded-xl border border-[#E5E0D8] bg-white">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead className="border-b bg-[#FAF9F7] text-xs text-stone-600">
          <tr>{['Chi nhánh', 'Vận hành', 'Danh mục phòng', 'Thao tác'].map(label => <th key={label} scope="col" className="px-4 py-3">{label}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-stone-200">
          {branches.map(branch => {
            const past = branch.closure_end && branch.closure_end < today;
            const scheduled = branch.closure_start && branch.closure_start > today;
            const operation = past ? 'active' : branch.operation;
            const title = operation === 'maintenance' ? (scheduled ? 'Đã lên lịch bảo trì' : 'Đang bảo trì')
              : operation === 'temporarily_closed' ? (scheduled ? 'Đã lên lịch tạm đóng cửa' : 'Tạm đóng cửa') : 'Đang hoạt động';
            return <tr key={branch.id}>
              <th scope="row" className="px-4 py-4 align-top"><p className="text-stone-900">{branch.name}</p><p className="mt-1 font-normal text-stone-600">{branch.address}</p><p className="font-normal text-stone-600">{branch.hotline}</p></th>
              <td className="px-4 py-4 align-top"><span className={`rounded-full px-2 py-1 text-xs font-medium ${operation === 'active' ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900'}`}>{title}</span>
                {branch.closure_start && !past && <p className="mt-2 text-xs text-stone-600">Từ {branchDateLabel(branch.closure_start)}{branch.closure_end && ` đến hết ${branchDateLabel(branch.closure_end)}`}</p>}</td>
              <td className="space-y-2 px-4 py-4 align-top"><button className="block text-[#98502F] hover:underline" onClick={() => onManageRooms(branch.id, 'types')}>{branch.total_room_types ?? 0} loại phòng</button><button className="block text-[#98502F] hover:underline" onClick={() => onManageRooms(branch.id, 'rooms')}>{branch.total_rooms} phòng</button></td>
              <td className="space-y-2 px-4 py-4 align-top"><button className="block text-[#98502F] hover:underline" onClick={() => openEditor('details', branch)}>Sửa thông tin</button><button className="block text-[#98502F] hover:underline" onClick={() => openEditor('schedule', branch)}>Đổi trạng thái</button></td>
            </tr>;
          })}
        </tbody>
      </table>
    </div>
    <Drawer isOpen={editor !== null} onClose={() => { if (!saving) setEditor(null); }}
      title={editor?.mode === 'schedule' ? 'Vận hành chi nhánh' : editor?.id ? 'Sửa thông tin chi nhánh' : 'Thêm chi nhánh'}
      footer={<><Button variant="secondary" disabled={saving} onClick={() => setEditor(null)}>Hủy</Button><button form="branch-editor" type="submit" disabled={saving} className="rounded-md bg-[#9A4E2A] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{saving ? 'Đang lưu…' : 'Lưu chi nhánh'}</button></>}>
      <form id="branch-editor" className="space-y-4" onSubmit={save}>
        {editor?.mode === 'details' ? <>
          <label className="block">Tên chi nhánh<input required maxLength={255} className={inputStyle} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
          <label className="block">Địa chỉ<input required maxLength={255} className={inputStyle} value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} /></label>
          <label className="block">Hotline<input required type="tel" className={inputStyle} value={form.hotline} onChange={e => setForm({ ...form, hotline: e.target.value })} /></label>
        </> : <>
          <h4 className="font-semibold">{form.name}</h4>
          <label className="block">Trạng thái<select className={inputStyle} value={form.operation} onChange={e => setForm({ ...form, operation: e.target.value as BranchOperation })}>
            <option value="active">Hoạt động</option><option value="maintenance">Bảo trì</option><option value="temporarily_closed">Tạm đóng cửa</option>
          </select></label>
          {form.operation !== 'active' && <label className="block">Ngày bắt đầu<input required type="date" className={inputStyle} value={form.closure_start} onChange={e => setForm({ ...form, closure_start: e.target.value })} /></label>}
          {form.operation === 'maintenance' && <label className="block">Ngày kết thúc (tính cả ngày này)<input required type="date" min={form.closure_start} className={inputStyle} value={form.closure_end} onChange={e => setForm({ ...form, closure_end: e.target.value })} /></label>}
          {form.operation === 'temporarily_closed' && <p className="text-sm text-stone-600">Chi nhánh ngừng nhận đặt phòng từ ngày bắt đầu cho đến khi bạn mở lại.</p>}
        </>}
        {error && <p role="alert" className="rounded-md bg-red-50 p-3 text-red-800">{error}</p>}
      </form>
    </Drawer>
  </div>;
}
