import React, { useEffect, useState } from 'react';
import { adminService } from '../../../services/adminService';
import {
  TableContainer,
  TableHeader,
  TableRow,
  Badge,
  Button,
  Input,
  Drawer,
  ConfirmDialog,
  Modal,
} from '../AdminUI';
import {
  IconEye,
  IconEyeOff,
  IconRefresh,
  IconLock,
  IconUnlock,
  IconWifi,
  IconWifiOff,
  IconBattery,
  IconPlus,
} from '../AdminIcons';
import { AdminUser } from '../AdminLayout';

export interface AccessCodeItem {
  id: number;
  bookingId: number;
  lockId: number;
  roomNumber: string;
  branchId: number;
  branchName: string;
  bookingCode: string;
  guestName: string;
  guestPhone: string;
  pin: string;
  validFrom: string;
  validTo: string;
  status: 'active' | 'sent' | 'expired' | 'revoked';
  lockStatus: 'online' | 'offline';
  batteryLevel: number;
  needsChangeToday?: boolean;
}

interface AccessCodesScreenProps {
  currentUser: AdminUser;
  selectedBranchId: number;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
  onLogAudit: (action: string, entity: string, oldValue: string, newValue: string) => void;
}

export const AccessCodesScreen: React.FC<AccessCodesScreenProps> = ({
  currentUser,
  selectedBranchId,
  onShowToast,
  onLogAudit,
}) => {
  const [activeTab, setActiveTab] = useState<'active' | 'change_today'>('active');

  // Track which PINs are currently unmasked: { [id]: boolean }
  const [unmaskedPins, setUnmaskedPins] = useState<Record<number, boolean>>({});

  // Confirmation state for unmasking PIN (Security & Audit requirement)
  const [showUnmaskConfirm, setShowUnmaskConfirm] = useState<boolean>(false);
  const [codeToUnmask, setCodeToUnmask] = useState<AccessCodeItem | null>(null);
  const [unmaskReason, setUnmaskReason] = useState<string>('');

  // Confirmation for Revoke
  const [showRevokeConfirm, setShowRevokeConfirm] = useState<boolean>(false);
  const [codeToRevoke, setCodeToRevoke] = useState<AccessCodeItem | null>(null);
  const [revokeReason, setRevokeReason] = useState<string>('');

  // Edit Expiry Modal
  const [showEditExpiryModal, setShowEditExpiryModal] = useState<boolean>(false);
  const [codeToEditExpiry, setCodeToEditExpiry] = useState<AccessCodeItem | null>(null);
  const [newValidTo, setNewValidTo] = useState<string>('');

  const [codesList, setCodesList] = useState<AccessCodeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const formatDateTime = (value: string | null | undefined) => {
    if (!value) return '--';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleString('vi-VN', { timeZone: 'Asia/Bangkok', dateStyle: 'short', timeStyle: 'short' });
  };

  const loadCodes = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const rows = await adminService.getLockPins('', '', currentUser.role);
      const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' });
      const mapped = (Array.isArray(rows) ? rows : []).map((row: any): AccessCodeItem => {
        const endDate = row.lock_pin_end_time ? new Date(row.lock_pin_end_time) : null;
        const endDateText = endDate && !Number.isNaN(endDate.getTime())
          ? endDate.toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' })
          : '';
        const rawStatus = String(row.pin_status || 'sent');
        const status: AccessCodeItem['status'] = ['active', 'sent', 'expired', 'revoked'].includes(rawStatus)
          ? rawStatus as AccessCodeItem['status']
          : 'sent';
        return {
          id: Number(row.id),
          bookingId: Number(row.booking_id),
          lockId: Number(row.lock_id),
          roomNumber: row.room_number || 'Chưa gán phòng',
          branchId: Number(row.apartment_id || 0),
          branchName: row.apartment_name || 'Chưa xác định chi nhánh',
          bookingCode: row.booking_code || '',
          guestName: row.customer_name || row.lock_email || 'Khách lưu trú',
          guestPhone: row.customer_phone || row.customer_email || '',
          pin: String(row.pin || ''),
          validFrom: formatDateTime(row.lock_pin_start_time),
          validTo: formatDateTime(row.lock_pin_end_time),
          status,
          lockStatus: row.lock_status === 'online' ? 'online' : 'offline',
          batteryLevel: Math.max(0, Math.min(100, Number(row.battery_level || 0))),
          needsChangeToday: endDateText === today,
        };
      });
      setCodesList(mapped);
    } catch (error: any) {
      setLoadError(error?.response?.data?.message || 'Không tải được danh sách mã khóa.');
      setCodesList([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadCodes(); }, [currentUser.id, currentUser.role, selectedBranchId]);
  // Branch filter
  const branchFilteredCodes = codesList.filter((c) => {
    if (currentUser.role === 'manager') {
      return c.branchId === (currentUser.branchId || 1);
    }
    if (selectedBranchId !== 0) {
      return c.branchId === selectedBranchId;
    }
    return true;
  });

  // Tab filter
  const displayCodes = branchFilteredCodes.filter((c) => {
    if (activeTab === 'change_today') {
      return c.needsChangeToday === true;
    }
    return c.status === 'active' || c.status === 'sent';
  });

  // Handle Unmasking with audit log
  const handleConfirmUnmask = () => {
    if (!codeToUnmask) return;

    setUnmaskedPins((prev) => ({ ...prev, [codeToUnmask.id]: true }));

    // Record Audit Log
    onLogAudit(
      'XEM_MA_PIN',
      `Phòng ${codeToUnmask.roomNumber} (${codeToUnmask.bookingCode})`,
      '••••••',
      codeToUnmask.pin
    );

    onShowToast(`Đã hiện mã PIN phòng ${codeToUnmask.roomNumber}. Thao tác đã được ghi vào Nhật ký.`);
    setCodeToUnmask(null);
    setShowUnmaskConfirm(false);
    setUnmaskReason('');
  };

  // Handle Revoke
  const handleConfirmRevoke = async () => {
    if (!codeToRevoke) return;
    try {
      const result = await adminService.revokePin(codeToRevoke.bookingId, revokeReason.trim() || 'Thu hồi thủ công', currentUser.role);
      onLogAudit('THU_HOI_MA_PIN', `Phòng ${codeToRevoke.roomNumber} (${codeToRevoke.bookingCode})`, 'active', 'revoked');
      onShowToast(result?.message || `Đã vô hiệu hóa mã PIN phòng ${codeToRevoke.roomNumber}.`, 'warning');
      setCodeToRevoke(null);
      setShowRevokeConfirm(false);
      setRevokeReason('');
      await loadCodes();
    } catch (error: any) {
      onShowToast(error?.response?.data?.message || 'Không thể thu hồi mã PIN.', 'error');
    }
  };

  const handleResendPin = async (item: AccessCodeItem) => {
    try {
      const result = await adminService.resendPinEmail(item.bookingId, currentUser.role);
      onShowToast(result?.message || `Đã gửi lại mã PIN cho ${item.guestName}.`, 'success');
    } catch (error: any) {
      onShowToast(error?.response?.data?.message || 'Không thể gửi lại mã PIN.', 'error');
    }
  };

  const handleGenerateNewPin = async (item: AccessCodeItem) => {
    if (!item.lockId) {
      onShowToast('Phòng chưa được gán khóa nên chưa thể cấp lại PIN.', 'error');
      return;
    }
    try {
      const result = await adminService.issueOrRegeneratePin(item.bookingId, item.lockId, currentUser.role);
      onShowToast(result?.message || `Đã cấp lại mã PIN cho phòng ${item.roomNumber}.`, 'success');
      await loadCodes();
    } catch (error: any) {
      onShowToast(error?.response?.data?.message || 'Không thể cấp lại mã PIN.', 'error');
    }
  };

  // Handle Save New Expiry
  const handleSaveExpiry = () => {
    if (!codeToEditExpiry || !newValidTo) return;
    setCodesList((prev) =>
      prev.map((c) => (c.id === codeToEditExpiry.id ? { ...c, validTo: newValidTo } : c))
    );

    onLogAudit(
      'GIA_HAN_MA_PIN',
      `Phòng ${codeToEditExpiry.roomNumber}`,
      codeToEditExpiry.validTo,
      newValidTo
    );

    onShowToast(`Đã cập nhật thời hạn mã PIN phòng ${codeToEditExpiry.roomNumber} đến ${newValidTo}.`, 'success');
    setShowEditExpiryModal(false);
    setCodeToEditExpiry(null);
  };

  return (
    <div className="space-y-6">
      {/* Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 border border-[#E5E0D8] rounded-[6px]">
        <div className="flex items-center gap-1.5 text-xs">
          <button
            onClick={() => setActiveTab('active')}
            className={`px-4 py-2 rounded-[4px] font-semibold transition-colors cursor-pointer ${
              activeTab === 'active'
                ? 'bg-[#B4532A] text-white'
                : 'bg-[#F4F2EE] text-[#44403C] hover:bg-[#EBE7E0]'
            }`}
          >
            Mã đang hiệu lực ({branchFilteredCodes.filter((c) => c.status === 'active' || c.status === 'sent').length})
          </button>

          <button
            onClick={() => setActiveTab('change_today')}
            className={`px-4 py-2 rounded-[4px] font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'change_today'
                ? 'bg-[#B4532A] text-white'
                : 'bg-[#F4F2EE] text-[#44403C] hover:bg-[#EBE7E0]'
            }`}
          >
            <span>Cần đổi mã hôm nay</span>
            <span className="w-2 h-2 rounded-full bg-[#DC2626] animate-ping" />
          </button>
        </div>

        <div className="text-xs text-[#78716C]">
          Khóa kết nối qua TTLock Cloud Gateway • Tự động mã hóa
        </div>
      </div>

      {(loading || loadError) && (
        <p className={`text-xs ${loadError ? 'text-red-600' : 'text-[#78716C]'}`} role="status">
          {loadError || 'Đang tải mã khóa từ hệ thống…'}
        </p>
      )}

      {/* Table */}
      <TableContainer>
        <TableHeader>
          <tr>
            <th className="py-3 px-3.5">Phòng / Cơ sở</th>
            <th className="py-3 px-3.5">Mã booking</th>
            <th className="py-3 px-3.5">Người nhận mã</th>
            <th className="py-3 px-3.5">Mã PIN cửa</th>
            <th className="py-3 px-3.5">Hiệu lực từ &rarr; đến</th>
            <th className="py-3 px-3.5 text-center">Trạng thái mã</th>
            <th className="py-3 px-3.5">Tình trạng khóa</th>
            <th className="py-3 px-3.5 text-right">Thao tác</th>
          </tr>
        </TableHeader>
        <tbody>
          {displayCodes.length === 0 ? (
            <tr>
              <td colSpan={8} className="py-12 text-center text-xs text-[#78716C]">
                Không có mã khóa nào trong danh sách này.
              </td>
            </tr>
          ) : (
            displayCodes.map((c) => {
              const isUnmasked = unmaskedPins[c.id] === true;

              return (
                <TableRow key={c.id}>
                  {/* Phòng */}
                  <td className="py-2.5 px-3.5 font-mono text-sm font-bold text-[#1C1917]">
                    {c.roomNumber}
                    <div className="text-[11px] font-normal text-[#78716C]">{c.branchName}</div>
                  </td>

                  {/* Mã booking */}
                  <td className="py-2.5 px-3.5 font-mono text-xs font-semibold text-[#B4532A]">
                    {c.bookingCode}
                  </td>

                  {/* Người nhận */}
                  <td className="py-2.5 px-3.5 text-xs text-[#1C1917]">
                    <div className="font-medium">{c.guestName}</div>
                    <div className="font-mono text-[11px] text-[#78716C]">{c.guestPhone}</div>
                  </td>

                  {/* Mã PIN (Masked with Audit unmask) */}
                  <td className="py-2.5 px-3.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-sm tracking-widest text-[#1C1917]">
                        {isUnmasked ? c.pin : '••••••'}
                      </span>
                      <button
                        onClick={() => {
                          if (isUnmasked) {
                            setUnmaskedPins((prev) => ({ ...prev, [c.id]: false }));
                          } else {
                            setCodeToUnmask(c);
                            setShowUnmaskConfirm(true);
                          }
                        }}
                        className="p-1 hover:bg-[#F2EFE9] rounded text-[#78716C] hover:text-[#1C1917] transition-colors cursor-pointer"
                        title={isUnmasked ? 'Ẩn mã' : 'Hiện mã (yêu cầu xác nhận & ghi log)'}
                      >
                        {isUnmasked ? (
                          <IconEyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <IconEye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </td>

                  {/* Thời gian */}
                  <td className="py-2.5 px-3.5 text-xs text-[#44403C]">
                    <div>{c.validFrom}</div>
                    <div className="text-[#78716C]">&rarr; {c.validTo}</div>
                  </td>

                  {/* Trạng thái mã */}
                  <td className="py-2.5 px-3.5 text-center">
                    {c.status === 'active' && (
                      <Badge variant="success" size="sm">
                        Đang hiệu lực
                      </Badge>
                    )}
                    {c.status === 'sent' && (
                      <Badge variant="info" size="sm">
                        Đã gửi khách
                      </Badge>
                    )}
                    {c.status === 'revoked' && (
                      <Badge variant="danger" size="sm">
                        Đã vô hiệu
                      </Badge>
                    )}
                    {c.status === 'expired' && (
                      <Badge variant="neutral" size="sm">
                        Hết hạn
                      </Badge>
                    )}
                  </td>

                  {/* Tình trạng khóa (Wifi / Pin) */}
                  <td className="py-2.5 px-3.5 text-xs">
                    <div className="flex items-center gap-2">
                      {c.lockStatus === 'online' ? (
                        <span className="flex items-center gap-1 text-[#2A694E] font-medium">
                          <IconWifi className="w-3.5 h-3.5" /> Online
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 text-[#DC2626] font-medium">
                          <IconWifiOff className="w-3.5 h-3.5" /> Offline
                        </span>
                      )}

                      <span
                        className={`font-mono flex items-center gap-0.5 ${
                          c.batteryLevel < 20 ? 'text-[#DC2626] font-bold' : 'text-[#78716C]'
                        }`}
                      >
                        <IconBattery className="w-3.5 h-3.5" level={c.batteryLevel} />
                        {c.batteryLevel}%
                      </span>
                    </div>
                  </td>

                  {/* Actions */}
                  <td className="py-2.5 px-3.5 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleResendPin(c)}
                        title="Gửi lại mã qua SMS/Email"
                      >
                        Gửi lại
                      </Button>


                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleGenerateNewPin(c)}
                        title="Cấp mã PIN ngẫu nhiên mới"
                      >
                        Cấp mới
                      </Button>

                      {c.status !== 'revoked' && (
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => {
                            setCodeToRevoke(c);
                            setShowRevokeConfirm(true);
                          }}
                          title="Vô hiệu hóa mã PIN ngay lập tức"
                        >
                          Vô hiệu
                        </Button>
                      )}
                    </div>
                  </td>
                </TableRow>
              );
            })
          )}
        </tbody>
      </TableContainer>

      {/* Confirmation Dialog for Unmasking PIN (Security & Audit requirement) */}
      <ConfirmDialog
        isOpen={showUnmaskConfirm}
        onClose={() => setShowUnmaskConfirm(false)}
        onConfirm={handleConfirmUnmask}
        title="Xác nhận hiển thị mã PIN khóa"
        message={`Hiển thị mã PIN của phòng ${codeToUnmask?.roomNumber} (Khách: ${codeToUnmask?.guestName}). Để bảo đảm an ninh, thao tác này sẽ ghi nhận trực tiếp vào Nhật ký thao tác (Audit Logs).`}
        confirmLabel="Hiện mã PIN"
        variant="primary"
        reasonRequired={true}
        reasonValue={unmaskReason}
        onReasonChange={setUnmaskReason}
      />

      {/* Confirmation Dialog for Revoke */}
      <ConfirmDialog
        isOpen={showRevokeConfirm}
        onClose={() => setShowRevokeConfirm(false)}
        onConfirm={handleConfirmRevoke}
        title="Vô hiệu hóa mã PIN khóa"
        message={`Bạn có chắc chắn muốn vô hiệu hóa mã PIN của phòng ${codeToRevoke?.roomNumber}? Khách sẽ không thể sử dụng mã này để mở cửa nữa.`}
        confirmLabel="Vô hiệu hóa ngay"
        variant="danger"
        reasonRequired={true}
        reasonValue={revokeReason}
        onReasonChange={setRevokeReason}
      />

      {/* Modal Edit Expiry */}
      <Modal
        isOpen={showEditExpiryModal}
        onClose={() => setShowEditExpiryModal(false)}
        title={`Chỉnh sửa thời hạn mã PIN - ${codeToEditExpiry?.roomNumber}`}
        footer={
          <div className="flex justify-end gap-2 w-full">
            <Button variant="secondary" size="md" onClick={() => setShowEditExpiryModal(false)}>
              Hủy
            </Button>
            <Button variant="primary" size="md" onClick={handleSaveExpiry}>
              Cập nhật hạn dùng
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <span className="text-[#78716C] block">Mã booking liên kết:</span>
            <span className="font-mono font-bold text-[#1C1917]">
              {codeToEditExpiry?.bookingCode}
            </span>
          </div>
          <div>
            <span className="text-[#78716C] block">Khách nhận mã:</span>
            <span className="font-semibold text-[#1C1917]">{codeToEditExpiry?.guestName}</span>
          </div>
          <Input
            label="Thời gian hết hạn mới (dd/mm/yyyy hh:mm)"
            value={newValidTo}
            onChange={(e) => setNewValidTo(e.target.value)}
          />
        </div>
      </Modal>
    </div>
  );
};
