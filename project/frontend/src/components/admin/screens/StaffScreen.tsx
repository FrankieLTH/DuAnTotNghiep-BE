import React, { useEffect, useState } from 'react';
import {
  TableContainer,
  TableHeader,
  TableRow,
  Badge,
  Button,
  Input,
  Select,
  Drawer,
  ConfirmDialog,
  Modal,
} from '../AdminUI';
import { IconPlus, IconLock, IconUnlock, IconRefresh, IconEdit, IconCheck } from '../AdminIcons';
import { AdminUser } from '../AdminLayout';
import { isValidEmail, isValidPhoneNumber } from '../../../services/adminService';
import { adminBackofficeService, StaffApiItem } from '../../../services/adminBackofficeService';

export interface StaffItem {
  id: number;
  name: string;
  email: string;
  phone: string;
  role: 'admin' | 'manager';
  branchId?: number; // 1 = CN1, 2 = CN2; undefined = all (admin)
  branchName?: string;
  isBlocked: boolean;
  createdAt: string;
}

interface StaffScreenProps {
  currentUser: AdminUser;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

export const StaffScreen: React.FC<StaffScreenProps> = ({
  currentUser,
  onShowToast,
}) => {
  // If user is not admin, show Unauthorized view
  if (currentUser.role !== 'admin') {
    return (
      <div className="p-8 bg-white border border-[#E5E0D8] rounded-[6px] text-center space-y-3">
        <div className="w-10 h-10 rounded-full bg-[#FDF2F2] text-[#DC2626] flex items-center justify-center mx-auto font-bold text-lg">
          !
        </div>
        <h2 className="text-base font-bold text-[#1C1917]">Bạn không có quyền truy cập</h2>
        <p className="text-xs text-[#78716C] max-w-sm mx-auto">
          Mục Quản lý nhân viên chỉ dành riêng cho Quản trị viên cấp cao (ADMIN).
        </p>
      </div>
    );
  }

  const [branches, setBranches] = useState<Array<{ id: number; name: string }>>([]);
  const [staffList, setStaffList] = useState<StaffItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const loadStaff = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [staff, branchRows] = await Promise.all([
        adminBackofficeService.listStaff(),
        adminBackofficeService.listBranches(),
      ]);
      setStaffList(staff);
      setBranches(branchRows);
    } catch (error: any) {
      setLoadError(error?.response?.data?.message || 'Không tải được danh sách nhân viên.');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { void loadStaff(); }, []);
  const [selectedStaff, setSelectedStaff] = useState<StaffItem | null>(null);
  const [showDrawer, setShowDrawer] = useState<boolean>(false);
  const [showBlockConfirm, setShowBlockConfirm] = useState<boolean>(false);
  const [showResetPassModal, setShowResetPassModal] = useState<boolean>(false);
  const [tempPassword, setTempPassword] = useState<string>('');
  const [staffTarget, setStaffTarget] = useState<StaffItem | null>(null);

  // Form states for Add/Edit
  const [formData, setFormData] = useState<{
    name: string;
    email: string;
    phone: string;
    role: 'admin' | 'manager';
    branchId: number;
  }>({
    name: '',
    email: '',
    phone: '',
    role: 'manager',
    branchId: 1,
  });

  const handleOpenAdd = () => {
    setSelectedStaff(null);
    setFormData({
      name: '',
      email: '',
      phone: '',
      role: 'manager',
      branchId: branches[0]?.id || 1,
    });
    setShowDrawer(true);
  };

  const handleOpenEdit = (st: StaffItem) => {
    setSelectedStaff(st);
    setFormData({
      name: st.name,
      email: st.email,
      phone: st.phone,
      role: st.role,
      branchId: st.branchId || branches[0]?.id || 1,
    });
    setShowDrawer(true);
  };

  const handleSaveStaff = async () => {
    if (!formData.name.trim() || !formData.email.trim()) {
      onShowToast('Vui lòng nhập họ tên và email nhân viên.', 'error');
      return;
    }
    if (!isValidEmail(formData.email)) {
      onShowToast('Email nhân viên không đúng định dạng.', 'error');
      return;
    }
    if (formData.phone && !isValidPhoneNumber(formData.phone)) {
      onShowToast('Số điện thoại nhân viên không đúng định dạng.', 'error');
      return;
    }
    if (formData.role === 'manager' && !formData.branchId) {
      onShowToast('Quản lý phải được gắn với một chi nhánh.', 'error');
      return;
    }
    const payload = {
      full_name: formData.name.trim(),
      email: formData.email.trim().toLowerCase(),
      phone: formData.phone.trim(),
      role: formData.role,
      apartment_id: formData.role === 'manager' ? Number(formData.branchId) : undefined,
    };
    try {
      if (selectedStaff) {
        await adminBackofficeService.updateStaffProfile(selectedStaff.id, payload);
        onShowToast(`Đã cập nhật nhân viên "${payload.full_name}".`, 'success');
      } else {
        const result = await adminBackofficeService.createStaff(payload);
        setTempPassword(result.temporary_password);
        setStaffTarget({ id: result.staff_id, name: payload.full_name, email: payload.email } as StaffItem);
        setShowResetPassModal(true);
        onShowToast(`Đã tạo nhân viên "${payload.full_name}".`, 'success');
      }
      await loadStaff();
      setShowDrawer(false);
    } catch (error: any) {
      onShowToast(error?.response?.data?.message || 'Không thể lưu nhân viên.', 'error');
    }
  };

  const handleToggleBlockStaff = async () => {
    if (!staffTarget) return;
    if (staffTarget.role === 'admin' && !staffTarget.isBlocked) {
      const activeAdmins = staffList.filter((item) => item.role === 'admin' && !item.isBlocked);
      if (activeAdmins.length <= 1) {
        onShowToast('Không thể khóa Admin hoạt động cuối cùng.', 'error');
        setStaffTarget(null);
        return;
      }
    }
    const nextBlock = !staffTarget.isBlocked;
    try {
      await adminBackofficeService.updateStaffRoleBlock(staffTarget.id, { is_blocked: nextBlock });
      await loadStaff();
      onShowToast(`Đã ${nextBlock ? 'khóa' : 'mở khóa'} nhân viên "${staffTarget.name}".`, nextBlock ? 'warning' : 'success');
      setStaffTarget(null);
      setShowBlockConfirm(false);
    } catch (error: any) {
      onShowToast(error?.response?.data?.message || 'Không thể cập nhật trạng thái nhân viên.', 'error');
    }
  };

  const handleResetPassword = async (target: StaffItem) => {
    try {
      const result = await adminBackofficeService.resetStaffPassword(target.id);
      setTempPassword(result.temporary_password);
      setStaffTarget(target);
      setShowResetPassModal(true);
    } catch (error: any) {
      onShowToast(error?.response?.data?.message || 'Không thể cấp lại mật khẩu.', 'error');
    }
  };
  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 border border-[#E5E0D8] rounded-[6px]">
        <div>
          <h2 className="text-sm font-semibold text-[#1C1917]">
            Danh sách nhân viên & phân quyền hệ thống ({staffList.length} người)
          </h2>
          <p className="text-xs text-[#78716C] mt-0.5">
            Quản trị viên (ADMIN) và Quản lý cơ sở (QUẢN LÝ)
          </p>
        </div>

        <Button
          variant="primary"
          size="sm"
          icon={<IconPlus className="w-4 h-4" />}
          onClick={handleOpenAdd}
        >
          Thêm nhân viên mới
        </Button>
      </div>

      {(loading || loadError) && (
        <p className={`text-xs ${loadError ? 'text-red-600' : 'text-[#78716C]'}`} role="status">
          {loadError || 'Đang tải danh sách nhân viên…'}
        </p>
      )}

      {/* Staff Table */}
      <TableContainer>
        <TableHeader>
          <tr>
            <th className="py-3 px-3.5">Họ và tên</th>
            <th className="py-3 px-3.5">Email tài khoản</th>
            <th className="py-3 px-3.5">Số điện thoại</th>
            <th className="py-3 px-3.5 text-center">Vai trò</th>
            <th className="py-3 px-3.5">Chi nhánh làm việc</th>
            <th className="py-3 px-3.5 text-center">Trạng thái</th>
            <th className="py-3 px-3.5 text-right">Thao tác</th>
          </tr>
        </TableHeader>
        <tbody>
          {staffList.map((st) => (
            <TableRow key={st.id}>
              {/* Họ tên */}
              <td className="py-2.5 px-3.5 font-semibold text-xs text-[#1C1917]">
                {st.name}
                <div className="text-[11px] text-[#78716C]">Tạo ngày: {st.createdAt}</div>
              </td>

              {/* Email */}
              <td className="py-2.5 px-3.5 font-mono text-xs text-[#44403C]">{st.email}</td>

              {/* Phone */}
              <td className="py-2.5 px-3.5 font-mono text-xs text-[#1C1917]">{st.phone}</td>

              {/* Role */}
              <td className="py-2.5 px-3.5 text-center">
                <Badge variant={st.role === 'admin' ? 'terracotta' : 'neutral'} size="sm">
                  {st.role === 'admin' ? 'ADMIN (Toàn quyền)' : 'QUẢN LÝ (Vận hành)'}
                </Badge>
              </td>

              {/* Chi nhánh */}
              <td className="py-2.5 px-3.5 text-xs text-[#44403C] font-medium">
                {st.branchName}
              </td>

              {/* Status */}
              <td className="py-2.5 px-3.5 text-center">
                <Badge variant={st.isBlocked ? 'danger' : 'success'} size="sm">
                  {st.isBlocked ? 'Đã bị khóa' : 'Đang làm việc'}
                </Badge>
              </td>

              {/* Actions */}
              <td className="py-2.5 px-3.5 text-right">
                <div className="flex items-center justify-end gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    icon={<IconEdit className="w-3.5 h-3.5" />}
                    onClick={() => handleOpenEdit(st)}
                  >
                    Sửa
                  </Button>

                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<IconRefresh className="w-3.5 h-3.5" />}
                    onClick={() => handleResetPassword(st)}
                  >
                    Cấp lại MK
                  </Button>

                  <Button
                    variant={st.isBlocked ? 'secondary' : 'outline'}
                    size="sm"
                    icon={
                      st.isBlocked ? (
                        <IconUnlock className="w-3.5 h-3.5" />
                      ) : (
                        <IconLock className="w-3.5 h-3.5" />
                      )
                    }
                    onClick={() => {
                      setStaffTarget(st);
                      setShowBlockConfirm(true);
                    }}
                  >
                    {st.isBlocked ? 'Mở khóa' : 'Khóa'}
                  </Button>
                </div>
              </td>
            </TableRow>
          ))}
        </tbody>
      </TableContainer>

      {/* Drawer: Thêm / Sửa nhân viên */}
      <Drawer
        isOpen={showDrawer}
        onClose={() => setShowDrawer(false)}
        title={selectedStaff ? 'Chỉnh sửa nhân viên & quyền hạn' : 'Thêm nhân viên quản trị mới'}
        footer={
          <div className="flex justify-end gap-2 w-full">
            <Button variant="secondary" size="md" onClick={() => setShowDrawer(false)}>
              Hủy
            </Button>
            <Button variant="primary" size="md" onClick={handleSaveStaff}>
              Lưu nhân viên
            </Button>
          </div>
        }
      >
        <div className="space-y-4 text-xs">
          <Input
            label="Họ và tên nhân viên *"
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          />

          <Input
            label="Email đăng nhập *"
            type="email"
            value={formData.email}
            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
          />

          <Input
            label="Số điện thoại"
            value={formData.phone}
            onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
          />

          <Select
            label="Vai trò tài khoản *"
            value={formData.role}
            onChange={(e) => setFormData({ ...formData, role: e.target.value as any })}
          >
            <option value="manager">QUẢN LÝ (Vận hành hàng ngày, gắn với 1 chi nhánh)</option>
            <option value="admin">ADMIN (Toàn quyền hệ thống qua mọi chi nhánh)</option>
          </Select>

          {/* If Quản lý: Required Branch Selection */}
          {formData.role === 'manager' && (
            <div className="p-3 bg-[#FAF0EB] border border-[#F0D5C7] rounded-[6px] space-y-2">
              <span className="font-semibold text-[#B4532A] block">
                Gắn chi nhánh bắt buộc cho Quản lý
              </span>
              <Select
                label="Chi nhánh quản lý trực tiếp *"
                value={formData.branchId}
                onChange={(e) =>
                  setFormData({ ...formData, branchId: Number(e.target.value) })
                }
              >
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>{branch.name}</option>
                ))}
              </Select>
              <p className="text-[11px] text-[#78716C]">
                Quản lý chỉ có quyền xem và thao tác dữ liệu thuộc chi nhánh được chỉ định này.
              </p>
            </div>
          )}
        </div>
      </Drawer>

      {/* Confirmation Dialog for Block/Unblock */}
      <ConfirmDialog
        isOpen={showBlockConfirm}
        onClose={() => setShowBlockConfirm(false)}
        onConfirm={handleToggleBlockStaff}
        title={staffTarget?.isBlocked ? 'Mở khóa nhân viên' : 'Khóa tài khoản nhân viên'}
        message={`Bạn có chắc chắn muốn ${
          staffTarget?.isBlocked ? 'mở khóa' : 'khóa truy cập'
        } của nhân viên "${staffTarget?.name}"? Khi khóa, nhân viên sẽ bị đăng xuất ngay lập tức khỏi hệ thống.`}
        confirmLabel={staffTarget?.isBlocked ? 'Mở khóa' : 'Xác nhận khóa'}
        variant={staffTarget?.isBlocked ? 'primary' : 'danger'}
      />

      {/* Modal: Hiển thị mật khẩu tạm cấp lại */}
      <Modal
        isOpen={showResetPassModal}
        onClose={() => setShowResetPassModal(false)}
        title="Cấp lại mật khẩu nhân viên"
        footer={
          <div className="flex justify-end w-full">
            <Button
              variant="primary"
              size="md"
              onClick={() => setShowResetPassModal(false)}
            >
              Đóng
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-xs">
          <p className="text-[#44403C]">
            Hệ thống đã khởi tạo lại mật khẩu tạm thời cho nhân viên{' '}
            <strong>{staffTarget?.name}</strong>:
          </p>
          <div className="p-3 bg-[#FAF9F7] border border-[#DDD7CE] rounded-[6px] flex items-center justify-between">
            <span className="font-mono text-base font-bold text-[#B4532A] tracking-wider">
              {tempPassword}
            </span>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                navigator.clipboard.writeText(tempPassword);
                onShowToast('Đã sao chép mật khẩu tạm vào bộ nhớ tạm!', 'success');
              }}
            >
              Sao chép
            </Button>
          </div>
          <p className="text-[11px] text-[#78716C]">
            * Mật khẩu tạm này chỉ hiển thị một lần. Nhân viên sẽ được yêu cầu đổi mật khẩu mới trong lần đăng nhập đầu tiên.
          </p>
        </div>
      </Modal>
    </div>
  );
};
