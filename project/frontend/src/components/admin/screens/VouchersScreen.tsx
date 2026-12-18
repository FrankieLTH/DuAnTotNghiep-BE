import { DateInput } from '../../ui/DateInput';
import React, { useEffect, useState } from 'react';
import { parseVoucherNumber } from './voucher-number';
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
  formatMoney,
  formatDate,
} from '../AdminUI';
import { IconPlus, IconEdit, IconX, IconCheck } from '../AdminIcons';
import { AdminUser } from '../AdminLayout';
import { adminBackofficeService, VoucherApiItem } from '../../../services/adminBackofficeService';

export interface VoucherItem {
  id: number;
  code: string;
  title: string;
  discountType: 'percent' | 'fixed_amount';
  discountValue: number;
  maxDiscountAmount: number;
  minOrderValue: number;
  usedCount: number;
  usageLimit: number;
  validFrom: string;
  validTo: string;
  isActive: boolean;
}

interface VouchersScreenProps {
  currentUser: AdminUser;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

type VoucherNumericField = 'discountValue' | 'maxDiscountAmount' | 'minOrderValue' | 'usageLimit';
type VoucherDraft = Omit<VoucherItem, VoucherNumericField> & Record<VoucherNumericField, string>;
const numericFields = ['discountValue', 'maxDiscountAmount', 'minOrderValue', 'usageLimit'] as const;
const voucherDraft = (voucher: VoucherItem): VoucherDraft => ({ ...voucher,
  discountValue: voucher.discountValue ? voucher.discountValue.toLocaleString('vi-VN') : '',
  maxDiscountAmount: voucher.maxDiscountAmount ? voucher.maxDiscountAmount.toLocaleString('vi-VN') : '',
  minOrderValue: voucher.minOrderValue ? voucher.minOrderValue.toLocaleString('vi-VN') : '',
  usageLimit: voucher.usageLimit ? voucher.usageLimit.toLocaleString('vi-VN') : '',
});

export const VouchersScreen: React.FC<VouchersScreenProps> = ({
  currentUser,
  onShowToast,
}) => {
  const [vouchersList, setVouchersList] = useState<VoucherItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const loadVouchers = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setVouchersList(await adminBackofficeService.listVouchers());
    } catch (error: any) {
      setLoadError(error?.response?.data?.message || 'Không tải được danh sách voucher.');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { void loadVouchers(); }, []);
  const [selectedVoucher, setSelectedVoucher] = useState<VoucherDraft | null>(null);
  const [showDrawer, setShowDrawer] = useState<boolean>(false);
  const [showDeactivateConfirm, setShowDeactivateConfirm] = useState<boolean>(false);
  const [voucherToDeactivate, setVoucherToDeactivate] = useState<VoucherItem | null>(null);

  const handleSaveVoucher = async () => {
    if (!selectedVoucher) return;
    if (!selectedVoucher.code.trim() || !selectedVoucher.title.trim()) {
      onShowToast('Vui lòng nhập đầy đủ mã voucher và tiêu đề.', 'error');
      return;
    }
    const [discountValue, maxDiscountAmount, minOrderValue, usageLimit] = numericFields.map(field =>
      parseVoucherNumber(selectedVoucher[field], field === 'discountValue' && selectedVoucher.discountType === 'percent'));
    if (!discountValue || maxDiscountAmount === undefined || minOrderValue === undefined || usageLimit === undefined
      || Math.max(discountValue, maxDiscountAmount, minOrderValue) >= 1e10 || usageLimit > 2147483647) {
      onShowToast('Kiểm tra giá trị giảm và các giới hạn. Nhập tiền như 100.000 hoặc phần trăm như 12,5.', 'error');
      return;
    }
    try {
      await adminBackofficeService.saveVoucher({ ...selectedVoucher, discountValue, maxDiscountAmount, minOrderValue, usageLimit });
      await loadVouchers();
      onShowToast(`Đã lưu mã giảm giá "${selectedVoucher.code}" thành công.`, 'success');
      setShowDrawer(false);
    } catch (error: any) {
      onShowToast(error?.response?.data?.message || 'Không thể lưu voucher.', 'error');
    }
  };

  const handleToggleActiveVoucher = async () => {
    if (!voucherToDeactivate) return;
    const next = { ...voucherToDeactivate, isActive: !voucherToDeactivate.isActive };
    try {
      await adminBackofficeService.saveVoucher(next as VoucherApiItem);
      await loadVouchers();
      onShowToast(`Đã ${next.isActive ? 'kích hoạt' : 'vô hiệu hóa'} mã "${next.code}".`, next.isActive ? 'success' : 'warning');
      setVoucherToDeactivate(null);
      setShowDeactivateConfirm(false);
    } catch (error: any) {
      onShowToast(error?.response?.data?.message || 'Không thể cập nhật trạng thái voucher.', 'error');
    }
  };
  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 border border-[#E5E0D8] rounded-[6px]">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-[#1C1917]">
            Danh sách mã ưu đãi & Voucher ({vouchersList.length} mã)
          </h2>
          {currentUser.role === 'manager' && (
            <Badge variant="warning" size="sm">
              Chế độ chỉ xem
            </Badge>
          )}
        </div>

        {currentUser.role === 'admin' && (
          <Button
            variant="primary"
            size="sm"
            icon={<IconPlus className="w-4 h-4" />}
            onClick={() => {
              setSelectedVoucher(voucherDraft({
                id: 0,
                code: '',
                title: '',
                discountType: 'percent',
                discountValue: 10,
                maxDiscountAmount: 200000,
                minOrderValue: 500000,
                usedCount: 0,
                usageLimit: 100,
                validFrom: '2026-11-04',
                validTo: '2026-12-31',
                isActive: true,
              }));
              setShowDrawer(true);
            }}
          >
            Tạo mã giảm giá mới
          </Button>
        )}
      </div>

      {(loading || loadError) && (
        <p className={`text-xs ${loadError ? 'text-red-600' : 'text-[#78716C]'}`} role="status">
          {loadError || 'Đang tải danh sách voucher…'}
        </p>
      )}

      {/* Vouchers Table */}
      <TableContainer>
        <TableHeader>
          <tr>
            <th className="py-3 px-3.5">Mã voucher</th>
            <th className="py-3 px-3.5">Tên chương trình</th>
            <th className="py-3 px-3.5">Loại giảm</th>
            <th className="py-3 px-3.5 text-right">Giá trị giảm</th>
            <th className="py-3 px-3.5 text-right">Đơn tối thiểu</th>
            <th className="py-3 px-3.5 text-center">Đã dùng / Giới hạn</th>
            <th className="py-3 px-3.5">Thời gian hiệu lực</th>
            <th className="py-3 px-3.5 text-center">Trạng thái</th>
            <th className="py-3 px-3.5 text-right">Thao tác</th>
          </tr>
        </TableHeader>
        <tbody>
          {vouchersList.map((v) => (
            <TableRow key={v.id}>
              {/* Code */}
              <td className="py-2.5 px-3.5 font-mono font-bold text-xs text-[#B4532A]">
                {v.code}
              </td>

              {/* Title */}
              <td className="py-2.5 px-3.5 text-xs text-[#1C1917] font-medium">{v.title}</td>

              {/* Discount type */}
              <td className="py-2.5 px-3.5 text-xs text-[#78716C]">
                {v.discountType === 'percent' ? 'Theo tỷ lệ %' : 'Số tiền cố định'}
              </td>

              {/* Value */}
              <td className="py-2.5 px-3.5 text-right font-mono text-xs font-bold text-[#1C1917] tabular-nums">
                {v.discountType === 'percent'
                  ? `${v.discountValue}% (tối đa ${formatMoney(v.maxDiscountAmount)})`
                  : formatMoney(v.discountValue)}
              </td>

              {/* Min order */}
              <td className="py-2.5 px-3.5 text-right font-mono text-xs text-[#78716C] tabular-nums">
                {formatMoney(v.minOrderValue)}
              </td>

              {/* Used count */}
              <td className="py-2.5 px-3.5 text-center font-mono text-xs text-[#44403C]">
                <span className="font-bold text-[#1C1917]">{v.usedCount}</span> / {v.usageLimit}
              </td>

              {/* Validity */}
              <td className="py-2.5 px-3.5 text-xs text-[#78716C]">
                {formatDate(v.validFrom)} &rarr; {formatDate(v.validTo)}
              </td>

              {/* Status */}
              <td className="py-2.5 px-3.5 text-center">
                <Badge variant={v.isActive ? 'success' : 'neutral'} size="sm">
                  {v.isActive ? 'Đang áp dụng' : 'Vô hiệu hóa'}
                </Badge>
              </td>

              {/* Actions */}
              <td className="py-2.5 px-3.5 text-right">
                <div className="flex items-center justify-end gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    icon={<IconEdit className="w-3.5 h-3.5" />}
                    onClick={() => {
                      setSelectedVoucher(voucherDraft(v));
                      setShowDrawer(true);
                    }}
                  >
                    {currentUser.role === 'admin' ? 'Sửa' : 'Xem'}
                  </Button>

                  {currentUser.role === 'admin' && (
                    <Button
                      variant={v.isActive ? 'secondary' : 'outline'}
                      size="sm"
                      onClick={() => {
                        setVoucherToDeactivate(v);
                        setShowDeactivateConfirm(true);
                      }}
                    >
                      {v.isActive ? 'Vô hiệu hóa' : 'Kích hoạt'}
                    </Button>
                  )}
                </div>
              </td>
            </TableRow>
          ))}
        </tbody>
      </TableContainer>

      {/* Drawer: Thêm / Sửa Voucher */}
      <Drawer
        isOpen={showDrawer && selectedVoucher !== null}
        onClose={() => setShowDrawer(false)}
        title={currentUser.role === 'admin' ? 'Cấu hình mã giảm giá' : 'Chi tiết mã giảm giá'}
        badge={
          currentUser.role === 'manager' && (
            <Badge variant="warning" size="sm">
              Chỉ xem
            </Badge>
          )
        }
        footer={
          currentUser.role === 'admin' ? (
            <div className="flex justify-end gap-2 w-full">
              <Button variant="secondary" size="md" onClick={() => setShowDrawer(false)}>
                Hủy
              </Button>
              <Button variant="primary" size="md" onClick={handleSaveVoucher}>
                Lưu mã ưu đãi
              </Button>
            </div>
          ) : (
            <Button variant="outline" size="md" onClick={() => setShowDrawer(false)}>
              Đóng
            </Button>
          )
        }
      >
        {selectedVoucher && (
          <div className="space-y-4 text-xs">
            <Input
              label="Mã Code (viết hoa, không dấu)"
              disabled={currentUser.role === 'manager'}
              value={selectedVoucher.code}
              onChange={(e) =>
                setSelectedVoucher({ ...selectedVoucher, code: e.target.value.toUpperCase() })
              }
            />

            <Input
              label="Tên chương trình khuyến mãi"
              disabled={currentUser.role === 'manager'}
              value={selectedVoucher.title}
              onChange={(e) =>
                setSelectedVoucher({ ...selectedVoucher, title: e.target.value })
              }
            />

            <div className="grid grid-cols-2 gap-3">
              <Select
                label="Loại giảm giá"
                disabled={currentUser.role === 'manager'}
                value={selectedVoucher.discountType}
                onChange={(e) =>
                  setSelectedVoucher({
                    ...selectedVoucher,
                    discountType: e.target.value as VoucherItem['discountType'], discountValue: '',
                  })
                }
              >
                <option value="percent">Giảm theo tỷ lệ %</option>
                <option value="fixed_amount">Giảm số tiền cố định (VNĐ)</option>
              </Select>

              <Input
                label="Giá trị giảm"
                inputMode={selectedVoucher.discountType === 'percent' ? 'decimal' : 'numeric'}
                placeholder={selectedVoucher.discountType === 'percent' ? 'Ví dụ 12,5' : 'Ví dụ 100.000'}
                disabled={currentUser.role === 'manager'}
                value={selectedVoucher.discountValue}
                onChange={(e) =>
                  setSelectedVoucher({
                    ...selectedVoucher,
                    discountValue: e.target.value,
                  })
                }
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Giảm tối đa (VNĐ)"
                inputMode="numeric"
                placeholder="Không giới hạn"
                disabled={currentUser.role === 'manager'}
                value={selectedVoucher.maxDiscountAmount}
                onChange={(e) =>
                  setSelectedVoucher({
                    ...selectedVoucher,
                    maxDiscountAmount: e.target.value,
                  })
                }
              />
              <Input
                label="Giá trị đơn hàng tối thiểu"
                inputMode="numeric"
                placeholder="Ví dụ 500.000"
                disabled={currentUser.role === 'manager'}
                value={selectedVoucher.minOrderValue}
                onChange={(e) =>
                  setSelectedVoucher({
                    ...selectedVoucher,
                    minOrderValue: e.target.value,
                  })
                }
              />
            </div>

            <Input label="Giới hạn lượt dùng" inputMode="numeric" placeholder="Không giới hạn" value={selectedVoucher.usageLimit}
              disabled={currentUser.role === 'manager'} onChange={event => setSelectedVoucher({ ...selectedVoucher, usageLimit: event.target.value })} />

            <div className="grid grid-cols-2 gap-3">
              <div><label htmlFor="voucher-start" className="block text-xs font-medium text-[#44403C] mb-1.5">Ngày bắt đầu</label><DateInput
                id="voucher-start" className="w-full h-9 px-3 text-sm bg-white text-[#1C1917] border border-[#DDD7CE] rounded-[6px]"
                disabled={currentUser.role === 'manager'}
                value={selectedVoucher.validFrom}
                onValueChange={dateValue => setSelectedVoucher({ ...selectedVoucher, validFrom: dateValue })}
              /></div>
              <div><label htmlFor="voucher-end" className="block text-xs font-medium text-[#44403C] mb-1.5">Ngày kết thúc</label><DateInput
                id="voucher-end" className="w-full h-9 px-3 text-sm bg-white text-[#1C1917] border border-[#DDD7CE] rounded-[6px]"
                disabled={currentUser.role === 'manager'}
                value={selectedVoucher.validTo}
                onValueChange={dateValue => setSelectedVoucher({ ...selectedVoucher, validTo: dateValue })}
              /></div>
            </div>
          </div>
        )}
      </Drawer>

      {/* Confirmation Dialog for Deactivating Voucher */}
      <ConfirmDialog
        isOpen={showDeactivateConfirm}
        onClose={() => setShowDeactivateConfirm(false)}
        onConfirm={handleToggleActiveVoucher}
        title={voucherToDeactivate?.isActive ? 'Vô hiệu hóa mã giảm giá' : 'Kích hoạt lại mã'}
        message={`Bạn có chắc chắn muốn ${
          voucherToDeactivate?.isActive ? 'vô hiệu hóa' : 'kích hoạt lại'
        } mã giảm giá "${voucherToDeactivate?.code}"? Khi vô hiệu hóa, khách hàng sẽ không thể áp dụng mã này khi đặt phòng.`}
        confirmLabel={voucherToDeactivate?.isActive ? 'Vô hiệu hóa' : 'Kích hoạt'}
        variant={voucherToDeactivate?.isActive ? 'danger' : 'primary'}
      />
    </div>
  );
};
