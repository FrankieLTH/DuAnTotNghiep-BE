import api from '../../../services/api';
import { cash, errorText } from './rooms/PropertyUI';
import { DateInput } from '../../ui/DateInput';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  TableContainer,
  TableHeader,
  TableRow,
  Badge,
  Button,
  Drawer,
  Modal,
  Select,
  ConfirmDialog,
  formatMoney,
  formatDate,
  formatDateTime,
  Input,
} from '../AdminUI';
import { IconSearch, IconLock, IconUnlock, IconEye, IconEyeOff, IconEdit, IconPlus } from '../AdminIcons';
import { AdminUser } from '../AdminLayout';
import { adminApi, adminService, AdminCustomerItem, isValidEmail, isValidPhoneNumber } from '../../../services/adminService';

type CustomerDetail = AdminCustomerItem;

interface CustomersScreenProps {
  currentUser: AdminUser;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

type StatusFilter = 'all' | 'active' | 'hidden' | 'blocked';

export const CustomersScreen: React.FC<CustomersScreenProps> = ({ currentUser, onShowToast }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  const [customers, setCustomers] = useState<AdminCustomerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [totalCount, setTotalCount] = useState(0);

  const [selectedCustomer, setSelectedCustomer] = useState<CustomerDetail | null>(null);
  const [showDrawer, setShowDrawer] = useState(false);
  const [showBlockConfirm, setShowBlockConfirm] = useState(false);
  const [blockReason, setBlockReason] = useState('');
  const [actionSaving, setActionSaving] = useState(false);

  const [showAddDrawer, setShowAddDrawer] = useState(false);
  const [addForm, setAddForm] = useState({ full_name: '', email: '', phone: '' });
  const [addSaving, setAddSaving] = useState(false);

  const [showEditDrawer, setShowEditDrawer] = useState(false);
  const [editTarget, setEditTarget] = useState<AdminCustomerItem | null>(null);
  const [editForm, setEditForm] = useState({ full_name: '', email: '', phone: '', date_of_birth: '', id_type: '' as '' | 'cccd' | 'passport', id_number: '' });
  const [editSaving, setEditSaving] = useState(false);
  const [showHideConfirm, setShowHideConfirm] = useState(false);
  const [hideTarget, setHideTarget] = useState<AdminCustomerItem | null>(null);

  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadCustomers = useCallback(async (page = 1, search = searchQuery, status = statusFilter) => {
    setLoading(true);
    try {
      const data = await adminApi.getCustomers(search, status, currentUser.role, 1, 100);
      const list = Array.isArray(data) ? data : (data?.items ?? data?.customers ?? []);
      setCustomers(list);
      setTotalCount(list.length);
    } catch {
      setCustomers([]);
    } finally {
      setLoading(false);
    }
  }, [currentUser.role, searchQuery, statusFilter]);

  useEffect(() => { loadCustomers(1, searchQuery, statusFilter); }, [statusFilter]);

  const handleSearch = (val: string) => {
    setSearchQuery(val);
    setCurrentPage(1);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => loadCustomers(1, val, statusFilter), 400);
  };

  const viewCustomer = async (c: AdminCustomerItem) => {
    try {
      const history = await adminApi.getCustomerHistory(c.id, currentUser.role);
      setSelectedCustomer({ ...c, ...history?.customer, bookings: history?.bookings ?? [] });
    } catch {
      setSelectedCustomer({ ...c, bookings: [] });
    }
    setShowDrawer(true);
  };

  const handleToggleBlock = async () => {
    if (!selectedCustomer) return;
    setActionSaving(true);
    try {
      const willBlock = !selectedCustomer.is_blocked;
      await adminApi.toggleBlockCustomer(selectedCustomer.id, willBlock, blockReason, currentUser.role);
      onShowToast(`Đã ${willBlock ? 'khóa' : 'mở khóa'} tài khoản "${selectedCustomer.full_name}".`, willBlock ? 'warning' : 'success');
      setShowBlockConfirm(false);
      setBlockReason('');
      setShowDrawer(false);
      await loadCustomers();
    } catch (err: any) {
      onShowToast(err?.response?.data?.message || 'Lỗi khi thao tác tài khoản.', 'error');
    } finally {
      setActionSaving(false);
    }
  };

  const openHideConfirm = (c: AdminCustomerItem) => {
    setHideTarget(c);
    setShowHideConfirm(true);
  };

  const handleToggleHide = async () => {
    if (!hideTarget) return;
    setActionSaving(true);
    try {
      const isHidden = !!(hideTarget as any).is_hidden;
      await adminApi.toggleHideCustomer(hideTarget.id, !isHidden, currentUser.role);
      onShowToast(`Đã ${!isHidden ? 'ẩn' : 'hiện lại'} tài khoản "${hideTarget.full_name}".`, !isHidden ? 'warning' : 'success');
      setShowHideConfirm(false);
      setHideTarget(null);
      setShowDrawer(false);
      await loadCustomers();
    } catch (err: any) {
      onShowToast(err?.response?.data?.message || 'Lỗi khi thao tác tài khoản.', 'error');
    } finally {
      setActionSaving(false);
    }
  };

  const [selectedBookingDetail, setSelectedBookingDetail] = useState<any | null>(null);
  const [loadingBookingDetail, setLoadingBookingDetail] = useState(false);

  const openHistoryBookingDetail = async (bookingId: number) => {
    if (!bookingId) return;
    setLoadingBookingDetail(true);
    try {
      const detail = await adminService.getBookingDetail(bookingId, currentUser.role);
      setSelectedBookingDetail(detail);
    } catch (err: any) {
      onShowToast(err?.message || 'Không tải được chi tiết đơn đặt phòng.', 'error');
    } finally {
      setLoadingBookingDetail(false);
    }
  };

  const openEdit = (c: AdminCustomerItem) => {
    setEditTarget(c);
    setEditForm({
      full_name: c.full_name || '',
      email: c.email || '',
      phone: c.phone || '',
      date_of_birth: c.date_of_birth || '',
      id_type: (c.id_type as '' | 'cccd' | 'passport' | null) || '',
      id_number: c.id_number || '',
    });
    setShowEditDrawer(true);
  };

  const handleEditCustomer = async () => {
    if (!editTarget) return;
    if (!editForm.full_name.trim() || !editForm.email.trim()) {
      onShowToast('Vui lòng nhập họ tên và email.', 'error');
      return;
    }
    if (!isValidEmail(editForm.email)) {
      onShowToast('Địa chỉ email không đúng định dạng.', 'error');
      return;
    }
    if (editForm.phone && !isValidPhoneNumber(editForm.phone)) {
      onShowToast('Số điện thoại không đúng định dạng Việt Nam.', 'error');
      return;
    }
    const idNumber = editForm.id_number.trim();
    if (!!editForm.id_type !== !!idNumber) {
      onShowToast('Vui lòng nhập đủ loại và số giấy tờ, hoặc để trống cả hai.', 'error');
      return;
    }
    if (editForm.id_type === 'cccd' && idNumber && !/^(?:\d{9}|\d{12})$/.test(idNumber)) {
      onShowToast('Số CCCD phải gồm 9 hoặc 12 chữ số.', 'error');
      return;
    }
    if (editForm.id_type === 'passport' && idNumber && !/^[A-Za-z0-9]{6,15}$/.test(idNumber)) {
      onShowToast('Số hộ chiếu phải gồm 6–15 chữ cái hoặc chữ số.', 'error');
      return;
    }
    setEditSaving(true);
    try {
      await adminApi.updateCustomer(editTarget.id, {
        full_name: editForm.full_name.trim(),
        email: editForm.email.trim().toLowerCase(),
        phone: editForm.phone.replace(/[\s.-]/g, ''),
        date_of_birth: editForm.date_of_birth || null,
        id_type: editForm.id_type || null,
        id_number: idNumber || null,
      }, currentUser.role);
      onShowToast(`Đã cập nhật tài khoản "${editForm.full_name.trim()}".`, 'success');
      setShowEditDrawer(false);
      setEditTarget(null);
      setShowDrawer(false);
      await loadCustomers();
    } catch (err: any) {
      onShowToast(err?.response?.data?.message || 'Lỗi khi cập nhật tài khoản.', 'error');
    } finally {
      setEditSaving(false);
    }
  };

  const handleAddCustomer = async () => {
    if (!addForm.full_name.trim() || !addForm.email.trim()) {
      onShowToast('Vui lòng nhập họ tên và email.', 'error');
      return;
    }
    if (!isValidEmail(addForm.email)) {
      onShowToast('Địa chỉ email/gmail không đúng định dạng (VD: example@gmail.com).', 'error');
      return;
    }
    if (addForm.phone && !isValidPhoneNumber(addForm.phone)) {
      onShowToast('Số điện thoại không đúng định dạng (phải là số điện thoại Việt Nam gồm 10 chữ số, VD: 0901234567).', 'error');
      return;
    }
    setAddSaving(true);
    try {
      await adminApi.createCustomer(addForm, currentUser.role);
      onShowToast(`Đã thêm khách hàng "${addForm.full_name}"!`, 'success');
      setShowAddDrawer(false);
      setAddForm({ full_name: '', email: '', phone: '' });
      await loadCustomers();
    } catch (err: any) {
      onShowToast(err?.response?.data?.message || 'Lỗi khi thêm khách hàng.', 'error');
    } finally {
      setAddSaving(false);
    }
  };

  const statusTabs: { key: StatusFilter; label: string }[] = [
    { key: 'all', label: 'Tất cả' },
    { key: 'active', label: 'Hoạt động' },
    { key: 'hidden', label: 'Đã ẩn' },
    { key: 'blocked', label: 'Bị chặn' },
  ];

  const filteredCustomers = customers.filter((c) => {
    const h = c as any;
    if (statusFilter === 'blocked') return c.is_blocked;
    if (statusFilter === 'hidden') return h.is_hidden && !c.is_blocked;
    if (statusFilter === 'active') return !c.is_blocked && !h.is_hidden;
    return true;
  });
  const pageItems = filteredCustomers.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const totalPages = Math.ceil(filteredCustomers.length / pageSize);

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 border border-[#E5E0D8] rounded-[6px]">
        <div>
          <h2 className="text-sm font-semibold text-[#1C1917]">Quản lý khách hàng</h2>
          <p className="text-xs text-[#78716C] mt-0.5">Tìm kiếm theo họ tên, email hoặc số điện thoại</p>
        </div>
        <Button variant="primary" size="sm" icon={<IconPlus className="w-4 h-4" />} onClick={() => setShowAddDrawer(true)}>
          Thêm khách hàng
        </Button>
      </div>

      {/* Filter Tabs + Search */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1 bg-[#F4F2EE] rounded-[6px] p-1">
          {statusTabs.map((tab) => (
            <button
              key={tab.key}
              onClick={() => { setStatusFilter(tab.key); setCurrentPage(1); }}
              className={`px-3 py-1.5 rounded-[4px] text-xs font-medium transition-colors cursor-pointer ${
                statusFilter === tab.key ? 'bg-white text-[#1C1917] shadow-sm' : 'text-[#78716C] hover:text-[#1C1917]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <IconSearch className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#78716C]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => handleSearch(e.target.value)}
            placeholder="Tìm theo email, SĐT, họ tên..."
            className="w-full pl-8 pr-3 py-2 text-xs border border-[#E5E0D8] rounded-[6px] focus:outline-none focus:ring-1 focus:ring-[#B4532A] bg-white"
          />
        </div>
      </div>

      {/* Table */}
      <TableContainer>
        <TableHeader>
          <tr>
            <th className="py-3 px-3.5">Khách hàng</th>
            <th className="py-3 px-3.5">Email</th>
            <th className="py-3 px-3.5">Điện thoại</th>
            <th className="py-3 px-3.5 text-center">Số đơn</th>
            <th className="py-3 px-3.5">Loại tài khoản</th>
            <th className="py-3 px-3.5">Ngày tạo</th>
            <th className="py-3 px-3.5 text-center">Trạng thái</th>
            <th className="py-3 px-3.5 text-right">Thao tác</th>
          </tr>
        </TableHeader>
        <tbody>
          {loading ? (
            <tr><td colSpan={8} className="py-10 text-center text-xs text-[#78716C]">Đang tải...</td></tr>
          ) : pageItems.length === 0 ? (
            <tr><td colSpan={8} className="py-10 text-center text-xs text-[#78716C]">Không tìm thấy khách hàng nào.</td></tr>
          ) : pageItems.map((c) => {
            const h = c as any;
            return (
              <TableRow key={c.id}>
                <td className="py-2.5 px-3.5 font-medium text-xs text-[#1C1917]">{c.full_name} <small>#{c.id}</small></td>
                <td className="py-2.5 px-3.5 text-xs text-[#78716C]">{c.email}</td>
                <td className="py-2.5 px-3.5 font-mono text-xs text-[#78716C]">{(c as any).phone || '—'}</td>
                <td className="py-2.5 px-3.5 text-center font-mono font-bold text-xs text-[#1C1917]">
                  {c.total_bookings_count ?? '—'}
                </td>
                <td className="py-2.5 px-3.5">
                  <Badge variant={c.account_type === 'REGISTERED' ? 'info' : 'neutral'} size="sm">
                    {c.account_type === 'REGISTERED' ? 'Có tài khoản' : c.account_type === 'GUEST_UNACTIVATED' ? 'Khách vãng lai' : 'Chưa xác định'}
                  </Badge>
                </td>
                <td className="py-2.5 px-3.5 text-xs text-[#78716C]">{formatDate(c.created_at)}</td>
                <td className="py-2.5 px-3.5 text-center">
                  {c.is_blocked ? (
                    <div className="inline-flex flex-col items-center gap-0.5">
                      <Badge variant="danger" size="sm">Bị chặn</Badge>
                      {(c as any).block_reason && (
                        <span className="text-[10px] text-[#DC2626] max-w-[140px] truncate" title={(c as any).block_reason}>
                          {(c as any).block_reason}
                        </span>
                      )}
                    </div>
                  ) : h.is_hidden ? (
                    <Badge variant="neutral" size="sm">Đã ẩn</Badge>
                  ) : (
                    <Badge variant="success" size="sm">Bình thường</Badge>
                  )}
                </td>
                <td className="py-2.5 px-3.5 text-right">
                  <div className="flex items-center justify-end gap-1.5">
                    <Button variant="outline" size="sm" icon={<IconEye className="w-3.5 h-3.5" />} onClick={() => viewCustomer(c)}>
                      Xem
                    </Button>
                    <Button variant="outline" size="sm" icon={<IconEdit className="w-3.5 h-3.5" />} onClick={() => openEdit(c)}>
                      Sửa
                    </Button>
                    <Button variant="secondary" size="sm" icon={h.is_hidden ? <IconEye className="w-3.5 h-3.5" /> : <IconEyeOff className="w-3.5 h-3.5" />} onClick={() => openHideConfirm(c)}>
                      {h.is_hidden ? 'Hiện' : 'Ẩn'}
                    </Button>
                    <Button
                      variant={c.is_blocked ? 'primary' : 'secondary'}
                      size="sm"
                      icon={c.is_blocked ? <IconUnlock className="w-3.5 h-3.5" /> : <IconLock className="w-3.5 h-3.5" />}
                      onClick={() => { setSelectedCustomer(c as any); setShowBlockConfirm(true); }}
                    >
                      {c.is_blocked ? 'Mở khóa' : 'Chặn'}
                    </Button>
                  </div>
                </td>
              </TableRow>
            );
          })}
        </tbody>
      </TableContainer>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-[#78716C]">
          <span>Hiển thị {pageItems.length} / {filteredCustomers.length} khách hàng</span>
          <div className="flex items-center gap-1">
            <button
              disabled={currentPage === 1}
              onClick={() => setCurrentPage(p => p - 1)}
              className="px-2.5 py-1.5 border border-[#E5E0D8] rounded-[4px] hover:bg-[#F4F2EE] disabled:opacity-40 cursor-pointer"
            >
              ‹
            </button>
            <span className="px-2 font-medium text-[#1C1917]">{currentPage} / {totalPages}</span>
            <button
              disabled={currentPage === totalPages}
              onClick={() => setCurrentPage(p => p + 1)}
              className="px-2.5 py-1.5 border border-[#E5E0D8] rounded-[4px] hover:bg-[#F4F2EE] disabled:opacity-40 cursor-pointer"
            >
              ›
            </button>
          </div>
        </div>
      )}

      {/* Drawer: Chi tiết khách hàng */}
      <Drawer
        isOpen={showDrawer && selectedCustomer !== null}
        onClose={() => setShowDrawer(false)}
        title="Thông tin khách hàng"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <Button
              variant={selectedCustomer?.is_blocked ? 'primary' : 'danger'}
              size="md"
              icon={selectedCustomer?.is_blocked ? <IconUnlock className="w-3.5 h-3.5" /> : <IconLock className="w-3.5 h-3.5" />}
              onClick={() => setShowBlockConfirm(true)}
            >
              {selectedCustomer?.is_blocked ? 'Mở khóa tài khoản' : 'Chặn tài khoản'}
            </Button>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="md" icon={<IconEdit className="w-3.5 h-3.5" />} onClick={() => selectedCustomer && openEdit(selectedCustomer)}>
                Sửa
              </Button>
              <Button variant="secondary" size="md" icon={selectedCustomer?.is_hidden ? <IconEye className="w-3.5 h-3.5" /> : <IconEyeOff className="w-3.5 h-3.5" />} onClick={() => selectedCustomer && openHideConfirm(selectedCustomer)}>
                {selectedCustomer?.is_hidden ? 'Hiện lại' : 'Ẩn'}
              </Button>
              <Button variant="outline" size="md" onClick={() => setShowDrawer(false)}>Đóng</Button>
            </div>
          </div>
        }
      >
        {selectedCustomer && (
          <div className="space-y-4 text-xs">
            {currentUser.role==='admin' && <MergeAccounts key={selectedCustomer.id} master={selectedCustomer.id}
              done={()=>{setShowDrawer(false);void loadCustomers();onShowToast('Đã gộp tài khoản và ghi nhật ký.', 'success')}}/>}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="text-[#78716C] mb-0.5">Họ và tên</div>
                <div className="font-semibold text-[#1C1917]">{selectedCustomer.full_name}</div>
              </div>
              <div>
                <div className="text-[#78716C] mb-0.5">Email</div>
                <div className="text-[#1C1917]">{selectedCustomer.email}</div>
              </div>
              <div>
                <div className="text-[#78716C] mb-0.5">Số điện thoại</div>
                <div className="font-mono text-[#1C1917]">{(selectedCustomer as any).phone || '—'}</div>
              </div>
              <div>
                <div className="text-[#78716C] mb-0.5">Loại tài khoản</div>
                <Badge variant={selectedCustomer.account_type === 'REGISTERED' ? 'info' : 'neutral'} size="sm">
                  {selectedCustomer.account_type === 'REGISTERED' ? 'Có tài khoản' : selectedCustomer.account_type === 'GUEST_UNACTIVATED' ? 'Khách vãng lai' : 'Chưa xác định'}
                </Badge>
              </div>
              <div>
                <div className="text-[#78716C] mb-0.5">Trạng thái</div>
                {selectedCustomer.is_blocked ? (
                  <Badge variant="danger" size="sm">Bị chặn</Badge>
                ) : selectedCustomer.is_hidden ? (
                  <Badge variant="neutral" size="sm">Đã ẩn</Badge>
                ) : (
                  <Badge variant="success" size="sm">Bình thường</Badge>
                )}
              </div>
              <div>
                <div className="text-[#78716C] mb-0.5">Ngày sinh</div>
                <div className="text-[#1C1917]">{selectedCustomer.date_of_birth ? formatDate(selectedCustomer.date_of_birth) : '—'}</div>
              </div>
              <div>
                <div className="text-[#78716C] mb-0.5">Giấy tờ</div>
                <div className="text-[#1C1917]">
                  {selectedCustomer.id_number ? `${selectedCustomer.id_type === 'passport' ? 'Hộ chiếu' : 'CCCD'} · ${selectedCustomer.id_number}` : '—'}
                </div>
              </div>
              <div>
                <div className="text-[#78716C] mb-0.5">Ngày tạo</div>
                <div className="text-[#1C1917]">{formatDate(selectedCustomer.created_at)}</div>
              </div>
            </div>

            {selectedCustomer.is_blocked && (
              <div className="bg-[#FDF2F2] border border-[#FECACA] rounded-[6px] p-2.5 text-xs">
                <div className="font-semibold text-[#DC2626]">Tài khoản đang bị chặn</div>
                <div className="text-[#78716C] mt-0.5">
                  Lý do chặn: <span className="text-[#1C1917] font-medium">{(selectedCustomer as any).block_reason || 'Không ghi nhận lý do cụ thể'}</span>
                </div>
              </div>
            )}

            {/* Lịch sử đặt phòng */}
            <div className="border-t border-[#E5E0D8] pt-3">
              <h4 className="font-semibold text-[#1C1917] mb-2">
                Lịch sử đặt phòng ({selectedCustomer.total_bookings_count ?? 0} đơn)
              </h4>
              {selectedCustomer.bookings && selectedCustomer.bookings.length > 0 ? (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {selectedCustomer.bookings.map((b: any, idx: number) => (
                    <div
                      key={b.id || idx}
                      className="flex items-center justify-between gap-2 p-2.5 bg-[#F8F6F1] rounded-[4px] border border-[#E5E0D8] hover:border-[#B4532A]/60 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-bold text-[#1C1917]">{b.booking_code || b.code}</div>
                        <div className="text-[#78716C] mt-0.5">
                          {b.room_type_name ? `${b.room_type_name} · ` : ''}
                          {formatDate(b.check_in || b.booked_start_time || b.checkIn)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right">
                          <div className="font-bold text-[#B4532A]">{formatMoney(b.total_amount || b.totalAmount || 0)}</div>
                          <Badge variant={b.booking_status === 'confirmed' || b.status === 'confirmed' ? 'success' : 'neutral'} size="sm">
                            {b.booking_status || b.status}
                          </Badge>
                        </div>
                        {b.id && (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={loadingBookingDetail}
                            onClick={() => void openHistoryBookingDetail(b.id)}
                          >
                            Chi tiết
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[#78716C] italic">Chưa có đơn đặt phòng nào.</p>
              )}
            </div>
          </div>
        )}
      </Drawer>

      {/* Confirm Block / Unblock */}
      <ConfirmDialog
        isOpen={showBlockConfirm}
        onClose={() => { setShowBlockConfirm(false); setBlockReason(''); }}
        onConfirm={handleToggleBlock}
        title={selectedCustomer?.is_blocked ? 'Mở khóa tài khoản' : 'Chặn tài khoản khách hàng'}
        message={`Bạn có chắc muốn ${selectedCustomer?.is_blocked ? 'mở khóa' : 'chặn'} tài khoản "${selectedCustomer?.full_name}"?`}
        confirmLabel={selectedCustomer?.is_blocked ? 'Xác nhận mở khóa' : 'Chặn tài khoản'}
        variant={selectedCustomer?.is_blocked ? 'primary' : 'danger'}
        reasonRequired={!selectedCustomer?.is_blocked}
        reasonValue={blockReason}
        onReasonChange={setBlockReason}
      />

      {/* Confirm Hide / Unhide (soft delete) */}
      <ConfirmDialog
        isOpen={showHideConfirm}
        onClose={() => { setShowHideConfirm(false); setHideTarget(null); }}
        onConfirm={handleToggleHide}
        title={hideTarget?.is_hidden ? 'Hiện lại tài khoản' : 'Ẩn tài khoản khách hàng'}
        message={hideTarget?.is_hidden
          ? `Hiện lại tài khoản "${hideTarget?.full_name}"? Khách có thể đăng nhập và tra cứu đơn trở lại.`
          : `Ẩn tài khoản "${hideTarget?.full_name}"? Tài khoản sẽ không đăng nhập được, nhưng toàn bộ đơn, thanh toán và lịch sử vẫn được giữ.`}
        confirmLabel={hideTarget?.is_hidden ? 'Hiện lại' : 'Ẩn tài khoản'}
        variant={hideTarget?.is_hidden ? 'primary' : 'danger'}
      />

      {/* Drawer: Thêm khách hàng */}
      <Drawer
        isOpen={showAddDrawer}
        onClose={() => setShowAddDrawer(false)}
        title="Thêm khách hàng mới"
        footer={
          <div className="flex justify-end gap-2 w-full">
            <Button variant="secondary" size="md" onClick={() => setShowAddDrawer(false)} disabled={addSaving}>Hủy</Button>
            <Button variant="primary" size="md" onClick={handleAddCustomer} disabled={addSaving}>
              {addSaving ? 'Đang lưu...' : 'Thêm khách hàng'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="p-2.5 bg-[#FDF7EE] border border-[#F7DCB4] rounded-[6px] text-[#9C5B14]">
            Khách hàng sẽ được tạo hồ sơ chưa kích hoạt. Tài khoản được kích hoạt sau khi khách thanh toán đơn đầu tiên và xác nhận đăng ký; không dùng mật khẩu.
          </div>
          <Input label="Họ và tên *" value={addForm.full_name}
            onChange={(e) => setAddForm({ ...addForm, full_name: e.target.value })}
            placeholder="Nhập họ tên đầy đủ" />
          <Input label="Địa chỉ email *" value={addForm.email}
            onChange={(e) => setAddForm({ ...addForm, email: e.target.value })}
            placeholder="khachhang@example.com" />
          <Input label="Số điện thoại" value={addForm.phone}
            onChange={(e) => setAddForm({ ...addForm, phone: e.target.value })}
            placeholder="0901234567" />
        </div>
      </Drawer>

      {/* Drawer: Sửa tài khoản khách hàng */}
      <Drawer
        isOpen={showEditDrawer}
        onClose={() => { setShowEditDrawer(false); setEditTarget(null); }}
        title="Sửa tài khoản khách hàng"
        footer={
          <div className="flex justify-end gap-2 w-full">
            <Button variant="secondary" size="md" onClick={() => { setShowEditDrawer(false); setEditTarget(null); }} disabled={editSaving}>Hủy</Button>
            <Button variant="primary" size="md" onClick={handleEditCustomer} disabled={editSaving}>
              {editSaving ? 'Đang lưu...' : 'Lưu thay đổi'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="p-2.5 bg-[#FDF7EE] border border-[#F7DCB4] rounded-[6px] text-[#9C5B14]">
            Đổi email sẽ đổi luôn địa chỉ đăng nhập của khách. Thao tác này có ghi audit log.
          </div>
          <Input label="Họ và tên *" value={editForm.full_name}
            onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })}
            placeholder="Nhập họ tên đầy đủ" />
          <Input label="Địa chỉ email *" type="email" value={editForm.email}
            onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
            placeholder="khachhang@example.com" />
          <Input label="Số điện thoại" value={editForm.phone}
            onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
            placeholder="0901234567" />
          <div><label htmlFor="customer-birth-date" className="block text-xs font-medium text-[#44403C] mb-1.5">Ngày sinh</label><DateInput id="customer-birth-date" className="w-full h-9 px-3 text-sm bg-white text-[#1C1917] border border-[#DDD7CE] rounded-[6px]" value={editForm.date_of_birth}
            onValueChange={dateValue => setEditForm({ ...editForm, date_of_birth: dateValue })} /></div>
          <Select
            label="Loại giấy tờ"
            value={editForm.id_type}
            onChange={(e) => {
              const next = e.target.value as '' | 'cccd' | 'passport';
              setEditForm({ ...editForm, id_type: next, id_number: next ? editForm.id_number : '' });
            }}
            options={[
              { value: '', label: 'Chưa có giấy tờ' },
              { value: 'cccd', label: 'CCCD' },
              { value: 'passport', label: 'Hộ chiếu' },
            ]}
          />
          <Input label="Số giấy tờ" value={editForm.id_number} maxLength={50}
            disabled={!editForm.id_type}
            onChange={(e) => setEditForm({ ...editForm, id_number: e.target.value })}
            helperText="CCCD 9 hoặc 12 chữ số; hộ chiếu 6–15 chữ cái hoặc chữ số." />
        </div>
      </Drawer>

      {/* Modal: Chi tiết đơn đặt phòng trong lịch sử khách hàng */}
      <Modal
        isOpen={selectedBookingDetail !== null}
        onClose={() => setSelectedBookingDetail(null)}
        title={`Chi tiết đơn ${selectedBookingDetail?.booking_code || ''}`}
        maxWidth="lg"
        footer={
          <div className="flex justify-end w-full">
            <Button variant="outline" size="md" onClick={() => setSelectedBookingDetail(null)}>Đóng</Button>
          </div>
        }
      >
        {selectedBookingDetail && (
          <div className="space-y-4 text-xs max-h-[75vh] overflow-y-auto pr-1">
            <div className="grid grid-cols-2 gap-3 p-3 bg-[#FAF8F5] rounded-[6px] border border-[#E5E0D8]">
              <div><span className="text-[#78716C]">Chi nhánh:</span> <div className="font-semibold text-[#1C1917]">{selectedBookingDetail.apartment_name || '—'}</div></div>
              <div><span className="text-[#78716C]">Trạng thái:</span> <div className="mt-0.5"><Badge variant="info" size="sm">{selectedBookingDetail.booking_status}</Badge></div></div>
              <div><span className="text-[#78716C]">Nhận phòng:</span> <div className="font-medium">{formatDateTime(selectedBookingDetail.booked_start_time)}</div></div>
              <div><span className="text-[#78716C]">Trả phòng:</span> <div className="font-medium">{formatDateTime(selectedBookingDetail.booked_end_time)}</div></div>
              <div><span className="text-[#78716C]">Số khách:</span> <div className="font-medium">{selectedBookingDetail.adults} người lớn, {selectedBookingDetail.children || 0} trẻ em</div></div>
              <div><span className="text-[#78716C]">Nguồn:</span> <div className="font-medium">{selectedBookingDetail.source === 'admin' ? 'Tại quầy' : 'Online'}</div></div>
            </div>

            {selectedBookingDetail.rooms?.length > 0 && (
              <div>
                <div className="font-semibold text-[#44403C] mb-1.5">Phòng đã đặt</div>
                <div className="space-y-1.5">
                  {selectedBookingDetail.rooms.map((r: any, i: number) => (
                    <div key={i} className="flex justify-between items-center p-2 bg-[#F8F6F1] rounded border border-[#E5E0D8]">
                      <div>
                        <span className="font-medium">{r.room_type_name}</span>
                        {r.room_number && <span className="ml-2 font-mono text-[#B4532A]">({r.room_number})</span>}
                      </div>
                      <span className="font-mono font-semibold">{formatMoney(r.unit_price || r.base_price || 0)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selectedBookingDetail.guests?.length > 0 && (
              <div>
                <div className="font-semibold text-[#44403C] mb-1.5">Danh sách người ở ({selectedBookingDetail.guests.length})</div>
                <div className="space-y-1.5">
                  {selectedBookingDetail.guests.map((g: any, i: number) => (
                    <div key={g.id || i} className="flex justify-between items-center p-2 bg-[#FAF8F5] rounded border border-[#E5E0D8]">
                      <div>
                        <span className="font-medium">{g.full_name || `Khách #${i + 1}`}</span>
                        {g.date_of_birth && <span className="ml-2 text-[#78716C]">({formatDate(g.date_of_birth)})</span>}
                      </div>
                      <span className="font-mono text-[#44403C]">{g.doc_number || 'Chưa có giấy tờ'}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selectedBookingDetail.services?.length > 0 && (
              <div>
                <div className="font-semibold text-[#44403C] mb-1.5">Dịch vụ thêm</div>
                <div className="space-y-1">
                  {selectedBookingDetail.services.map((s: any, i: number) => (
                    <div key={s.id || i} className="flex justify-between py-1 border-b border-[#F4F2EE] last:border-0">
                      <span>{s.service_name} × {s.quantity}</span>
                      <span className="font-mono font-medium">{formatMoney(s.total_price)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="border-t border-[#E5E0D8] pt-3 space-y-1">
              <HistoryCharges booking={selectedBookingDetail} />
              <div className="flex justify-between font-bold">
                <span>Tổng giá trị đơn</span>
                <span className="font-mono text-[#B4532A]">{formatMoney(selectedBookingDetail.total_price ?? selectedBookingDetail.total_amount ?? 0)}</span>
              </div>
              <div className="flex justify-between text-[#78716C]">
                <span>Đã thanh toán</span>
                <span className="font-mono text-[#2A694E]">{formatMoney(selectedBookingDetail.paid_amount || 0)}</span>
              </div>
              <div className="flex justify-between text-[#78716C]">
                <span>{Number(selectedBookingDetail.refund_due_amount)>0 ? 'Còn cần hoàn' : 'Còn cần thu'}</span>
                <span className="font-mono font-semibold text-[#B4532A]">{formatMoney(Number(selectedBookingDetail.refund_due_amount) || selectedBookingDetail.remaining_amount || 0)}</span>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

function MergeAccounts({master,done}:{master:number;done:()=>void}) {
  const [other,select]=useState('');
  const [plan,show]=useState<any>();
  const [password,verify]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,warn]=useState('');
  async function run(){
    setBusy(true);warn('');
    try{
      const {data}=await api.post('/admin/customers/merge'+(plan?'':'/preview'),
        {master_id:master,duplicate_id:Number(other),token:plan?.token,password});
      if(plan) done(); else show(data);
    }catch(e){warn(errorText(e));show(undefined)}
    finally{setBusy(false);verify('')}
  }
  return <details className="rounded-lg border p-3">
    <summary className="cursor-pointer font-semibold">Gộp hồ sơ trùng vào khách #{master}</summary>
    <div className="mt-3 space-y-3">
      <label>Mã khách phụ <input className="border p-2" type="number" min={1} disabled={busy} value={other}
        onChange={e=>{select(e.target.value);show(undefined);verify('');warn('')}}/></label>
      {plan && <>
        {plan.customers.map((c:any)=><div key={c.id} className="bg-stone-50 p-2">
          <b>{c.id===master?'Giữ lại':'Ẩn sau khi gộp'} · #{c.id} {c.full_name}</b>
          <p>{c.email} · {c.phone} · Giấy tờ {c.document?'…'+c.document:'chưa có'}</p>
          <p>Ví {cash(c.wallet_balance)} · Đang giữ {cash(c.wallet_reserved)}</p>
          <div className="max-h-32 overflow-auto">{plan.bookings.filter((b:any)=>b.customer_id===c.id).map((b:any)=>
            <p key={b.id}>{b.booking_code} · {b.booking_status} · {cash(b.total_price)} {b.voucher} {b.payment_pending?'· Chờ thu':''} {b.refund_pending?'· Chờ hoàn':''}</p>)}</div>
        </div>)}
        <b>Chuyển toàn bộ đơn và số dư về #{master} · Ví sau gộp {cash(plan.balance)}</b>
        {plan.blockers.map((x:string)=><p key={x} role="alert">{x}</p>)}
        {!plan.blockers.length && <label>Kiểm tra danh tính trước khi gộp. Nhập mật khẩu Admin tổng
          <input type="password" autoComplete="current-password" className="border p-2 w-full" value={password} onChange={e=>verify(e.target.value)}/></label>}
      </>}
      {error && <p role="alert">{error}</p>}
      <button className="rounded bg-stone-800 text-white p-2 disabled:opacity-50" disabled={busy||!other||!!(plan && (plan.blockers.length || !password))} onClick={run}>
        {plan?'Xác nhận gộp và ẩn hồ sơ phụ':'Đối chiếu hai hồ sơ'}</button>
    </div>
  </details>
}


function HistoryCharges({booking:b}:{booking:any}) {
  const extra = Number(b.extra_bed_total || 0);
  const children = Number(b.child_surcharge_total || 0);
  const discount = Number(b.discount_amount || 0);
  const room = Number(b.room_bill_total || 0) + discount - extra - children;
  const charges: [string,number][] = [
    ['Tiền phòng trước giảm giá',room],
    ['Phụ thu giường phụ',extra],
    ['Phụ thu trẻ em',children],
    ['Dịch vụ',Number(b.services_total || 0)],
    ['Đền bù',Number(b.compensation_amount || 0)],
    ['Giảm giá',-discount],
  ];
  return <>
    {charges.map(([label,value]) => <div key={label} className="flex justify-between gap-2">
      <span>{label}</span><span className="font-mono">{formatMoney(value || 0)}</span>
    </div>)}
    {b.compensation_reason && <p className="text-xs text-stone-600">Lý do đền bù: {b.compensation_reason}</p>}
  </>;
}
