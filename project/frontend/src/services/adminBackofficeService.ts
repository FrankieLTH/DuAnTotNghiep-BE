import api, { adminAuthHeaders } from './api';

export type VoucherApiItem = {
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
};

export type RoomCandidateApiItem = {
  room_id: number;
  room_number: string;
  status: string;
  housekeeping: string;
  is_available: boolean;
  reason_code: string;
  reason: string;
};
export type StaffApiItem = {
  id: number;
  name: string;
  email: string;
  phone: string;
  role: 'admin' | 'manager';
  branchId?: number;
  branchName?: string;
  isBlocked: boolean;
  createdAt: string;
};

export type AuditLogApiItem = {
  id: number;
  createdAt: string;
  actorName: string;
  actorRole: string;
  action: string;
  actionCode: string;
  entityType: string;
  entityId: string;
  oldValue: string;
  newValue: string;
};

const headers = () => adminAuthHeaders();
const dateOnly = (value?: string | null) => value ? String(value).slice(0, 10) : '';
const formatDateTime = (value?: string | null) => value
  ? new Date(value).toLocaleString('vi-VN', { hour12: false })
  : '';

export const adminBackofficeService = {
  listBranches: async (): Promise<Array<{ id: number; name: string }>> => {
    const { data } = await api.get('/admin/branches', { headers: headers() });
    return (Array.isArray(data) ? data : []).map((item: any) => ({ id: Number(item.id), name: String(item.name || `Chi nhánh #${item.id}`) }));
  },

  listBookingRoomCandidates: async (bookingId: number, roomTypeId?: number): Promise<RoomCandidateApiItem[]> => {
    const { data } = await api.get(`/admin/bookings/${bookingId}/room-candidates`, {
      headers: headers(),
      params: roomTypeId ? { room_type_id: roomTypeId } : undefined,
    });
    return Array.isArray(data?.rooms) ? data.rooms : [];
  },
  listVouchers: async (): Promise<VoucherApiItem[]> => {
    const { data } = await api.get('/admin/catalog/vouchers', { headers: headers() });
    return (Array.isArray(data) ? data : []).map((item: any) => ({
      id: Number(item.id),
      code: String(item.code || ''),
      title: String(item.title || ''),
      discountType: item.discount_type === 'percentage' ? 'percent' : 'fixed_amount',
      discountValue: Number(item.discount_value || 0),
      maxDiscountAmount: Number(item.max_discount_amount || 0),
      minOrderValue: Number(item.min_order_value || 0),
      usedCount: Number(item.used_count || 0),
      usageLimit: Number(item.usage_limit || 0),
      validFrom: dateOnly(item.start_date),
      validTo: dateOnly(item.end_date),
      isActive: Boolean(Number(item.is_active)),
    }));
  },

  saveVoucher: async (voucher: VoucherApiItem): Promise<{ id: number }> => {
    const payload = {
      id: voucher.id > 0 ? voucher.id : undefined,
      code: voucher.code.trim().toUpperCase(),
      title: voucher.title.trim(),
      discount_type: voucher.discountType === 'percent' ? 'percentage' : 'fixed_amount',
      discount_value: Number(voucher.discountValue || 0),
      max_discount_amount: Number(voucher.maxDiscountAmount || 0),
      min_order_value: Number(voucher.minOrderValue || 0),
      usage_limit: Number(voucher.usageLimit || 0),
      start_date: voucher.validFrom || null,
      end_date: voucher.validTo || null,
      is_active: voucher.isActive,
    };
    const { data } = await api.post('/admin/catalog/vouchers', payload, { headers: headers() });
    return data;
  },

  listStaff: async (): Promise<StaffApiItem[]> => {
    const { data } = await api.get('/admin/staff', { headers: headers() });
    return (Array.isArray(data) ? data : []).map((item: any) => ({
      id: Number(item.staff_id),
      name: String(item.full_name || ''),
      email: String(item.email || ''),
      phone: String(item.phone || ''),
      role: Number(item.role_id) === 1 ? 'admin' : 'manager',
      branchId: item.apartment_id ? Number(item.apartment_id) : undefined,
      branchName: item.apartment_name || (item.apartment_id ? `Chi nhánh #${item.apartment_id}` : 'Tất cả chi nhánh'),
      isBlocked: Boolean(Number(item.is_blocked)),
      createdAt: formatDateTime(item.created_at),
    }));
  },

  createStaff: async (payload: {
    full_name: string;
    email: string;
    phone?: string;
    role: 'admin' | 'manager';
    apartment_id?: number;
  }): Promise<{ staff_id: number; temporary_password: string }> => {
    const { data } = await api.post('/admin/staff', payload, { headers: headers() });
    return data;
  },

  updateStaffProfile: async (staffId: number, payload: {
    full_name: string;
    email: string;
    phone?: string;
    role: 'admin' | 'manager';
    apartment_id?: number;
  }): Promise<void> => {
    await api.put(`/admin/staff/${staffId}/profile`, payload, { headers: headers() });
  },

  updateStaffRoleBlock: async (staffId: number, payload: { role_id?: number; is_blocked?: boolean }): Promise<void> => {
    await api.put(`/admin/staff/${staffId}`, payload, { headers: headers() });
  },

  resetStaffPassword: async (staffId: number): Promise<{ temporary_password: string }> => {
    const { data } = await api.post(`/admin/staff/${staffId}/reset-password`, {}, { headers: headers() });
    return data;
  },

  listAuditLogs: async (): Promise<AuditLogApiItem[]> => {
    const { data } = await api.get('/admin/audit-logs', {
      headers: headers(),
      params: { limit: 500, offset: 0 },
    });
    return (Array.isArray(data) ? data : []).map((item: any) => ({
      id: Number(item.id),
      createdAt: formatDateTime(item.created_at),
      actorName: String(item.actor || 'Hệ thống'),
      actorRole: String(item.actor || '').includes('@') ? 'Nhân viên' : 'Hệ thống',
      action: String(item.action || '').replace(/_/g, ' '),
      actionCode: String(item.action || ''),
      entityType: String(item.entity_type || ''),
      entityId: `${item.entity_type || 'entity'} #${item.entity_id ?? ''}`,
      oldValue: String(item.old_value || ''),
      newValue: String(item.new_value || ''),
    }));
  },
};