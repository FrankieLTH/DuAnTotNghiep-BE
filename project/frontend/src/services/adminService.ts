import api from './api';
import {
  matchesDateFilter,
  computeDateCounts,
  DateView,
  DateSub,
  getVietnamDateString,
  computeRoomDisplayStatus,
  buildBatchPlan,
  suggestFloor,
  normalizeRoomNumber,
  calculateAgeAtCheckIn,
  validateGuestDocumentsUnique,
} from '@shared/index';

export type { DateView, DateSub };

export type StaffRole = 'admin' | 'manager';

export interface AdminBookingItem {
  id: number;
  booking_code: string;
  booking_type: 'overnight' | 'daily';
  booking_status: 'draft' | 'pending_payment' | 'confirmed' | 'checked_in' | 'completed' | 'expired' | 'cancelled';
  booked_start_time: string;
  booked_end_time: string;
  check_in_actual?: string;
  check_out_actual?: string;
  hold_expires_at?: string;
  hold_remaining_seconds?: number;
  is_hold_expired?: boolean;
  adults: number;
  children: number;
  is_booked_for_other?: boolean | number;
  customer_name?: string;
  customer_email?: string;
  customer_phone?: string;
  verification_status: 'pending' | 'passed' | 'manual_review' | 'rejected';
  reviewed_by?: string;
  reviewed_at?: string;
  stay_reason?: string;
  created_at: string;
  rooms?: Array<{
    booking_room_id: number;
    room_types_id: number;
    room_id?: number | null;
    room_type_name: string;
    room_number?: string | null;
    base_price: number;
    concrete_room_status?: string;
  }>;
  guests?: Array<{
    id: number;
    name: string;
    date_of_birth?: string;
    guest_type: string;
    is_booker: boolean;
    is_staying: boolean;
    doc_type: string;
    doc_number: string;
    doc_number_masked?: string;
    doc_image_front?: string;
    doc_deleted_at?: string;
    status: string;
    ocr_confidence?: number;
  }>;
  lock_pins?: any[];
  transactions?: any[];
}

export interface VerificationQueueItem {
  guest_id: number;
  name: string;
  date_of_birth: string;
  doc_type: string;
  doc_number: string;
  doc_image_front?: string;
  ocr_confidence?: number;
  guest_doc_status: string;
  booking_id: number;
  booking_code: string;
  verification_status: string;
  booked_start_time: string;
  booked_end_time: string;
  created_at: string;
}

export interface AdminCustomerItem {
  id: number;
  full_name: string;
  email: string;
  phone?: string;
  date_of_birth?: string | null;
  id_type?: 'cccd' | 'passport' | null;
  id_number?: string | null;
  is_blocked: boolean | number;
  is_hidden?: boolean | number;
  created_at: string;
  account_type: 'REGISTERED' | 'GUEST_UNACTIVATED';
  total_bookings_count: number;
  bookings?: any[];
}

export interface AdminLockPinItem {
  id: number;
  booking_id: number;
  lock_id: number;
  pin: string;
  lock_pin_start_time: string;
  lock_pin_end_time: string;
  pin_status: string;
  booking_code: string;
  booking_status: string;
  verification_status: string;
  customer_name?: string;
  customer_email?: string;
  room_number?: string;
  lock_name?: string;
}

export interface EmergencyAlertItem {
  id: string;
  booking_id: number;
  booking_code: string;
  room_types_id: number;
  previous_room_id: number;
  reason: string;
  created_at: string;
  severity: 'URGENT' | 'HIGH';
}

export interface RetentionStatsResponse {
  stats: {
    deleted_photos_count: number;
    pending_photo_deletions_count: number;
    anonymized_guests_count: number;
    upcoming_anonymization_count: number;
    retention_config: {
      photoDeleteGraceDaysAfterCheckout: number;
      dataAnonymizeMonthsAfterCheckout: number;
    };
  };
  execution_logs: Array<{
    id: string;
    job_type: string;
    executed_at: string;
    records_processed: number;
    status: string;
    details: string;
  }>;
}

export interface AuditLogItem {
  id: number;
  actor: string;
  action: string;
  entity_type: string;
  entity_id: string;
  old_value?: string;
  new_value?: string;
  created_at: string;
}

// ============================================================
// API CLIENT CALLS
// ============================================================
const getHeaders = (role: StaffRole, actor?: string) => {
  const token =
    typeof window !== 'undefined'
      ? sessionStorage.getItem('homestay_admin_token') || localStorage.getItem('token')
      : null;
  return {
    headers: {
      'x-staff-role': role,
      'x-staff-actor': actor || `${role}_user@homestay.com`,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  };
};

// ============================================================
// VALIDATION HELPERS (SĐT & EMAIL / GMAIL)
// ============================================================
export const isValidPhoneNumber = (phone: string): boolean => {
  if (!phone) return false;
  const cleaned = phone.replace(/[\s.-]/g, '');
  return /^(0|\+84)(3|5|7|8|9)[0-9]{8}$/.test(cleaned);
};

export const isValidEmail = (email: string): boolean => {
  if (!email) return false;
  return /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email.trim());
};

// ============================================================
// TYPES FOR NEW ENDPOINTS
// ============================================================
export interface BranchItem {
  id: number;
  name: string;
  address: string;
  hotline: string;
  status: 'active' | 'hidden';
  created_at: string;
  updated_at: string;
  total_rooms: number;
  available_rooms: number;
  maintenance_rooms: number;
  hidden_rooms: number;
  active_future_bookings?: number;
}

export interface RoomTypeItem {
  id: number;
  name: string;
  apartment_id: number;
  apartment_name: string;
  base_price: number;
  max_occupancy: number;
  child_capacity?: number;
  max_extra_beds?: number;
  extra_bed_price?: number;
  child_surcharge?: number;
  description?: string;
  bed_config?: string;
  area?: number;
  is_active: boolean;
  created_at: string;
  total_rooms: number;
  active_rooms: number;
  images?: Array<{ id: number; image_url: string; sort_order: number }>;
  amenities?: Array<{ id: number; name: string }>;
}

export interface RoomGroupItem {
  id: number;
  name: string;
  is_active: boolean;
  created_at?: string;
}

export interface RoomFeatureItem {
  id: number;
  name: string;
  category: 'view' | 'sunlight' | 'comfort' | 'amenity';
  is_active: boolean;
  created_at?: string;
}

export interface RoomBlockItem {
  id: number;
  room_id: number;
  from_at: string;
  to_at: string | null;
  reason: string;
  created_by?: string;
  created_at?: string;
}

export interface RoomItem {
  room_id: number;
  room_number: string;
  floor: number;
  room_group_id?: number | null;
  room_group_name?: string | null;
  note?: string | null;
  housekeeping: 'clean' | 'dirty';
  deleted_at?: string | null;
  apartment_id: number;
  apartment_name: string;
  room_type_id: number;
  room_type_name: string;
  status: 'available' | 'occupied' | 'cleaning' | 'maintenance';
  display_status?: string;
  is_hidden: boolean;
  created_at: string;
  lock_id?: number;
  lock_name?: string;
  lock_status?: string;
  battery_level?: number;
  last_sync_at?: string;
  is_ready_for_booking: boolean;
  special_features?: string;
  feature_ids?: number[];
  features?: RoomFeatureItem[];
}

export interface LockItem {
  id: number;
  lock_name: string;
  lock_status?: string;
  battery_level?: number;
}

export interface BatchCreateRoomItem {
  room_number: string;
  special_features?: string;
  status?: 'available' | 'maintenance';
}

export interface BatchCreateRoomsPayload {
  apartment_id: number;
  room_type_id: number;
  rooms: BatchCreateRoomItem[];
}

// ============================================================
// SIMULATOR STORAGE HELPERS (PERSISTENT IN LOCALSTORAGE)
// ============================================================
const LS_SIM_PREFIX = 'homestay_admin_sim_';

function getSimData<T>(key: string, defaultVal: T): T {
  try {
    const raw = localStorage.getItem(LS_SIM_PREFIX + key);
    if (raw) return JSON.parse(raw);
  } catch {}
  return defaultVal;
}

function setSimData<T>(key: string, val: T): void {
  try {
    localStorage.setItem(LS_SIM_PREFIX + key, JSON.stringify(val));
  } catch {}
}

export const logSimAction = (
  role: StaffRole,
  label: string,
  actionCode: string,
  entityType: string,
  entityId: number | string,
  description: string,
) => {
  try {
    const logs = getSimData<AuditLogItem[]>('audit_logs', []);
    const newLog: AuditLogItem = {
      id: logs.length > 0 ? Math.max(...logs.map(l => l.id)) + 1 : 1,
      actor: `${role}_user@homestay.com`,
      action: actionCode,
      entity_type: entityType,
      entity_id: String(entityId),
      new_value: description,
      created_at: new Date().toISOString().replace('T', ' ').slice(0, 19),
    };
    logs.unshift(newLog);
    setSimData('audit_logs', logs);
  } catch (e) {
    console.error('Error logging sim action:', e);
  }
};

const defaultBranches: BranchItem[] = [
  {
    id: 1,
    name: 'Chi nhánh 1 – Triền Núi Nhỏ',
    address: 'Đường Hải Đăng, Phường 2, TP. Vũng Tàu',
    hotline: '0903123456',
    status: 'active',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-10-01T00:00:00Z',
    total_rooms: 8,
    available_rooms: 6,
    maintenance_rooms: 1,
    hidden_rooms: 1,
    active_future_bookings: 3,
  },
  {
    id: 2,
    name: 'Chi nhánh 2 – Bãi Trước / Núi Lớn',
    address: 'Đường Vi Ba, Phường 1, TP. Vũng Tàu',
    hotline: '0903789123',
    status: 'active',
    created_at: '2026-01-15T00:00:00Z',
    updated_at: '2026-10-10T00:00:00Z',
    total_rooms: 6,
    available_rooms: 5,
    maintenance_rooms: 0,
    hidden_rooms: 1,
    active_future_bookings: 2,
  },
];

const defaultAdminRoomTypes: RoomTypeItem[] = [
  {
    id: 1,
    name: 'Sunset Penthouse & Jacuzzi 270°',
    apartment_id: 1,
    apartment_name: 'Chi nhánh 1 – Triền Núi Nhỏ',
    base_price: 1890000,
    max_occupancy: 4,
    description: 'Phòng penthouse tầng cao với jacuzzi ngoài trời và tầm nhìn 270 độ hướng biển.',
    bed_config: '1 giường King',
    area: 65,
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
    total_rooms: 2,
    active_rooms: 2,
    images: [{ id: 1, image_url: 'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?w=800', sort_order: 1 }],
    amenities: [{ id: 1, name: 'Jacuzzi' }, { id: 2, name: 'Tầm nhìn biển' }],
  },
  {
    id: 2,
    name: 'Sea View Balcony Room',
    apartment_id: 1,
    apartment_name: 'Chi nhánh 1 – Triền Núi Nhỏ',
    base_price: 850000,
    max_occupancy: 2,
    description: 'Phòng tiêu chuẩn view biển, ban công riêng.',
    bed_config: '1 giường đôi',
    area: 32,
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
    total_rooms: 4,
    active_rooms: 4,
    images: [],
    amenities: [{ id: 2, name: 'Tầm nhìn biển' }, { id: 3, name: 'Ban công' }],
  },
  {
    id: 3,
    name: 'Garden Bungalow',
    apartment_id: 2,
    apartment_name: 'Chi nhánh 2 – Bãi Trước / Núi Lớn',
    base_price: 650000,
    max_occupancy: 3,
    description: 'Bungalow gần sân vườn, yên tĩnh và thoáng mát.',
    bed_config: '1 giường đôi + 1 giường đơn',
    area: 40,
    is_active: true,
    created_at: '2026-01-15T00:00:00Z',
    total_rooms: 3,
    active_rooms: 3,
    images: [],
    amenities: [{ id: 4, name: 'Sân vườn' }],
  },
];

export const defaultRoomGroups: RoomGroupItem[] = [
  { id: 1, name: 'Phòng góc', is_active: true },
  { id: 2, name: 'Hành lang', is_active: true },
  { id: 3, name: 'Giữa dãy', is_active: true },
  { id: 4, name: 'Cuối dãy', is_active: true },
  { id: 5, name: 'Gần cầu thang', is_active: true },
  { id: 6, name: 'Gần thang máy', is_active: true },
];

export const defaultRoomFeatures: RoomFeatureItem[] = [
  { id: 1, name: 'View biển trực diện', category: 'view', is_active: true },
  { id: 2, name: 'View biển một phần', category: 'view', is_active: true },
  { id: 3, name: 'View hồ bơi', category: 'view', is_active: true },
  { id: 4, name: 'View núi', category: 'view', is_active: true },
  { id: 5, name: 'View vườn', category: 'view', is_active: true },
  { id: 6, name: 'Đón nắng sáng', category: 'sunlight', is_active: true },
  { id: 7, name: 'Hoàng hôn', category: 'sunlight', is_active: true },
  { id: 8, name: 'Đón gió biển', category: 'sunlight', is_active: true },
  { id: 9, name: 'Yên tĩnh', category: 'comfort', is_active: true },
  { id: 10, name: 'Nhiều cửa sổ / thoáng', category: 'comfort', is_active: true },
  { id: 11, name: 'Cách âm tốt', category: 'comfort', is_active: true },
  { id: 12, name: 'Ban công riêng', category: 'amenity', is_active: true },
  { id: 13, name: 'Cửa kính sát sàn', category: 'amenity', is_active: true },
  { id: 14, name: 'Bồn tắm ngâm', category: 'amenity', is_active: true },
  { id: 15, name: 'Jacuzzi riêng', category: 'amenity', is_active: true },
  { id: 16, name: 'Gác lửng', category: 'amenity', is_active: true },
  { id: 17, name: 'Bếp nhỏ', category: 'amenity', is_active: true },
  { id: 18, name: 'Phòng thông nhau', category: 'amenity', is_active: true },
];

export const defaultRoomBlocks: RoomBlockItem[] = [
  {
    id: 1,
    room_id: 2,
    from_at: '2026-11-01T00:00:00Z',
    to_at: null,
    reason: 'Chuyển từ trạng thái cũ',
    created_by: 'SYSTEM',
    created_at: '2026-11-01T00:00:00Z',
  },
];

const defaultAdminRooms: RoomItem[] = [
  {
    room_id: 1,
    room_number: 'P101',
    floor: 1,
    room_group_id: 1,
    room_group_name: 'Phòng góc',
    note: 'Gần sảnh chính',
    housekeeping: 'clean',
    deleted_at: null,
    apartment_id: 1,
    apartment_name: 'Chi nhánh 1 – Triền Núi Nhỏ',
    room_type_id: 1,
    room_type_name: 'Sunset Penthouse & Jacuzzi 270°',
    status: 'available',
    is_hidden: false,
    created_at: '2026-01-01T00:00:00Z',
    lock_id: 1,
    lock_name: 'Khóa TTLock P101',
    lock_status: 'online',
    battery_level: 85,
    is_ready_for_booking: true,
    special_features: 'Ban công ngắm hoàng hôn 270°, bồn sục Jacuzzi ngoài trời',
    feature_ids: [1, 7, 12, 15],
  },
  {
    room_id: 2,
    room_number: 'P102',
    floor: 1,
    room_group_id: 3,
    room_group_name: 'Giữa dãy',
    note: 'Đang bảo trì điều hòa',
    housekeeping: 'clean',
    deleted_at: null,
    apartment_id: 1,
    apartment_name: 'Chi nhánh 1 – Triền Núi Nhỏ',
    room_type_id: 1,
    room_type_name: 'Sunset Penthouse & Jacuzzi 270°',
    status: 'maintenance',
    is_hidden: false,
    created_at: '2026-01-01T00:00:00Z',
    lock_id: 2,
    lock_name: 'Khóa TTLock P102',
    lock_status: 'offline',
    battery_level: 12,
    is_ready_for_booking: false,
    feature_ids: [1, 7, 12],
  },
  {
    room_id: 3,
    room_number: 'P201',
    floor: 2,
    room_group_id: 1,
    room_group_name: 'Phòng góc',
    note: null,
    housekeeping: 'clean',
    deleted_at: null,
    apartment_id: 1,
    apartment_name: 'Chi nhánh 1 – Triền Núi Nhỏ',
    room_type_id: 2,
    room_type_name: 'Sea View Balcony Room',
    status: 'available',
    is_hidden: false,
    created_at: '2026-01-01T00:00:00Z',
    is_ready_for_booking: false,
    feature_ids: [1, 8, 12],
  },
];

const defaultCustomers: AdminCustomerItem[] = [
  {
    id: 1,
    full_name: 'Nguyễn Nhật Huy',
    email: 'huy.nguyen@example.com',
    phone: '0901234567',
    is_blocked: 0,
    is_hidden: 0,
    account_type: 'REGISTERED',
    created_at: '2026-10-01 10:00:00',
    total_bookings_count: 3,
    bookings: [
      {
        code: 'BK-89021',
        branchName: 'Chi nhánh 1 – Triền Núi Nhỏ',
        roomTypeName: 'Sunset Penthouse & Jacuzzi 270°',
        checkIn: '20/11/2026',
        totalAmount: 1890000,
        status: 'confirmed',
      },
    ],
  },
  {
    id: 2,
    full_name: 'Khách vãng lai Đặt phòng',
    email: 'guest.order@example.com',
    phone: '0988776655',
    is_blocked: 0,
    is_hidden: 0,
    account_type: 'GUEST_UNACTIVATED',
    created_at: '2026-11-02 15:30:00',
    total_bookings_count: 1,
    bookings: [],
  },
];

export const getSimBranches = (): BranchItem[] => getSimData('branches', defaultBranches);
export const saveSimBranches = (d: BranchItem[]) => setSimData('branches', d);

export const getSimRoomTypes = (): RoomTypeItem[] => getSimData('room_types', defaultAdminRoomTypes);
export const saveSimRoomTypes = (d: RoomTypeItem[]) => setSimData('room_types', d);

export const getSimRooms = (): RoomItem[] => getSimData('rooms', defaultAdminRooms);
export const saveSimRooms = (d: RoomItem[]) => setSimData('rooms', d);

export const getSimRoomGroups = (): RoomGroupItem[] => getSimData('room_groups', defaultRoomGroups);
export const saveSimRoomGroups = (d: RoomGroupItem[]) => setSimData('room_groups', d);

export const getSimRoomFeatures = (): RoomFeatureItem[] => getSimData('room_features', defaultRoomFeatures);
export const saveSimRoomFeatures = (d: RoomFeatureItem[]) => setSimData('room_features', d);

export const getSimRoomBlocks = (): RoomBlockItem[] => getSimData('room_blocks', defaultRoomBlocks);
export const saveSimRoomBlocks = (d: RoomBlockItem[]) => setSimData('room_blocks', d);

export const getSimCustomers = (): AdminCustomerItem[] => getSimData('customers', defaultCustomers);
export const saveSimCustomers = (d: AdminCustomerItem[]) => setSimData('customers', d);

// ============================================================
// SIMULATOR STORE — BOOKING
// ============================================================

export interface SimBookingItem {
  id: number;
  booking_code: string;
  booking_type: 'overnight' | 'daily' | 'extended';
  booking_status: 'draft' | 'pending_payment' | 'confirmed' | 'checked_in' | 'checked_out' | 'expired' | 'cancelled';
  booked_start_time: string;
  booked_end_time: string;
  check_in_actual?: string;
  check_out_actual?: string;
  actual_end_time?: string;
  hold_expires_at?: string;
  hold_remaining_seconds?: number;
  is_hold_expired?: boolean;
  adults?: number;
  children?: number;
  source?: 'online' | 'admin';
  total_amount: number;
  paid_amount?: number;
  deposit_amount?: number;
  cancel_reason?: string;
  cancelled_at?: string;
  refund_amount?: number;
  customer_name?: string;
  customer_email?: string;
  customer_phone?: string;
  customer_cccd?: string;
  guest_name?: string;
  guest_phone?: string;
  guest_email?: string;
  guest_id_number?: string;
  apartment_id?: number;
  apartment_name?: string;
  note?: string;
  verification_status?: 'pending' | 'passed' | 'manual_review' | 'rejected';
  created_at?: string;
  rooms?: Array<{
    booking_room_id: number;
    room_types_id: number;
    room_id?: number | null;
    room_type_name: string;
    room_number?: string | null;
    base_price: number;
    concrete_room_status?: string;
  }>;
  guests?: Array<{
    id: number;
    name: string;
    date_of_birth?: string;
    guest_type: string;
    is_booker: boolean;
    is_staying: boolean;
    doc_type: string;
    doc_number: string;
    doc_number_masked?: string;
    status: string;
    ocr_confidence?: number;
  }>;
  transactions?: Array<{
    id: number;
    type: 'payment' | 'refund';
    amount: number;
    created_at: string;
    note?: string;
  }>;
}

// Hàm sinh booking_code
let _simBookingSeq = 600;
function genBookingCode(): string {
  _simBookingSeq++;
  const now = new Date();
  const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  return `BK-${ym}-${_simBookingSeq}`;
}

// Hàm tính giờ check-in/out theo loại lưu trú
function getStayTimes(type: 'overnight' | 'daily' | 'extended') {
  const cfg: Record<string, { checkIn: string; checkOut: string }> = {
    overnight: { checkIn: '19:00', checkOut: '12:00' },
    daily:     { checkIn: '07:00', checkOut: '17:00' },
    extended:  { checkIn: '14:00', checkOut: '12:00' },
  };
  return cfg[type] || cfg.extended;
}

// Hàm tính hệ số giá theo loại lưu trú
function getPriceMultiplier(type: 'overnight' | 'daily' | 'extended'): number {
  if (type === 'extended') return 1.0;
  return 0.7; // overnight, daily
}

// Hàm kiểm tra xem giờ hiện tại đã đến giờ check-in chưa
function isCheckInTimeReached(checkInDateStr: string, checkInTime: string): boolean {
  const now = new Date();
  const [ciHour, ciMin] = checkInTime.split(':').map(Number);
  const checkInDate = new Date(checkInDateStr);
  checkInDate.setHours(ciHour, ciMin, 0, 0);
  return now >= checkInDate;
}

// Dữ liệu mẫu booking mặc định — đủ 6 trạng thái
function buildDefaultBookings(): SimBookingItem[] {
  const today = new Date();
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  const addDays = (d: Date, n: number) => { const r = new Date(d); r.setDate(r.getDate() + n); return r; };

  return [
    // 1. Chưa thanh toán (pending_payment)
    {
      id: 101,
      booking_code: 'BK-202611-101',
      booking_type: 'overnight',
      booking_status: 'pending_payment',
      booked_start_time: `${fmt(addDays(today, 5))} 19:00:00`,
      booked_end_time: `${fmt(addDays(today, 6))} 12:00:00`,
      hold_expires_at: new Date(Date.now() + 18 * 60 * 1000).toISOString(),
      hold_remaining_seconds: 18 * 60,
      is_hold_expired: false,
      adults: 2, children: 1,
      source: 'online',
      total_amount: 1323000,
      customer_name: 'Nguyễn Nhật Huy',
      customer_email: 'huy.nguyen@example.com',
      customer_phone: '0901234567',
      verification_status: 'pending',
      created_at: new Date().toISOString(),
      rooms: [{
        booking_room_id: 1, room_types_id: 1,
        room_id: null, room_type_name: 'Sunset Penthouse & Jacuzzi 270°',
        room_number: null, base_price: 1890000,
      }],
      guests: [{
        id: 1, name: 'Nguyễn Nhật Huy', date_of_birth: '1995-08-20',
        guest_type: 'adult', is_booker: true, is_staying: true,
        doc_type: 'cccd', doc_number: '079195001234',
        doc_number_masked: '0791****234', status: 'confirmed',
      }],
    },
    // 2. Thành công (confirmed) — đã gán phòng
    {
      id: 202,
      booking_code: 'BK-202611-202',
      booking_type: 'daily',
      booking_status: 'confirmed',
      booked_start_time: `${fmt(addDays(today, 3))} 07:00:00`,
      booked_end_time: `${fmt(addDays(today, 3))} 17:00:00`,
      adults: 2, children: 0,
      source: 'online',
      total_amount: 595000,
      paid_amount: 595000,
      customer_name: 'Lê Hoàng Nam',
      customer_email: 'nam.le@example.com',
      customer_phone: '0912345678',
      verification_status: 'passed',
      created_at: new Date(Date.now() - 3600000).toISOString(),
      rooms: [{
        booking_room_id: 2, room_types_id: 2,
        room_id: 3, room_type_name: 'Sea View Balcony Room',
        room_number: 'P201', base_price: 850000,
        concrete_room_status: 'available',
      }],
      guests: [{
        id: 4, name: 'Lê Hoàng Nam',
        guest_type: 'adult', is_booker: true, is_staying: true,
        doc_type: 'cccd', doc_number: '034200001234',
        doc_number_masked: '0342****234', status: 'confirmed',
      }],
      transactions: [{ id: 1, type: 'payment', amount: 595000, created_at: new Date(Date.now() - 3600000).toISOString() }],
    },
    // 3. Đang lưu trú (checked_in)
    {
      id: 303,
      booking_code: 'BK-202611-303',
      booking_type: 'extended',
      booking_status: 'checked_in',
      booked_start_time: `${fmt(today)} 14:00:00`,
      booked_end_time: `${fmt(addDays(today, 1))} 12:00:00`,
      check_in_actual: new Date(Date.now() - 7200000).toISOString(),
      adults: 2, children: 0,
      source: 'admin',
      total_amount: 1890000,
      paid_amount: 1890000,
      customer_name: 'Trần Thị Mai',
      customer_email: 'mai.tran@example.com',
      customer_phone: '0978123456',
      customer_cccd: '079198008899',
      verification_status: 'passed',
      created_at: new Date(Date.now() - 8000000).toISOString(),
      rooms: [{
        booking_room_id: 3, room_types_id: 1,
        room_id: 1, room_type_name: 'Sunset Penthouse & Jacuzzi 270°',
        room_number: 'P101', base_price: 1890000,
        concrete_room_status: 'occupied',
      }],
      guests: [{
        id: 5, name: 'Trần Thị Mai',
        guest_type: 'adult', is_booker: true, is_staying: true,
        doc_type: 'cccd', doc_number: '079198008899',
        doc_number_masked: '0791****899', status: 'confirmed',
      }],
      transactions: [{ id: 2, type: 'payment', amount: 1890000, created_at: new Date(Date.now() - 8000000).toISOString(), note: 'Thu tại quầy' }],
    },
    // 4. Hoàn tất (checked_out)
    {
      id: 404,
      booking_code: 'BK-202611-404',
      booking_type: 'overnight',
      booking_status: 'checked_out',
      booked_start_time: `${fmt(addDays(today, -2))} 19:00:00`,
      booked_end_time: `${fmt(addDays(today, -1))} 12:00:00`,
      check_in_actual: new Date(Date.now() - 2 * 86400000).toISOString(),
      check_out_actual: new Date(Date.now() - 86400000).toISOString(),
      adults: 1, children: 0,
      source: 'online',
      total_amount: 1323000,
      paid_amount: 1323000,
      customer_name: 'Phạm Quỳnh Anh',
      customer_email: 'anh.pham@example.com',
      customer_phone: '0909123456',
      verification_status: 'passed',
      created_at: new Date(Date.now() - 3 * 86400000).toISOString(),
      rooms: [{
        booking_room_id: 4, room_types_id: 1,
        room_id: 1, room_type_name: 'Sunset Penthouse & Jacuzzi 270°',
        room_number: 'P101', base_price: 1890000,
      }],
      guests: [{
        id: 6, name: 'Phạm Quỳnh Anh',
        guest_type: 'adult', is_booker: true, is_staying: true,
        doc_type: 'cccd', doc_number: '079192004561',
        doc_number_masked: '0791****561', status: 'confirmed',
      }],
    },
    // 5. Đã hủy — check-in cách hôm nay 15 ngày → ĐƯỢC HOÀN TIỀN
    {
      id: 505,
      booking_code: 'BK-202611-505',
      booking_type: 'overnight',
      booking_status: 'cancelled',
      booked_start_time: `${fmt(addDays(today, 15))} 19:00:00`,
      booked_end_time: `${fmt(addDays(today, 16))} 12:00:00`,
      adults: 2, children: 0,
      source: 'online',
      total_amount: 1323000,
      paid_amount: 1323000,
      cancel_reason: 'Khách đổi lịch',
      cancelled_at: new Date().toISOString(),
      customer_name: 'Đinh Văn Bình',
      customer_email: 'binh.dinh@example.com',
      customer_phone: '0934567890',
      verification_status: 'passed',
      created_at: new Date(Date.now() - 86400000).toISOString(),
      rooms: [{
        booking_room_id: 5, room_types_id: 1,
        room_id: null, room_type_name: 'Sunset Penthouse & Jacuzzi 270°',
        room_number: null, base_price: 1890000,
      }],
      guests: [],
    },
    // 6. Đã hủy — check-in cách hôm nay 3 ngày → KHÔNG được hoàn tiền
    {
      id: 606,
      booking_code: 'BK-202611-606',
      booking_type: 'daily',
      booking_status: 'cancelled',
      booked_start_time: `${fmt(addDays(today, 3))} 07:00:00`,
      booked_end_time: `${fmt(addDays(today, 3))} 17:00:00`,
      adults: 2, children: 1,
      source: 'online',
      total_amount: 455000,
      paid_amount: 455000,
      cancel_reason: 'Hủy muộn, không đủ điều kiện hoàn tiền',
      cancelled_at: new Date().toISOString(),
      customer_name: 'Vũ Thị Lan',
      customer_email: 'lan.vu@example.com',
      customer_phone: '0923456789',
      verification_status: 'pending',
      created_at: new Date(Date.now() - 3600000).toISOString(),
      rooms: [{
        booking_room_id: 6, room_types_id: 2,
        room_id: null, room_type_name: 'Sea View Balcony Room',
        room_number: null, base_price: 850000,
      }],
      guests: [],
    },
  ];
}

export interface HomestayExtraService {
  id: string;
  category: 'rent_vehicle' | 'laundry' | 'event_decor';
  categoryLabel: string;
  name: string;
  unit: string;
  price: number;
}

export const HOMESTAY_EXTRA_SERVICES: HomestayExtraService[] = [
  { id: 'srv_moto_auto', category: 'rent_vehicle', categoryLabel: 'Thuê xe máy', name: 'Thuê xe máy tay ga (Air Blade / Vision / Lead)', unit: 'ngày', price: 150000 },
  { id: 'srv_moto_manual', category: 'rent_vehicle', categoryLabel: 'Thuê xe máy', name: 'Thuê xe máy số (Wave Alpha / Blade)', unit: 'ngày', price: 120000 },
  { id: 'srv_laundry_std', category: 'laundry', categoryLabel: 'Giặt ủi quần áo', name: 'Giặt ủi quần áo tiêu chuẩn', unit: 'kg', price: 50000 },
  { id: 'srv_laundry_exp', category: 'laundry', categoryLabel: 'Giặt ủi quần áo', name: 'Giặt sấy lấy ngay trong ngày', unit: 'lượt', price: 80000 },
  { id: 'srv_decor_bday', category: 'event_decor', categoryLabel: 'Trang trí sự kiện', name: 'Trang trí sinh nhật / kỷ niệm ấm cúng', unit: 'gói', price: 600000 },
  { id: 'srv_decor_bbq', category: 'event_decor', categoryLabel: 'Trang trí sự kiện', name: 'Set-up & phụ kiện tiệc BBQ sân vườn ngoài trời', unit: 'gói', price: 800000 },
  { id: 'srv_decor_vip', category: 'event_decor', categoryLabel: 'Trang trí sự kiện', name: 'Trang trí sự kiện đặc biệt / Party VIP', unit: 'gói', price: 1500000 },
];

export const getSimBookings = (): SimBookingItem[] => getSimData('bookings', buildDefaultBookings());
export const saveSimBookings = (d: SimBookingItem[]) => setSimData('bookings', d);

export const adminApi = {
  // ============================================================
  // TIỆN ÍCH KIỂM TRA TRÙNG LỊCH PHÒNG KHI GIA HẠN / ĐỔI PHÒNG
  // ============================================================
  checkRoomDateConflict: (
    roomId: number,
    startTime: string,
    endTime: string,
    excludeBookingId: number,
  ): { hasConflict: boolean; message: string; conflictingBooking?: any } => {
    const start = new Date(startTime.slice(0, 10)).getTime();
    const end = new Date(endTime.slice(0, 10)).getTime();
    if (end <= start) {
      return {
        hasConflict: true,
        message: 'Ngày check-out phải sau ngày check-in!',
      };
    }
    // The backend is authoritative for room conflicts; do not block on simulator data.
    const bookings: SimBookingItem[] = [];
    for (const b of bookings) {
      if (b.id === excludeBookingId) continue;
      if (['cancelled', 'expired', 'checked_out'].includes(b.booking_status)) continue;
      const hasRoom = b.rooms && b.rooms.some(r => r.room_id === roomId);
      if (hasRoom) {
        const bStart = new Date(b.booked_start_time.slice(0, 10)).getTime();
        const bEnd = new Date(b.booked_end_time.slice(0, 10)).getTime();
        // Overlap: start < bEnd && end > bStart
        if (start < bEnd && end > bStart) {
          const sStr = new Date(b.booked_start_time).toLocaleDateString('vi-VN');
          const eStr = new Date(b.booked_end_time).toLocaleDateString('vi-VN');
          const clientName = b.customer_name || b.guest_name || 'khách khác';
          return {
            hasConflict: true,
            message: `Phòng này đã có khách ${clientName} đặt trước từ ${sStr} đến ${eStr} (Mã đơn: ${b.booking_code}).`,
            conflictingBooking: b,
          };
        }
      }
    }
    return {
      hasConflict: false,
      message: 'Phòng hoàn toàn còn trống trong thời gian này!',
    };
  },

  checkRoomConflict: (
    roomId: number,
    currentEndTime: string,
    newEndTime: string,
    excludeBookingId: number,
  ): { hasConflict: boolean; message: string; conflictingBooking?: any } => {
    return adminApi.checkRoomDateConflict(roomId, currentEndTime, newEndTime, excludeBookingId);
  },

  // ============================================================
  // CHỈNH SỬA ĐƠN ĐẶT PHÒNG (GIA HẠN NGÀY, ĐỔI PHÒNG, ĐỔI CHI NHÁNH & THÊM DỊCH VỤ)
  // ============================================================
  editBookingDetails: async (
    bookingId: number,
    payload: {
      new_branch_id?: number;
      new_branch_name?: string;
      new_room_type_id?: number;
      new_room_type_name?: string;
      new_room_id?: number | null;
      new_room_number?: string | null;
      new_base_price?: number;
      rooms?: Array<{ booking_room_id?: number; room_type_id: number; room_id?: number | null }>;
      new_check_in?: string;
      new_check_out?: string;
      added_services: Array<{ service_id: string; service_name: string; unit: string; price: number; quantity: number; amount: number }>;
      extra_room_amount: number;
      extra_services_amount: number;
      final_charged_amount: number;
      is_free: boolean;
      fee_option: 'pay_now' | 'pay_at_checkout';
      reason: string;
    },
    role: StaffRole,
  ) => {
    try {
      const res = await api.put(`/admin/bookings/${bookingId}/edit-details`, payload, getHeaders(role));
      return res.data;
    } catch (error: any) {
      if (error?.response) {
        const message = error.response.data?.message;
        throw new Error(Array.isArray(message) ? message.join(', ') : message || 'Không thể cập nhật đơn đặt phòng.');
      }
      const bookings = getSimBookings();
      const idx = bookings.findIndex(b => b.id === bookingId);
      if (idx === -1) {
        throw new Error('Không tìm thấy đơn đặt phòng');
      }
      const b = bookings[idx];
      const oldCheckIn = b.booked_start_time;
      const oldCheckOut = b.booked_end_time;
      const oldRoomNumber = b.rooms?.[0]?.room_number;
      const oldRoomType = b.rooms?.[0]?.room_type_name;

      if (payload.new_check_in) {
        b.booked_start_time = payload.new_check_in.includes('T') || payload.new_check_in.includes(' ')
          ? payload.new_check_in
          : `${payload.new_check_in} 14:00:00`;
      }
      if (payload.new_check_out) {
        b.booked_end_time = payload.new_check_out.includes('T') || payload.new_check_out.includes(' ')
          ? payload.new_check_out
          : `${payload.new_check_out} 12:00:00`;
      }
      if (payload.new_branch_id) {
        b.apartment_id = payload.new_branch_id;
      }
      if (payload.new_branch_name) {
        b.apartment_name = payload.new_branch_name;
      }
      if (b.rooms && b.rooms.length > 0) {
        if (payload.new_room_type_id) b.rooms[0].room_types_id = payload.new_room_type_id;
        if (payload.new_room_type_name) b.rooms[0].room_type_name = payload.new_room_type_name;
        if (payload.new_room_id !== undefined) b.rooms[0].room_id = payload.new_room_id;
        if (payload.new_room_number !== undefined) b.rooms[0].room_number = payload.new_room_number;
        if (payload.new_base_price !== undefined) b.rooms[0].base_price = payload.new_base_price;
      }

      b.total_amount = Math.max(0, b.total_amount + payload.final_charged_amount);
      if (payload.fee_option === 'pay_now' && payload.final_charged_amount > 0) {
        b.paid_amount = (b.paid_amount || 0) + payload.final_charged_amount;
      }

      const serviceNotes = payload.added_services.map(s => `${s.service_name} (x${s.quantity} ${s.unit})`).join(', ');
      const descParts = [];
      if (payload.new_check_in && payload.new_check_in.slice(0, 10) !== oldCheckIn.slice(0, 10)) {
        descParts.push(`Đổi Check-in từ ${oldCheckIn.slice(0, 10)} sang ${b.booked_start_time.slice(0, 10)}`);
      }
      if (payload.new_check_out && payload.new_check_out.slice(0, 10) !== oldCheckOut.slice(0, 10)) {
        descParts.push(`Đổi Check-out từ ${oldCheckOut.slice(0, 10)} sang ${b.booked_end_time.slice(0, 10)}`);
      }
      if (payload.new_branch_name && payload.new_branch_name !== b.apartment_name) {
        descParts.push(`Đổi sang ${payload.new_branch_name}`);
      }
      if (payload.new_room_type_name && payload.new_room_type_name !== oldRoomType) {
        descParts.push(`Đổi loại phòng từ "${oldRoomType}" sang "${payload.new_room_type_name}"`);
      }
      if (payload.new_room_number && payload.new_room_number !== oldRoomNumber) {
        descParts.push(`Đổi phòng từ ${oldRoomNumber || 'chưa gán'} sang ${payload.new_room_number}`);
      }
      if (serviceNotes) {
        descParts.push(`Dịch vụ: ${serviceNotes}`);
      }
      descParts.push(payload.is_free ? 'Ưu đãi: Miễn phí (0đ)' : `Phụ thu: +${payload.final_charged_amount.toLocaleString('vi-VN')}đ`);
      descParts.push(`Lý do: ${payload.reason}`);

      const extraDesc = descParts.join(' | ');
      b.note = b.note ? `${b.note}\n[Chỉnh sửa đơn]: ${extraDesc}` : `[Chỉnh sửa đơn]: ${extraDesc}`;

      saveSimBookings(bookings);
      logSimAction(
        role,
        'Chỉnh sửa đơn đặt phòng',
        'UPDATE_STATUS',
        'booking',
        b.id,
        `Chỉnh sửa đơn ${b.booking_code}: ${extraDesc}`,
      );

      return {
        success: true,
        message: `Đã cập nhật chỉnh sửa đơn ${b.booking_code} thành công!`,
        booking: b,
      };
    }
  },

  // ============================================================
  // ĐỒNG BỘ ĐƠN ĐẶT PHÒNG TỪ CLIENT VÀO ADMIN STORE
  // ============================================================
  syncClientBooking: (bookingDraft: any) => {
    try {
      const bookings = getSimBookings();
      const newId = bookings.length > 0 ? Math.max(...bookings.map(b => b.id)) + 1 : 100;
      const code = bookingDraft.booking_code || `BK-${Date.now().toString().slice(-6)}`;

      const newBooking: SimBookingItem = {
        id: newId,
        booking_code: code,
        customer_name: bookingDraft.booker?.full_name || bookingDraft.guest_name || 'Khách đặt online',
        customer_phone: bookingDraft.booker?.phone || bookingDraft.guest_phone || '0901234567',
        customer_email: bookingDraft.booker?.email || bookingDraft.guest_email || 'online@guest.vn',
        customer_cccd: bookingDraft.booker?.id_number || '079201008899',
        guest_name: bookingDraft.booker?.full_name || bookingDraft.guest_name || 'Khách đặt online',
        guest_phone: bookingDraft.booker?.phone || bookingDraft.guest_phone || '0901234567',
        guest_email: bookingDraft.booker?.email || bookingDraft.guest_email || 'online@guest.vn',
        guest_id_number: bookingDraft.booker?.id_number || '079201008899',
        apartment_id: bookingDraft.apartment_id || 1,
        apartment_name: bookingDraft.apartment_name || 'Chi nhánh 1 - Triền Núi Nhỏ',
        booking_status: bookingDraft.status === 'confirmed' ? 'confirmed' : 'pending_payment',
        booking_type: bookingDraft.stay_type === 'daily' ? 'daily' : 'overnight',
        booked_start_time: bookingDraft.check_in_date ? `${bookingDraft.check_in_date} 14:00:00` : new Date().toISOString(),
        booked_end_time: bookingDraft.check_out_date ? `${bookingDraft.check_out_date} 12:00:00` : new Date(Date.now() + 86400000).toISOString(),
        total_amount: bookingDraft.total_price || 1200000,
        paid_amount: bookingDraft.status === 'confirmed' ? (bookingDraft.total_price || 1200000) : 0,
        deposit_amount: bookingDraft.deposit_amount || Math.round((bookingDraft.total_price || 1200000) * 0.7),
        source: 'online',
        rooms: bookingDraft.booking_rooms && bookingDraft.booking_rooms.length > 0
          ? bookingDraft.booking_rooms.flatMap((br: any, brIdx: number) => {
              const count = br.count || 1;
              const res = [];
              for (let c = 0; c < count; c++) {
                res.push({
                  booking_room_id: newId * 100 + brIdx * 10 + c + 1,
                  room_types_id: br.room_type_id || 1,
                  room_id: null,
                  room_type_name: br.room_type_name || 'Phòng Homestay',
                  room_number: null,
                  base_price: br.price || 600000,
                });
              }
              return res;
            })
          : [
              {
                booking_room_id: newId * 10 + 1,
                room_types_id: bookingDraft.room_type_id || 1,
                room_id: bookingDraft.room_id || null,
                room_type_name: bookingDraft.room_type_name || 'Phòng Homestay',
                room_number: bookingDraft.room_number || null,
                base_price: bookingDraft.base_price || 600000,
              },
            ],
        guests: (bookingDraft.guests || []).map((g: any, i: number) => ({
          id: newId * 10 + i + 1,
          full_name: g.full_name,
          phone: g.phone || '',
          id_number: g.id_number || '',
          is_primary: i === 0,
          guest_type: g.guest_type || 'adult',
        })),
        created_at: new Date().toISOString(),
      };

      bookings.unshift(newBooking);
      saveSimBookings(bookings);
      return newBooking;
    } catch (e) {
      console.warn('Sync client booking error:', e);
      return null;
    }
  },
  // ============================================================
  // CHI NHÁNH (BRANCHES)
  // ============================================================
  getBranches: async (role: StaffRole) => {
    try {
      const res = await api.get('/admin/branches', getHeaders(role));
      if (Array.isArray(res.data)) {
        saveSimBranches(res.data);
        return res.data as BranchItem[];
      }
    } catch {}
    return getSimBranches();
  },

  getBranchById: async (id: number, role: StaffRole) => {
    try {
      const res = await api.get(`/admin/branches/${id}`, getHeaders(role));
      return res.data as BranchItem;
    } catch {
      return getSimBranches().find(b => b.id === id) || getSimBranches()[0];
    }
  },

  createBranch: async (data: { name: string; address: string; hotline: string; status?: string }, role: StaffRole) => {
    try {
      const res = await api.post('/admin/branches', data, getHeaders(role));
      return res.data;
    } catch {
      const list = getSimBranches();
      const newId = list.length > 0 ? Math.max(...list.map(b => b.id)) + 1 : 1;
      const newBranch: BranchItem = {
        id: newId,
        name: data.name,
        address: data.address,
        hotline: data.hotline,
        status: (data.status as any) || 'active',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        total_rooms: 0,
        available_rooms: 0,
        maintenance_rooms: 0,
        hidden_rooms: 0,
        active_future_bookings: 0,
      };
      list.unshift(newBranch);
      saveSimBranches(list);
      return { success: true, id: newId, message: 'Thêm chi nhánh mới thành công!' };
    }
  },

  updateBranch: async (id: number, data: Partial<{ name: string; address: string; hotline: string; status: 'active' | 'hidden' }>, role: StaffRole) => {
    try {
      const res = await api.put(`/admin/branches/${id}`, data, getHeaders(role));
      return res.data;
    } catch {
      const list = getSimBranches();
      const idx = list.findIndex(b => b.id === id);
      if (idx !== -1) {
        list[idx] = { ...list[idx], ...data, updated_at: new Date().toISOString() };
        saveSimBranches(list);
      }
      return { success: true, message: 'Cập nhật thông tin chi nhánh thành công!' };
    }
  },

  hideBranch: async (id: number, role: StaffRole) => {
    try {
      const res = await api.post(`/admin/branches/${id}/hide`, {}, getHeaders(role));
      return res.data;
    } catch {
      const list = getSimBranches();
      const idx = list.findIndex(b => b.id === id);
      if (idx !== -1) {
        list[idx].status = 'hidden';
        list[idx].updated_at = new Date().toISOString();
        saveSimBranches(list);
      }
      return { success: true, message: 'Đã tạm ẩn chi nhánh!' };
    }
  },

  activateBranch: async (id: number, role: StaffRole) => {
    try {
      const res = await api.post(`/admin/branches/${id}/activate`, {}, getHeaders(role));
      return res.data;
    } catch {
      const list = getSimBranches();
      const idx = list.findIndex(b => b.id === id);
      if (idx !== -1) {
        list[idx].status = 'active';
        list[idx].updated_at = new Date().toISOString();
        saveSimBranches(list);
      }
      return { success: true, message: 'Đã kích hoạt lại chi nhánh!' };
    }
  },

  // ============================================================
  // LOẠI PHÒNG (ROOM TYPES)
  // ============================================================
  getAdminRoomTypes: async (role: StaffRole, apartmentId?: number) => {
    try {
      const params = apartmentId ? `?apartment_id=${apartmentId}` : '';
      const res = await api.get(`/admin/room-types${params}`, getHeaders(role));
      if (Array.isArray(res.data)) {
        return res.data as RoomTypeItem[];
      }
    } catch {}
    const list = getSimRoomTypes();
    if (apartmentId) {
      return list.filter(r => r.apartment_id === Number(apartmentId));
    }
    return list;
  },

  getRoomTypeById: async (id: number, role: StaffRole) => {
    try {
      const res = await api.get(`/admin/room-types/${id}`, getHeaders(role));
      return res.data as RoomTypeItem;
    } catch {
      return getSimRoomTypes().find(r => r.id === id) || getSimRoomTypes()[0];
    }
  },

  createRoomType: async (data: any, role: StaffRole) => {
    try {
      const res = await api.post('/admin/room-types', data, getHeaders(role));
      return res.data;
    } catch {
      const list = getSimRoomTypes();
      const newId = list.length > 0 ? Math.max(...list.map(r => r.id)) + 1 : 1;
      const branches = getSimBranches();
      const apt = branches.find(b => b.id === Number(data.apartment_id));
      const newRt: RoomTypeItem = {
        id: newId,
        name: data.name,
        apartment_id: Number(data.apartment_id),
        apartment_name: apt?.name || `Chi nhánh #${data.apartment_id}`,
        base_price: Number(data.base_price || 0),
        max_occupancy: Number(data.max_occupancy || 2),
        child_capacity: Number(data.child_capacity ?? 1),
        max_extra_beds: Number(data.max_extra_beds ?? 1),
        extra_bed_price: Number(data.extra_bed_price ?? 200000),
        child_surcharge: Number(data.child_surcharge ?? 150000),
        description: data.description || '',
        bed_config: data.bed_config || '1 giường đôi',
        area: Number(data.area || 30),
        is_active: data.is_active !== undefined ? Boolean(data.is_active) : true,
        created_at: new Date().toISOString(),
        total_rooms: 0,
        active_rooms: 0,
        images: [],
        amenities: [],
      };
      list.unshift(newRt);
      saveSimRoomTypes(list);
      return { success: true, id: newId, message: 'Thêm loại phòng thành công!' };
    }
  },

  updateRoomType: async (id: number, data: any, role: StaffRole) => {
    try {
      const res = await api.put(`/admin/room-types/${id}`, data, getHeaders(role));
      return res.data;
    } catch {
      const list = getSimRoomTypes();
      const idx = list.findIndex(r => r.id === id);
      if (idx !== -1) {
        list[idx] = { ...list[idx], ...data };
        saveSimRoomTypes(list);
      }
      return { success: true, message: 'Cập nhật loại phòng thành công!' };
    }
  },

  hideRoomType: async (id: number, role: StaffRole) => {
    try {
      const res = await api.post(`/admin/room-types/${id}/hide`, {}, getHeaders(role));
      return res.data;
    } catch {
      const list = getSimRoomTypes();
      const idx = list.findIndex(r => r.id === id);
      if (idx !== -1) {
        list[idx].is_active = false;
        saveSimRoomTypes(list);
      }
      return { success: true, message: 'Đã ẩn loại phòng!' };
    }
  },

  // ============================================================
  // PHÒNG (ROOMS)
  // ============================================================
  getRooms: async (role: StaffRole, filters?: { apartment_id?: number; room_type_id?: number; status?: string; is_hidden?: boolean }) => {
    try {
      const params = new URLSearchParams();
      if (filters?.apartment_id) params.set('apartment_id', String(filters.apartment_id));
      if (filters?.room_type_id) params.set('room_type_id', String(filters.room_type_id));
      if (filters?.status) params.set('status', filters.status);
      if (filters?.is_hidden !== undefined) params.set('is_hidden', String(filters.is_hidden));
      const query = params.toString() ? `?${params.toString()}` : '';
      const res = await api.get(`/admin/rooms${query}`, getHeaders(role));
      if (Array.isArray(res.data)) {
        return res.data as RoomItem[];
      }
    } catch {}
    let list = getSimRooms().filter(r => !r.deleted_at);
    const groups = getSimRoomGroups();
    const blocks = getSimRoomBlocks();
    const bookings = getSimBookings();
    const now = new Date();

    list = list.map(r => {
      const activeBlocks = blocks.filter(b => b.room_id === r.room_id && new Date(b.from_at) <= now && (!b.to_at || new Date(b.to_at) >= now));
      const hasCheckedIn = bookings.some(bk => bk.booking_status === 'checked_in' && bk.rooms && bk.rooms.some(rm => rm.room_id === r.room_id));
      const grp = groups.find(g => g.id === r.room_group_id);

      return {
        ...r,
        room_group_name: grp ? grp.name : (r.room_group_name || null),
        display_status: computeRoomDisplayStatus({ housekeeping: r.housekeeping }, activeBlocks, hasCheckedIn),
      };
    });

    if (filters?.apartment_id) {
      list = list.filter(r => r.apartment_id === Number(filters.apartment_id));
    }
    if (filters?.room_type_id) {
      list = list.filter(r => r.room_type_id === Number(filters.room_type_id));
    }
    if (filters?.status) {
      list = list.filter(r => r.status === filters.status);
    }
    return list;
  },

  getRoomById: async (id: number, role: StaffRole) => {
    try {
      const res = await api.get(`/admin/rooms/${id}`, getHeaders(role));
      return res.data as RoomItem;
    } catch {
      return getSimRooms().find(r => r.room_id === id) || getSimRooms()[0];
    }
  },

  createRoom: async (data: { apartment_id: number; room_type_id: number; room_number: string; status?: string; lock_id?: number | null; special_features?: string }, role: StaffRole) => {
    try {
      const res = await api.post('/admin/rooms', data, getHeaders(role));
      return res.data;
    } catch {
      const list = getSimRooms();
      const newId = list.length > 0 ? Math.max(...list.map(r => r.room_id)) + 1 : 1;
      const branches = getSimBranches();
      const rts = getSimRoomTypes();
      const apt = branches.find(b => b.id === Number(data.apartment_id));
      const rt = rts.find(r => r.id === Number(data.room_type_id));
      const newRoom: RoomItem = {
        room_id: newId,
        room_number: data.room_number,
        floor: Number((data as any).floor) || 1,
        room_group_id: (data as any).room_group_id || null,
        note: (data as any).note || null,
        housekeeping: (data as any).housekeeping || 'clean',
        deleted_at: null,
        apartment_id: Number(data.apartment_id),
        apartment_name: apt?.name || `Chi nhánh #${data.apartment_id}`,
        room_type_id: Number(data.room_type_id),
        room_type_name: rt?.name || 'Phòng tiêu chuẩn',
        status: (data.status as any) || 'available',
        is_hidden: false,
        created_at: new Date().toISOString(),
        is_ready_for_booking: (data.status || 'available') === 'available',
        special_features: data.special_features || '',
      };
      list.unshift(newRoom);
      saveSimRooms(list);
      if (rt) {
        rt.total_rooms = (rt.total_rooms || 0) + 1;
        saveSimRoomTypes(rts);
      }
      if (apt) {
        apt.total_rooms = (apt.total_rooms || 0) + 1;
        apt.available_rooms = (apt.available_rooms || 0) + 1;
        saveSimBranches(branches);
      }
      return { success: true, room_id: newId, message: 'Thêm phòng thành công!' };
    }
  },

  batchCreateRooms: async (data: BatchCreateRoomsPayload, role: StaffRole) => {
    try {
      const res = await api.post('/admin/rooms/batch', data, getHeaders(role));
      return res.data;
    } catch {
      const list = getSimRooms();
      const branches = getSimBranches();
      const rts = getSimRoomTypes();
      const apt = branches.find(b => b.id === Number(data.apartment_id));
      const rt = rts.find(r => r.id === Number(data.room_type_id));

      let currentMaxId = list.length > 0 ? Math.max(...list.map(r => r.room_id)) : 0;
      const createdRooms: string[] = [];

      data.rooms.forEach((item) => {
        const num = item.room_number.trim();
        if (!num) return;
        const exists = list.some(r => r.apartment_id === Number(data.apartment_id) && r.room_number.toLowerCase() === num.toLowerCase());
        if (!exists) {
          currentMaxId += 1;
          const newRoom: RoomItem = {
            room_id: currentMaxId,
            room_number: num,
            floor: Number((item as any).floor) || 1,
            room_group_id: (item as any).room_group_id || null,
            note: (item as any).note || null,
            housekeeping: (item as any).housekeeping || 'clean',
            deleted_at: null,
            apartment_id: Number(data.apartment_id),
            apartment_name: apt?.name || `Chi nhánh #${data.apartment_id}`,
            room_type_id: Number(data.room_type_id),
            room_type_name: rt?.name || 'Phòng tiêu chuẩn',
            status: item.status || 'available',
            is_hidden: false,
            created_at: new Date().toISOString(),
            is_ready_for_booking: (item.status || 'available') === 'available',
            special_features: item.special_features || '',
          };
          list.unshift(newRoom);
          createdRooms.push(num);
        }
      });

      saveSimRooms(list);
      if (rt) {
        rt.total_rooms = (rt.total_rooms || 0) + createdRooms.length;
        saveSimRoomTypes(rts);
      }
      if (apt) {
        apt.total_rooms = (apt.total_rooms || 0) + createdRooms.length;
        apt.available_rooms = (apt.available_rooms || 0) + createdRooms.length;
        saveSimBranches(branches);
      }
      return {
        success: true,
        createdCount: createdRooms.length,
        createdRooms,
        message: `Đã tạo thành công ${createdRooms.length} phòng mới!`,
      };
    }
  },

  updateRoom: async (id: number, data: any, role: StaffRole) => {
    try {
      const res = await api.put(`/admin/rooms/${id}`, data, getHeaders(role));
      return res.data;
    } catch {
      const list = getSimRooms();
      const idx = list.findIndex(r => r.room_id === id);
      if (idx !== -1) {
        list[idx] = { ...list[idx], ...data };
        saveSimRooms(list);
      }
      return { success: true, message: 'Cập nhật phòng thành công!' };
    }
  },

  updateRoomStatus: async (id: number, status: 'available' | 'occupied' | 'cleaning' | 'maintenance', reason: string, role: StaffRole) => {
    try {
      const res = await api.put(`/admin/rooms/${id}/status`, { status, reason }, getHeaders(role));
      return res.data;
    } catch {
      const list = getSimRooms();
      const idx = list.findIndex(r => r.room_id === id);
      let roomNumber = String(id);
      if (idx !== -1) {
        roomNumber = list[idx].room_number;
        list[idx].status = status;
        saveSimRooms(list);
      }

      // Tự động chuyển booking liên kết sang 'checked_out' khi phòng chuyển sang 'cleaning' (hoặc kết thúc lưu trú)
      let autoCheckoutCode = '';
      if (status === 'cleaning') {
        const bookings = getSimBookings();
        let bookingChanged = false;
        for (const b of bookings) {
          if (b.booking_status === 'checked_in') {
            const hasThisRoom = b.rooms && b.rooms.some(r => r.room_id === id);
            if (hasThisRoom) {
              b.booking_status = 'checked_out';
              b.actual_end_time = new Date().toISOString();
              bookingChanged = true;
              autoCheckoutCode = b.booking_code;
              logSimAction(
                role,
                'Trả phòng tự động (Auto Check-out)',
                'CHECK_OUT',
                'booking',
                b.id,
                `Tự động hoàn tất Check-out đơn ${b.booking_code} do phòng ${roomNumber} chuyển sang "Cần dọn dẹp"`,
              );
            }
          }
        }
        if (bookingChanged) {
          saveSimBookings(bookings);
        }
      }

      const labels: Record<string, string> = {
        available: 'Trống',
        occupied: 'Đang lưu trú',
        cleaning: 'Cần dọn dẹp',
        maintenance: 'Bảo trì',
      };

      const baseMsg = `Đã chuyển phòng ${roomNumber} sang trạng thái "${labels[status] || status}"!`;
      return {
        success: true,
        message: autoCheckoutCode ? `${baseMsg} (Đồng thời hoàn tất Check-out đơn ${autoCheckoutCode})` : baseMsg,
      };
    }
  },

  hideRoom: async (id: number, role: StaffRole) => {
    try {
      const res = await api.post(`/admin/rooms/${id}/hide`, {}, getHeaders(role));
      return res.data;
    } catch {
      const list = getSimRooms();
      const idx = list.findIndex(r => r.room_id === id);
      if (idx !== -1) {
        list[idx].is_hidden = true;
        saveSimRooms(list);
      }
      return { success: true, message: 'Đã ẩn phòng thành công!' };
    }
  },

  unhideRoom: async (id: number, role: StaffRole) => {
    try {
      const res = await api.post(`/admin/rooms/${id}/unhide`, {}, getHeaders(role));
      return res.data;
    } catch {
      const list = getSimRooms();
      const idx = list.findIndex(r => r.room_id === id);
      if (idx !== -1) {
        list[idx].is_hidden = false;
        saveSimRooms(list);
      }
      return { success: true, message: 'Đã hiển thị lại phòng thành công!' };
    }
  },

  assignLock: async (roomId: number, lockId: number | null, role: StaffRole) => {
    try {
      const res = await api.post(`/admin/rooms/${roomId}/assign-lock`, { lock_id: lockId }, getHeaders(role));
      return res.data;
    } catch {
      const list = getSimRooms();
      const idx = list.findIndex(r => r.room_id === roomId);
      if (idx !== -1) {
        list[idx].lock_id = lockId || undefined;
        list[idx].lock_name = lockId ? `Khóa TTLock #${lockId}` : undefined;
        list[idx].lock_status = lockId ? 'online' : undefined;
        list[idx].battery_level = lockId ? 90 : undefined;
        saveSimRooms(list);
      }
      return { success: true, message: 'Đã gán khóa thành công!' };
    }
  },

  getAvailableLocks: async (role: StaffRole) => {
    try {
      const res = await api.get('/admin/rooms/available-locks', getHeaders(role));
      return res.data as LockItem[];
    } catch {
      return [
        { id: 10, lock_name: 'Khóa cửa thông minh T-10', lock_status: 'online', battery_level: 95 },
        { id: 11, lock_name: 'Khóa cửa thông minh T-11', lock_status: 'online', battery_level: 88 },
      ] as LockItem[];
    }
  },

  deleteRoom: async (id: number, role: StaffRole) => {
    try {
      const res = await api.delete(`/admin/rooms/${id}`, getHeaders(role));
      return res.data;
    } catch {
      const list = getSimRooms();
      const bookings = getSimBookings();
      const hasBooking = bookings.some(b => b.rooms && b.rooms.some(r => r.room_id === id));
      if (hasBooking) {
        throw new Error('Không thể xóa phòng đã từng có lịch sử đặt phòng. Vui lòng sử dụng tính năng ẩn phòng thay thế.');
      }
      const idx = list.findIndex(r => r.room_id === id);
      if (idx !== -1) {
        list[idx].deleted_at = new Date().toISOString();
        saveSimRooms(list);
      }
      return { success: true, message: 'Đã xóa phòng thành công!' };
    }
  },

  updateHousekeeping: async (id: number, housekeeping: 'clean' | 'dirty', role: StaffRole) => {
    try {
      const res = await api.put(`/admin/rooms/${id}/housekeeping`, { housekeeping }, getHeaders(role));
      return res.data;
    } catch {
      const list = getSimRooms();
      const idx = list.findIndex(r => r.room_id === id);
      if (idx !== -1) {
        list[idx].housekeeping = housekeeping;
        saveSimRooms(list);
      }
      return { success: true, message: `Đã đổi tình trạng buồng phòng sang "${housekeeping === 'clean' ? 'Sạch' : 'Cần dọn'}"!` };
    }
  },

  // Room Groups
  getRoomGroups: async (role: StaffRole, onlyActive = false) => {
    try {
      const res = await api.get(`/admin/room-groups?onlyActive=${onlyActive ? '1' : '0'}`, getHeaders(role));
      return res.data as RoomGroupItem[];
    } catch {
      let list = getSimRoomGroups();
      if (onlyActive) list = list.filter(g => g.is_active);
      return list;
    }
  },

  createRoomGroup: async (data: { name: string }, role: StaffRole) => {
    try {
      const res = await api.post('/admin/room-groups', data, getHeaders(role));
      return res.data;
    } catch {
      const list = getSimRoomGroups();
      const newId = list.length > 0 ? Math.max(...list.map(g => g.id)) + 1 : 1;
      const item: RoomGroupItem = { id: newId, name: data.name.trim(), is_active: true };
      list.push(item);
      saveSimRoomGroups(list);
      return { success: true, id: newId, message: 'Tạo nhóm phòng thành công!' };
    }
  },

  updateRoomGroup: async (id: number, name: string, role: StaffRole) => {
    try {
      const res = await api.put(`/admin/room-groups/${id}`, { name }, getHeaders(role));
      return res.data;
    } catch {
      const list = getSimRoomGroups();
      const idx = list.findIndex(g => g.id === id);
      if (idx !== -1) {
        list[idx].name = name.trim();
        saveSimRoomGroups(list);
      }
      return { success: true, message: 'Cập nhật nhóm phòng thành công!' };
    }
  },

  toggleRoomGroup: async (id: number, role: StaffRole) => {
    try {
      const res = await api.post(`/admin/room-groups/${id}/toggle`, {}, getHeaders(role));
      return res.data;
    } catch {
      const list = getSimRoomGroups();
      const idx = list.findIndex(g => g.id === id);
      if (idx !== -1) {
        list[idx].is_active = !list[idx].is_active;
        saveSimRoomGroups(list);
        return { success: true, is_active: list[idx].is_active, message: 'Đổi trạng thái nhóm thành công!' };
      }
      return { success: false, message: 'Không tìm thấy nhóm phòng' };
    }
  },

  // Room Features
  getRoomFeatures: async (role: StaffRole, onlyActive = false) => {
    try {
      const res = await api.get(`/admin/room-features?onlyActive=${onlyActive ? '1' : '0'}`, getHeaders(role));
      return res.data as RoomFeatureItem[];
    } catch {
      let list = getSimRoomFeatures();
      if (onlyActive) list = list.filter(f => f.is_active);
      return list;
    }
  },

  createRoomFeature: async (data: { name: string; category: 'view' | 'sunlight' | 'comfort' | 'amenity' }, role: StaffRole) => {
    try {
      const res = await api.post('/admin/room-features', data, getHeaders(role));
      return res.data;
    } catch {
      const list = getSimRoomFeatures();
      const newId = list.length > 0 ? Math.max(...list.map(f => f.id)) + 1 : 1;
      const item: RoomFeatureItem = { id: newId, name: data.name.trim(), category: data.category, is_active: true };
      list.push(item);
      saveSimRoomFeatures(list);
      return { success: true, id: newId, message: 'Tạo đặc điểm thành công!' };
    }
  },

  updateRoomFeature: async (id: number, data: { name?: string; category?: any }, role: StaffRole) => {
    try {
      const res = await api.put(`/admin/room-features/${id}`, data, getHeaders(role));
      return res.data;
    } catch {
      const list = getSimRoomFeatures();
      const idx = list.findIndex(f => f.id === id);
      if (idx !== -1) {
        if (data.name) list[idx].name = data.name.trim();
        if (data.category) list[idx].category = data.category;
        saveSimRoomFeatures(list);
      }
      return { success: true, message: 'Cập nhật đặc điểm thành công!' };
    }
  },

  toggleRoomFeature: async (id: number, role: StaffRole) => {
    try {
      const res = await api.post(`/admin/room-features/${id}/toggle`, {}, getHeaders(role));
      return res.data;
    } catch {
      const list = getSimRoomFeatures();
      const idx = list.findIndex(f => f.id === id);
      if (idx !== -1) {
        list[idx].is_active = !list[idx].is_active;
        saveSimRoomFeatures(list);
        return { success: true, is_active: list[idx].is_active, message: 'Đổi trạng thái đặc điểm thành công!' };
      }
      return { success: false, message: 'Không tìm thấy đặc điểm' };
    }
  },

  // Room Blocks (Lịch bảo trì)
  getRoomBlocks: async (roomId: number, role: StaffRole) => {
    try {
      const res = await api.get(`/admin/rooms/${roomId}/blocks`, getHeaders(role));
      return res.data as RoomBlockItem[];
    } catch {
      return getSimRoomBlocks().filter(b => b.room_id === roomId);
    }
  },

  createRoomBlock: async (roomId: number, data: { from_at: string; to_at?: string | null; reason: string; confirm?: boolean }, role: StaffRole) => {
    try {
      const res = await api.post(`/admin/rooms/${roomId}/blocks`, data, getHeaders(role));
      return res.data;
    } catch {
      const list = getSimRoomBlocks();
      const newId = list.length > 0 ? Math.max(...list.map(b => b.id)) + 1 : 1;
      const item: RoomBlockItem = {
        id: newId,
        room_id: roomId,
        from_at: data.from_at,
        to_at: data.to_at || null,
        reason: data.reason,
        created_by: role,
        created_at: new Date().toISOString(),
      };
      list.push(item);
      saveSimRoomBlocks(list);

      // Cập nhật status phòng thành maintenance nếu block có hiệu lực ngay bây giờ
      const now = new Date();
      const fromAt = new Date(data.from_at);
      const toAt = data.to_at ? new Date(data.to_at) : null;
      if (fromAt <= now && (!toAt || toAt >= now)) {
        const rooms = getSimRooms();
        const rIdx = rooms.findIndex(r => r.room_id === roomId);
        if (rIdx !== -1) {
          rooms[rIdx].status = 'maintenance';
          saveSimRooms(rooms);
        }
      }
      return { success: true, block_id: newId, message: 'Đã tạo lịch bảo trì!' };
    }
  },

  deleteRoomBlock: async (roomId: number, blockId: number, role: StaffRole) => {
    try {
      const res = await api.delete(`/admin/rooms/${roomId}/blocks/${blockId}`, getHeaders(role));
      return res.data;
    } catch {
      let list = getSimRoomBlocks();
      list = list.filter(b => b.id !== blockId);
      saveSimRoomBlocks(list);

      // Kiểm tra còn block active không
      const now = new Date();
      const hasActive = list.some(b => b.room_id === roomId && new Date(b.from_at) <= now && (!b.to_at || new Date(b.to_at) >= now));
      if (!hasActive) {
        const rooms = getSimRooms();
        const rIdx = rooms.findIndex(r => r.room_id === roomId);
        if (rIdx !== -1 && rooms[rIdx].status === 'maintenance') {
          rooms[rIdx].status = 'available';
          saveSimRooms(rooms);
        }
      }
      return { success: true, message: 'Đã gỡ lịch bảo trì!' };
    }
  },

  // Bulk
  bulkAssignFeatures: async (data: { room_ids: number[]; add_feature_ids?: number[]; remove_feature_ids?: number[] }, role: StaffRole) => {
    try {
      const res = await api.post('/admin/rooms/features/bulk', data, getHeaders(role));
      return res.data;
    } catch {
      const rooms = getSimRooms();
      rooms.forEach(r => {
        if (data.room_ids.includes(r.room_id)) {
          let fIds = r.feature_ids || [];
          if (data.add_feature_ids) {
            fIds = Array.from(new Set([...fIds, ...data.add_feature_ids]));
          }
          if (data.remove_feature_ids) {
            fIds = fIds.filter(id => !data.remove_feature_ids!.includes(id));
          }
          r.feature_ids = fIds;
        }
      });
      saveSimRooms(rooms);
      return { success: true, count: data.room_ids.length, message: 'Gán đặc điểm hàng loạt thành công!' };
    }
  },

  bulkAssignGroup: async (data: { room_ids: number[]; room_group_id: number | null }, role: StaffRole) => {
    try {
      const res = await api.post('/admin/rooms/groups/bulk', data, getHeaders(role));
      return res.data;
    } catch {
      const rooms = getSimRooms();
      const groups = getSimRoomGroups();
      const grp = groups.find(g => g.id === data.room_group_id);
      rooms.forEach(r => {
        if (data.room_ids.includes(r.room_id)) {
          r.room_group_id = data.room_group_id;
          r.room_group_name = grp ? grp.name : null;
        }
      });
      saveSimRooms(rooms);
      return { success: true, count: data.room_ids.length, message: 'Gán nhóm phòng hàng loạt thành công!' };
    }
  },

  // New Batch Create Rooms
  newBatchCreateRooms: async (
    data: {
      apartment_id: number;
      default_status?: 'available' | 'maintenance';
      common_feature_ids?: number[];
      groups: Array<{
        label: string;
        roomGroupId?: number | null;
        roomTypeId: number;
        featureIds?: number[];
        note?: string;
        roomNumbers: string[];
      }>;
      dry_run?: boolean;
    },
    role: StaffRole,
  ) => {
    try {
      const url = `/admin/rooms/batch${data.dry_run ? '?dryRun=1' : ''}`;
      const res = await api.post(url, data, getHeaders(role));
      return res.data;
    } catch {
      const batchGroups = data.groups.map(g => ({
        label: g.label || 'Nhóm',
        roomGroupId: g.roomGroupId || null,
        roomTypeId: g.roomTypeId,
        featureIds: g.featureIds || [],
        note: g.note || '',
        roomNumbers: g.roomNumbers || [],
      }));

      const planResult = buildBatchPlan(batchGroups, {
        defaultStatus: data.default_status || 'available',
        commonFeatureIds: data.common_feature_ids || [],
      });

      const errors: Array<{ group: string; roomNumber: string; code: string; message: string }> = [];

      for (const pe of planResult.errors) {
        errors.push({ group: 'Cấu hình', roomNumber: '-', code: 'SYNTAX', message: pe });
      }

      for (const dup of planResult.duplicatesWithinBatch) {
        errors.push({ group: 'Nhiều nhóm', roomNumber: dup, code: 'DUPLICATE_IN_BATCH', message: `Số phòng ${dup} bị trùng giữa các nhóm.` });
      }

      const simRooms = getSimRooms().filter(r => !r.deleted_at && r.apartment_id === Number(data.apartment_id));
      const existing = new Set(simRooms.map(r => normalizeRoomNumber(r.room_number)));

      for (const item of planResult.plan) {
        if (existing.has(normalizeRoomNumber(item.roomNumber))) {
          errors.push({ group: item.label, roomNumber: item.roomNumber, code: 'DUPLICATE_EXISTING', message: `Số phòng ${item.roomNumber} đã tồn tại ở chi nhánh này.` });
        }
      }

      if (data.dry_run) {
        return {
          success: errors.length === 0,
          totalPlanned: planResult.plan.length,
          errors,
          plan: planResult.plan,
        };
      }

      if (errors.length > 0) {
        throw new Error(errors.map(e => `${e.roomNumber}: ${e.message}`).join('\n'));
      }

      // Lưu sim rooms
      const list = getSimRooms();
      const branches = getSimBranches();
      const rts = getSimRoomTypes();
      const apt = branches.find(b => b.id === Number(data.apartment_id));
      let currentMaxId = list.length > 0 ? Math.max(...list.map(r => r.room_id)) : 0;
      const createdRooms: string[] = [];
      const itemStatus = data.default_status || 'available';

      for (const item of planResult.plan) {
        currentMaxId += 1;
        const rt = rts.find(r => r.id === item.roomTypeId);
        const newRoom: RoomItem = {
          room_id: currentMaxId,
          room_number: item.roomNumber,
          floor: item.floor ?? 0,
          room_group_id: item.roomGroupId ? Number(item.roomGroupId) : null,
          note: item.note || null,
          housekeeping: 'clean',
          deleted_at: null,
          apartment_id: Number(data.apartment_id),
          apartment_name: apt?.name || `Chi nhánh #${data.apartment_id}`,
          room_type_id: item.roomTypeId,
          room_type_name: rt?.name || 'Phòng tiêu chuẩn',
          status: itemStatus,
          feature_ids: item.featureIds,
          is_hidden: false,
          created_at: new Date().toISOString(),
          is_ready_for_booking: itemStatus === 'available',
        };
        list.unshift(newRoom);
        createdRooms.push(item.roomNumber);

        if (itemStatus === 'maintenance') {
          const blocks = getSimRoomBlocks();
          const bId = blocks.length > 0 ? Math.max(...blocks.map(b => b.id)) + 1 : 1;
          blocks.push({
            id: bId,
            room_id: currentMaxId,
            from_at: new Date().toISOString(),
            to_at: null,
            reason: 'Khởi tạo bảo trì khi tạo hàng loạt',
            created_by: role,
            created_at: new Date().toISOString(),
          });
          saveSimRoomBlocks(blocks);
        }
      }

      saveSimRooms(list);
      return {
        success: true,
        createdCount: createdRooms.length,
        createdRooms,
        message: `Đã tạo thành công ${createdRooms.length} phòng mới!`,
      };
    }
  },

  // ============================================================
  // KHÁCH HÀNG (CUSTOMERS)
  // ============================================================
  createCustomer: async (data: { full_name: string; email: string; phone?: string }, role: StaffRole) => {
    const res = await api.post('/admin/customers', data, getHeaders(role));
    return res.data;
  },

  updateCustomer: async (id: number, data: any, role: StaffRole) => {
    const res = await api.put(`/admin/customers/${id}`, data, getHeaders(role));
    return res.data;
  },

  toggleHideCustomer: async (id: number, isHidden: boolean, role: StaffRole) => {
    const res = await api.post(`/admin/customers/${id}/toggle-hide`, { is_hidden: isHidden }, getHeaders(role));
    return res.data;
  },

  // 1. Quản lý Đơn (Hoàn chỉnh 4 tabs, bộ lọc, modal 4 bước, state machine)
  getBookings: async (params: {
    tab?: string;
    sub_status?: string;
    apartment_id?: number;
    booking_type?: string;
    check_in_from?: string;
    check_in_to?: string;
    room_type_id?: number;
    source?: string;
    is_waiting_info?: boolean;
    search?: string;
    page?: number;
    limit?: number;
    dateView?: string;
    dateSub?: string;
    from?: string;
    to?: string;
  }, role: StaffRole) => {
    try {
      const queryParams = new URLSearchParams();
      if (params.tab) queryParams.set('tab', params.tab);
      if (params.sub_status) queryParams.set('sub_status', params.sub_status);
      if (params.apartment_id) queryParams.set('apartment_id', String(params.apartment_id));
      if (params.booking_type) queryParams.set('booking_type', params.booking_type);
      if (params.check_in_from) queryParams.set('check_in_from', params.check_in_from);
      if (params.check_in_to) queryParams.set('check_in_to', params.check_in_to);
      if (params.room_type_id) queryParams.set('room_type_id', String(params.room_type_id));
      if (params.source) queryParams.set('source', params.source);
      if (params.is_waiting_info) queryParams.set('is_waiting_info', 'true');
      if (params.search) queryParams.set('search', params.search);
      if (params.page) queryParams.set('page', String(params.page));
      if (params.limit) queryParams.set('limit', String(params.limit));
      if (params.dateView) queryParams.set('dateView', params.dateView);
      if (params.dateSub) queryParams.set('dateSub', params.dateSub);
      if (params.from) queryParams.set('from', params.from);
      if (params.to) queryParams.set('to', params.to);

      const res = await api.get(`/admin/bookings?${queryParams.toString()}`, getHeaders(role));
      if (res.data) return res.data;
    } catch (error: any) {
      if (error?.response) {
        const message = error.response.data?.message;
        throw new Error(Array.isArray(message) ? message.join(', ') : message || 'Không tải được danh sách đơn đặt phòng.');
      }
    }

    // Simulator Store fallback
    let list = getSimBookings();
    if (params.apartment_id && params.apartment_id > 0) {
      list = list.filter(b => b.apartment_id === params.apartment_id);
    }
    const tab = params.tab || 'all';
    if (tab === 'pending_payment') list = list.filter(b => b.booking_status === 'pending_payment');
    else if (tab === 'confirmed') list = list.filter(b => b.booking_status === 'confirmed');
    else if (tab === 'checked_in') list = list.filter(b => b.booking_status === 'checked_in');
    else if (tab === 'checked_out') list = list.filter(b => b.booking_status === 'checked_out');
    else if (tab === 'cancelled') list = list.filter(b => b.booking_status === 'cancelled');
    else list = list.filter(b => b.booking_status !== 'draft');

    if (params.search) {
      const s = params.search.trim().toLowerCase();
      list = list.filter(b =>
        b.booking_code.toLowerCase().includes(s) ||
        (b.customer_name || '').toLowerCase().includes(s) ||
        (b.customer_email || '').toLowerCase().includes(s) ||
        (b.customer_phone || '').includes(s)
      );
    }
    if (params.booking_type && params.booking_type !== 'all') {
      list = list.filter(b => b.booking_type === params.booking_type);
    }
    // Lọc theo ngày (Hôm nay / Sắp tới)
    if (params.dateView && params.dateView !== 'all') {
      list = list.filter(b => matchesDateFilter(b as any, params.dateView as any, params.dateSub as any, { from: params.from, to: params.to }));
      // B2: Sắp xếp theo start_at / booked_start_time tăng dần khi filter ngày active
      list.sort((a, b) => new Date(a.booked_start_time).getTime() - new Date(b.booked_start_time).getTime());
    }
    return list as any;
  },

  getDateCounts: async (apartmentId?: number, role: StaffRole = 'admin'): Promise<{ today: number; checkin_today?: number; checkout_today?: number; upcoming: number }> => {
    try {
      const q = apartmentId ? `?apartment_id=${apartmentId}` : '';
      const res = await api.get(`/admin/bookings/date-counts${q}`, getHeaders(role));
      if (res.data && typeof res.data.today === 'number') {
        return res.data;
      }
    } catch {}

    // Simulator Store fallback
    const list = getSimBookings();
    return computeDateCounts(list, apartmentId);
  },

  getBookingDetail: async (id: number, role: StaffRole) => {
    try {
      const res = await api.get(`/admin/bookings/${id}`, getHeaders(role));
      return res.data;
    } catch (error: any) {
      if (error?.response) {
        const message = error.response.data?.message;
        throw new Error(Array.isArray(message) ? message.join(', ') : message || 'Không tải được chi tiết đơn.');
      }
      // Chỉ dùng dữ liệu giả lập khi mất kết nối; tuyệt đối không trả list[0]
      // vì sẽ khiến đơn cũ hiển thị nhầm thông tin của đơn khác.
      const list = getSimBookings();
      return list.find(b => b.id === id) || null;
    }
  },

  calculateQuote: async (body: {
    apartment_id: number;
    room_type_id: number;
    check_in: string;
    check_out: string;
    adults: number;
    children: number;
    num_rooms?: number;
    booking_type?: string;
  }, role: StaffRole) => {
    try {
      const res = await api.post('/admin/bookings/calculate-quote', body, getHeaders(role));
      return res.data;
    } catch {
      // Tính giá offline
      const rts = getSimRoomTypes();
      const rt = rts.find(r => r.id === body.room_type_id) || rts[0];
      const basePrice = rt?.base_price || 850000;
      const numRooms = body.num_rooms || 1;
      const type = (body.booking_type || 'extended') as 'overnight' | 'daily' | 'extended';
      const multiplier = getPriceMultiplier(type);
      const checkIn = new Date(body.check_in);
      const checkOut = new Date(body.check_out);
      const nights = Math.max(1, Math.ceil((checkOut.getTime() - checkIn.getTime()) / 86400000));
      const totalAmount = Math.round(basePrice * multiplier * numRooms * nights);
      const cfg = getStayTimes(type);
      return {
        base_price: basePrice,
        price_multiplier: multiplier,
        num_rooms: numRooms,
        nights,
        total_amount: totalAmount,
        stay_config: cfg,
        room_type_name: rt?.name || 'Loại phòng',
        max_occupancy: rt?.max_occupancy || 2,
      };
    }
  },

  previewBookingVoucher: async (code: string, orderValue: number, role: StaffRole) => {
    const res = await api.post(
      '/admin/bookings/voucher-preview',
      { code, order_value: orderValue },
      getHeaders(role),
    );
    return res.data as {
      voucher_id: number;
      code: string;
      title: string;
      discount_amount: number;
      final_price: number;
      order_value: number;
    };
  },

  manualHoldBooking: async (body: any, role: StaffRole) => {
    try {
      const res = await api.post('/admin/bookings/manual-hold', body, getHeaders(role));
      return res.data;
    } catch (error: any) {
      // Backend trả lỗi nghiệp vụ (400/409/500): báo lỗi thật, KHÔNG giả lập
      // thành công để tránh tạo đơn "ma" trong simulator.
      if (error?.response) {
        const message = error.response.data?.message;
        throw new Error(Array.isArray(message) ? message.join(', ') : message || 'Không thể tạo đơn tại quầy.');
      }
      // Tạo booking mới trong Simulator Store (chỉ khi mất kết nối backend)
      const list = getSimBookings();
      const newId = list.length > 0 ? Math.max(...list.map(b => b.id)) + 1 : 701;
      const code = genBookingCode();
      const type = (body.booking_type || 'extended') as 'overnight' | 'daily' | 'extended';
      const cfg = getStayTimes(type);
      const multiplier = getPriceMultiplier(type);
      const rts = getSimRoomTypes();
      const rt = rts.find(r => r.id === Number(body.room_type_id)) || rts[0];
      const numRooms = body.num_rooms || 1;
      const checkInDate = body.check_in || new Date().toISOString().slice(0, 10);
      const checkOutDate = body.check_out || new Date(Date.now() + 86400000).toISOString().slice(0, 10);
      const nights = Math.max(1, Math.ceil((new Date(checkOutDate).getTime() - new Date(checkInDate).getTime()) / 86400000));
      const totalAmount = Math.round((rt?.base_price || 850000) * multiplier * numRooms * nights);

      // Kiểm tra giờ check-in đã đến chưa
      const checkInHasArrived = isCheckInTimeReached(`${checkInDate}T00:00:00`, cfg.checkIn);
      const bookingStatus = checkInHasArrived ? 'checked_in' : 'confirmed';

      const newBooking: SimBookingItem = {
        id: newId,
        booking_code: code,
        booking_type: type,
        booking_status: bookingStatus as any,
        booked_start_time: `${checkInDate} ${cfg.checkIn}:00`,
        booked_end_time: `${checkOutDate} ${cfg.checkOut}:00`,
        check_in_actual: checkInHasArrived ? new Date().toISOString() : undefined,
        adults: body.adults || 1,
        children: body.children || 0,
        source: 'admin',
        total_amount: totalAmount,
        paid_amount: body.paid_amount || 0,
        customer_name: body.guest_name || '',
        customer_email: body.guest_email || '',
        customer_phone: body.guest_phone || '',
        customer_cccd: body.guest_cccd || '',
        verification_status: 'pending',
        created_at: new Date().toISOString(),
        rooms: Array.from({ length: numRooms }, (_, i) => ({
          booking_room_id: newId * 10 + i,
          room_types_id: rt?.id || 1,
          room_id: body.room_ids?.[i] || null,
          room_type_name: rt?.name || 'Loại phòng',
          room_number: null,
          base_price: rt?.base_price || 850000,
        })),
        guests: body.guest_name ? [{
          id: newId * 10,
          name: body.guest_name,
          guest_type: 'adult',
          is_booker: true,
          is_staying: true,
          doc_type: 'cccd',
          doc_number: body.guest_cccd || '',
          doc_number_masked: body.guest_cccd ? `${body.guest_cccd.slice(0, 4)}****${body.guest_cccd.slice(-3)}` : '',
          status: 'confirmed',
        }] : [],
        transactions: [],
      };
      list.unshift(newBooking);
      saveSimBookings(list);
      return { success: true, id: newId, booking_code: code, booking_status: bookingStatus, total_amount: totalAmount };
    }
  },

  recordCounterPayment: async (id: number, body: { amount: number; payment_method: string; note?: string; room_ids?: number[] }, role: StaffRole) => {
    try {
      const res = await api.post(`/admin/bookings/${id}/record-payment`, body, getHeaders(role));
      return res.data;
    } catch (error: any) {
      if (error?.response) {
        const message = error.response.data?.message;
        throw new Error(Array.isArray(message) ? message.join(', ') : message || 'Không thể ghi nhận thanh toán.');
      }
      const list = getSimBookings();
      const idx = list.findIndex(b => b.id === id);
      if (idx !== -1) {
        const booking = list[idx];
        const type = booking.booking_type;
        const cfg = getStayTimes(type);
        const checkInDate = booking.booked_start_time.slice(0, 10);
        const checkInHasArrived = isCheckInTimeReached(`${checkInDate}T00:00:00`, cfg.checkIn);

        list[idx].paid_amount = body.amount;
        list[idx].booking_status = checkInHasArrived ? 'checked_in' : 'confirmed';
        if (checkInHasArrived) list[idx].check_in_actual = new Date().toISOString();
        list[idx].transactions = [...(list[idx].transactions || []), {
          id: Date.now(),
          type: 'payment',
          amount: body.amount,
          created_at: new Date().toISOString(),
          note: body.note,
        }];

        // Gán room_id cụ thể nếu có
        if (body.room_ids && list[idx].rooms) {
          const rooms = getSimRooms();
          list[idx].rooms = list[idx].rooms!.map((r, i) => {
            const roomId = body.room_ids![i];
            const room = rooms.find(rm => rm.room_id === roomId);
            const roomIdx = rooms.findIndex(rm => rm.room_id === roomId);
            if (room && roomIdx !== -1) {
              rooms[roomIdx].status = checkInHasArrived ? 'occupied' : 'available';
              saveSimRooms(rooms);
            }
            return { ...r, room_id: roomId || null, room_number: room?.room_number || null, concrete_room_status: checkInHasArrived ? 'occupied' : 'available' };
          });
        }
        saveSimBookings(list);
      }
      return { success: true, message: 'Đã ghi nhận thanh toán thành công!' };
    }
  },

  fillGuestInfo: async (id: number, guests: any[], role: StaffRole) => {
    try {
      const res = await api.post(`/admin/bookings/${id}/fill-guests`, { guests }, getHeaders(role));
      return res.data;
    } catch {
      const list = getSimBookings();
      const idx = list.findIndex(b => b.id === id);
      if (idx !== -1) {
        list[idx].guests = guests;
        saveSimBookings(list);
      }
      return { success: true, message: 'Đã cập nhật thông tin khách!' };
    }
  },

  updateBookingGuests: async (id: number, guests: any[], role: StaffRole) => {
    try {
      const res = await api.put(`/admin/bookings/${id}/guests`, { guests }, getHeaders(role));
      return res.data;
    } catch (error: any) {
      if (error?.response) {
        const message = error.response.data?.message;
        throw new Error(Array.isArray(message) ? message.join(', ') : message || 'Không thể cập nhật danh sách khách.');
      }
      throw error;
    }
  },

  editBooking: async (id: number, body: any, role: StaffRole) => {
    try {
      const res = await api.put(`/admin/bookings/${id}`, body, getHeaders(role));
      return res.data;
    } catch {
      const list = getSimBookings();
      const idx = list.findIndex(b => b.id === id);
      if (idx !== -1) {
        list[idx] = { ...list[idx], ...body };
        saveSimBookings(list);
      }
      return { success: true, message: 'Đã cập nhật đơn thành công!' };
    }
  },

  cancelBooking: async (id: number, reason: string, role: StaffRole) => {
    try {
      const res = await api.post(`/admin/bookings/${id}/cancel`, { reason }, getHeaders(role));
      return res.data;
    } catch {
      const list = getSimBookings();
      const idx = list.findIndex(b => b.id === id);
      if (idx !== -1) {
        // Trả phòng về available nếu đang occupied
        if (list[idx].rooms) {
          const rooms = getSimRooms();
          list[idx].rooms!.forEach(r => {
            if (r.room_id) {
              const rIdx = rooms.findIndex(rm => rm.room_id === r.room_id);
              if (rIdx !== -1 && rooms[rIdx].status === 'occupied') {
                rooms[rIdx].status = 'cleaning';
              }
            }
          });
          saveSimRooms(rooms);
        }
        list[idx].booking_status = 'cancelled';
        list[idx].cancel_reason = reason;
        list[idx].cancelled_at = new Date().toISOString();
        saveSimBookings(list);
      }
      return { success: true, message: 'Đã hủy đơn thành công!' };
    }
  },

  cancelUnpaidBooking: async (id: number, reason: string, role: StaffRole) => {
    try {
      const res = await api.post(`/admin/bookings/${id}/cancel-unpaid`, { reason }, getHeaders(role));
      return res.data;
    } catch {
      const list = getSimBookings();
      const idx = list.findIndex(b => b.id === id);
      if (idx !== -1) {
        list[idx].booking_status = 'cancelled';
        list[idx].cancel_reason = reason;
        list[idx].cancelled_at = new Date().toISOString();
        saveSimBookings(list);
      }
      return { success: true, message: 'Đã hủy giữ chỗ thành công!' };
    }
  },

  extendHoldTime: async (id: number, role: StaffRole) => {
    try {
      const res = await api.post(`/admin/bookings/${id}/extend-hold`, {}, getHeaders(role));
      return res.data;
    } catch {
      const list = getSimBookings();
      const idx = list.findIndex(b => b.id === id);
      if (idx !== -1) {
        const currentExpiry = list[idx].hold_expires_at ? new Date(list[idx].hold_expires_at!) : new Date();
        const newExpiry = new Date(currentExpiry.getTime() + 15 * 60 * 1000);
        list[idx].hold_expires_at = newExpiry.toISOString();
        list[idx].hold_remaining_seconds = Math.floor((newExpiry.getTime() - Date.now()) / 1000);
        list[idx].is_hold_expired = false;
        saveSimBookings(list);
      }
      return { success: true, message: 'Đã gia hạn giữ chỗ thêm 15 phút!' };
    }
  },

  toggleGuestBirthCert: async (bookingId: number, guestId: number, verified: boolean, role: StaffRole) => {
    try {
      const res = await api.put(
        `/admin/bookings/${bookingId}/guests/${guestId}/birth-cert`,
        { verified },
        getHeaders(role),
      );
      return res.data;
    } catch (error: any) {
      if (error?.response) {
        const message = error.response.data?.message;
        throw new Error(Array.isArray(message) ? message.join(', ') : message || 'Không thể cập nhật trạng thái giấy khai sinh.');
      }
      return { success: true, guest_id: guestId, birth_cert_verified: verified };
    }
  },

  checkInBooking: async (id: number, role: StaffRole) => {
    try {
      const res = await api.post(`/admin/bookings/${id}/check-in`, {}, getHeaders(role));
      return res.data;
    } catch (error: any) {
      if (error?.response) {
        const data = error.response.data || {};
        const err: any = new Error(Array.isArray(data.message) ? data.message.join(', ') : data.message || 'Không thể Check-in.');
        err.guest_errors = data.guest_errors || [];
        err.response = error.response;
        throw err;
      }
      const list = getSimBookings();
      const idx = list.findIndex(b => b.id === id);
      if (idx !== -1) {
        const guests: any[] = (list[idx] as any).guests || [];
        const guestErrors: Array<{ guest_id: number; index: number; name: string; message: string }> = [];
        const docInputs: Array<{ index: number; name: string; docNumber?: string | null; age?: number | null }> = [];
        guests.forEach((g, gi) => {
          const name = String(g.full_name || '').trim() || `Khách #${gi + 1}`;
          const age = g.age_at_checkin ?? calculateAgeAtCheckIn(g.date_of_birth, list[idx].booked_start_time);
          if (!String(g.full_name || '').trim()) guestErrors.push({ guest_id: g.id || gi, index: gi + 1, name, message: `${name}: Thiếu họ tên.` });
          if (!g.date_of_birth) guestErrors.push({ guest_id: g.id || gi, index: gi + 1, name, message: `${name}: Thiếu ngày sinh.` });
          if (!(age !== null && age < 15 && g.birth_cert_verified)) {
            docInputs.push({ index: gi, name, docNumber: g.doc_number, age });
          }
        });
        for (const de of validateGuestDocumentsUnique(docInputs, true)) {
          guestErrors.push({ guest_id: guests[de.index]?.id || de.index, index: de.index + 1, name: `Khách #${de.index + 1}`, message: de.message });
        }
        if (guestErrors.length > 0) {
          const err: any = new Error(guestErrors.map(e => e.message).join(' | '));
          err.guest_errors = guestErrors;
          throw err;
        }
        list[idx].booking_status = 'checked_in';
        list[idx].check_in_actual = new Date().toISOString();
        // Phòng → occupied
        const rooms = getSimRooms();
        list[idx].rooms?.forEach(r => {
          if (r.room_id) {
            const rIdx = rooms.findIndex(rm => rm.room_id === r.room_id);
            if (rIdx !== -1) rooms[rIdx].status = 'occupied';
          }
        });
        saveSimRooms(rooms);
        saveSimBookings(list);
      }
      return { success: true, message: 'Đã check-in thành công!' };
    }
  },

  checkOutBooking: async (
    id: number,
    role: StaffRole,
    payload?: { compensation_amount?: number; compensation_reason?: string; payment_method?: 'counter_cash' | 'bank_transfer' | 'wallet' },
  ) => {
    try {
      const res = await api.post(`/admin/bookings/${id}/check-out`, payload || {}, getHeaders(role));
      return res.data;
    } catch (error: any) {
      if (error?.response) {
        const message = error.response.data?.message;
        throw new Error(Array.isArray(message) ? message.join(', ') : message || 'Không thể thực hiện check-out.');
      }
      const list = getSimBookings();
      const idx = list.findIndex(b => b.id === id);
      if (idx !== -1) {
        list[idx].booking_status = 'checked_out';
        list[idx].check_out_actual = new Date().toISOString();
        // Phòng → cleaning
        const rooms = getSimRooms();
        list[idx].rooms?.forEach(r => {
          if (r.room_id) {
            const rIdx = rooms.findIndex(rm => rm.room_id === r.room_id);
            if (rIdx !== -1) rooms[rIdx].status = 'cleaning';
          }
        });
        saveSimRooms(rooms);
        saveSimBookings(list);
      }
      return { success: true, message: 'Đã check-out thành công!' };
    }
  },

  cancelPaidBookingAndRefund: async (id: number, refundAmount: number, reason: string, role: StaffRole) => {
    try {
      const res = await api.post(`/admin/bookings/${id}/cancel-paid-refund`, { refund_amount: refundAmount, reason }, getHeaders(role));
      return res.data;
    } catch {
      const list = getSimBookings();
      const idx = list.findIndex(b => b.id === id);
      if (idx !== -1) {
        list[idx].booking_status = 'cancelled';
        list[idx].cancel_reason = reason;
        list[idx].cancelled_at = new Date().toISOString();
        list[idx].refund_amount = refundAmount;
        list[idx].transactions = [...(list[idx].transactions || []), {
          id: Date.now(),
          type: 'refund',
          amount: refundAmount,
          created_at: new Date().toISOString(),
          note: reason,
        }];
        saveSimBookings(list);
      }
      return { success: true, message: `Đã ghi nhận hoàn tiền ${refundAmount.toLocaleString('vi-VN')}đ!` };
    }
  },

  getBookingGuestSignedDocUrl: async (bookingId: number, guestId: number, side: 'front' | 'back', role: StaffRole) => {
    try {
      const res = await api.get(`/admin/bookings/${bookingId}/guests/${guestId}/doc-image?side=${side}`, getHeaders(role));
      return res.data;
    } catch {
      return { signed_url: `https://images.unsplash.com/photo-1544717305-2782549b5136?auto=format&fit=crop&w=600&q=80&_mock=${guestId}_${side}` };
    }
  },

  getRealtimeAlerts: async (role: StaffRole) => {
    try {
      const res = await api.get('/admin/bookings/realtime-alerts', getHeaders(role));
      return res.data;
    } catch {
      return { new_pending_bookings: [], near_expiry_holds: [] };
    }
  },

  // 2. Gán phòng & Bảo trì
  setRoomMaintenance: async (
    roomId: number,
    role: StaffRole,
    enabled: boolean = true,
    reason?: string,
  ) => {
    const res = await api.put(
      `/admin/rooms/${roomId}/maintenance`,
      { enabled, reason },
      getHeaders(role),
    );
    return res.data;
  },

  getEmergencyAlerts: async (role: StaffRole) => {
    try {
      const res = await api.get('/admin/rooms/emergency-alerts', getHeaders(role));
      return res.data;
    } catch {
      return mockAlerts;
    }
  },

  dismissEmergencyAlert: async (alertId: string, role: StaffRole) => {
    const res = await api.post(`/admin/rooms/emergency-alerts/${alertId}/dismiss`, {}, getHeaders(role));
    return res.data;
  },

  // 3. Duyệt giấy tờ
  getVerificationQueue: async (role: StaffRole) => {
    try {
      const res = await api.get('/admin/verification/queue', getHeaders(role));
      return res.data;
    } catch {
      return mockVerificationQueue;
    }
  },

  reviewGuestDocument: async (data: any, role: StaffRole) => {
    const res = await api.post('/admin/verification/review', data, getHeaders(role));
    return res.data;
  },

  getUnmaskedGuestDoc: async (guestId: number, role: StaffRole) => {
    try {
      const res = await api.get(`/admin/verification/guest/${guestId}/unmasked`, getHeaders(role));
      return res.data;
    } catch {
      return { id: guestId, doc_number: '079198004561' };
    }
  },

  getSignedDocUrl: async (guestId: number, type: 'front' | 'back', rawUrl: string, role: StaffRole) => {
    try {
      const res = await api.get(`/admin/verification/guest/${guestId}/signed-doc-url?type=${type}&url=${encodeURIComponent(rawUrl)}`, getHeaders(role));
      return res.data.signed_url;
    } catch {
      return `${rawUrl}?signed_token=mock_sec_${Date.now()}&expires=${Date.now() + 300000}`;
    }
  },

  // 4. Vòng đời dữ liệu
  getRetentionDashboard: async (role: StaffRole) => {
    try {
      const res = await api.get('/admin/retention/dashboard', getHeaders(role));
      return res.data;
    } catch {
      return mockRetentionStats;
    }
  },

  runPhotoCleanupJob: async (role: StaffRole) => {
    const res = await api.post('/admin/retention/run-photo-cleanup', {}, getHeaders(role));
    return res.data;
  },

  runAnonymizationJob: async (role: StaffRole) => {
    const res = await api.post('/admin/retention/run-anonymization', {}, getHeaders(role));
    return res.data;
  },

  updateRetentionConfig: async (config: any, role: StaffRole) => {
    const res = await api.put('/admin/retention/config', config, getHeaders(role));
    return res.data;
  },

  // 5. Khách hàng
  getCustomers: async (search: string, status: string, role: StaffRole, page = 1, limit = 100) => {
    const res = await api.get('/admin/customers', {
      ...getHeaders(role),
      params: { search: search || undefined, status: status || 'all', page, limit },
    });
    return res.data;
  },

  getCustomerHistory: async (id: number, role: StaffRole) => {
    const res = await api.get(`/admin/customers/${id}/history`, getHeaders(role));
    return res.data;
  },

  toggleBlockCustomer: async (id: number, block: boolean, reason: string, role: StaffRole) => {
    const res = await api.put(`/admin/customers/${id}/block`, { block, reason }, getHeaders(role));
    return res.data;
  },

  mergeAccounts: async (masterId: number, duplicateId: number, role: StaffRole) => {
    const res = await api.post('/admin/customers/merge', { master_id: masterId, duplicate_id: duplicateId }, getHeaders(role));
    return res.data;
  },

  resendActivationInvite: async (id: number, role: StaffRole) => {
    const res = await api.post(`/admin/customers/${id}/resend-invite`, {}, getHeaders(role));
    return res.data;
  },

  // 6. Mã khóa
  getLockPins: async (status: string, search: string, role: StaffRole) => {
    const res = await api.get(`/admin/locks/pins?status=${status || ''}&search=${encodeURIComponent(search || '')}`, getHeaders(role));
    return res.data;
  },

  issueOrRegeneratePin: async (bookingId: number, lockId: number, role: StaffRole) => {
    const res = await api.post('/admin/locks/pins/issue', { booking_id: bookingId, lock_id: lockId }, getHeaders(role));
    return res.data;
  },

  revokePin: async (bookingId: number, reason: string, role: StaffRole) => {
    const res = await api.post('/admin/locks/pins/revoke', { booking_id: bookingId, reason }, getHeaders(role));
    return res.data;
  },

  resendPinEmail: async (bookingId: number, role: StaffRole) => {
    const res = await api.post('/admin/locks/pins/resend-email', { booking_id: bookingId }, getHeaders(role));
    return res.data;
  },

  // 7. Danh mục & Staff & Audit Logs
  getRoomTypes: async (role: StaffRole) => {
    try {
      const res = await api.get('/admin/catalog/room-types', getHeaders(role));
      return res.data;
    } catch {
      return mockRoomTypes;
    }
  },

  saveRoomType: async (data: any, role: StaffRole) => {
    const res = await api.post('/admin/catalog/room-types', data, getHeaders(role));
    return res.data;
  },

  getPrices: async (role: StaffRole) => {
    try {
      const res = await api.get('/admin/catalog/prices', getHeaders(role));
      return res.data;
    } catch {
      return mockPrices;
    }
  },

  savePrice: async (data: any, role: StaffRole) => {
    const res = await api.post('/admin/catalog/prices', data, getHeaders(role));
    return res.data;
  },

  getExtraFees: async (role: StaffRole) => {
    try {
      const res = await api.get('/admin/catalog/extra-fees', getHeaders(role));
      return res.data;
    } catch {
      return mockExtraFees;
    }
  },

  saveExtraFee: async (data: any, role: StaffRole) => {
    const res = await api.post('/admin/catalog/extra-fees', data, getHeaders(role));
    return res.data;
  },

  getVouchers: async (role: StaffRole) => {
    try {
      const res = await api.get('/admin/catalog/vouchers', getHeaders(role));
      return res.data;
    } catch {
      return mockVouchers;
    }
  },

  saveVoucher: async (data: any, role: StaffRole) => {
    const res = await api.post('/admin/catalog/vouchers', data, getHeaders(role));
    return res.data;
  },

  getServices: async (role: StaffRole) => {
    try {
      const res = await api.get('/admin/catalog/services', getHeaders(role));
      return res.data;
    } catch {
      return mockServices;
    }
  },

  saveService: async (data: any, role: StaffRole) => {
    const res = await api.post('/admin/catalog/services', data, getHeaders(role));
    return res.data;
  },

  getReviews: async (params: { apartment_id?: number; rating?: number; search?: string; include_hidden?: boolean }, role: StaffRole) => {
    const q = new URLSearchParams();
    if (params.apartment_id && params.apartment_id > 0) q.set('apartment_id', String(params.apartment_id));
    if (params.rating && params.rating > 0) q.set('rating', String(params.rating));
    if (params.search?.trim()) q.set('search', params.search.trim());
    if (params.include_hidden) q.set('include_hidden', 'true');
    const res = await api.get(`/admin/reviews?${q.toString()}`, getHeaders(role));
    return res.data;
  },

  replyReview: async (id: number, staffReply: string, role: StaffRole) => {
    const res = await api.put(`/admin/reviews/${id}/reply`, { staff_reply: staffReply }, getHeaders(role));
    return res.data;
  },

  toggleReviewVisibility: async (id: number, isHidden: boolean, role: StaffRole) => {
    const res = await api.put(`/admin/reviews/${id}/visibility`, { is_hidden: isHidden }, getHeaders(role));
    return res.data;
  },

  getStaffList: async (role: StaffRole) => {
    try {
      const res = await api.get('/admin/staff', getHeaders(role));
      return res.data;
    } catch {
      return mockStaff;
    }
  },

  updateStaff: async (id: number, data: any, role: StaffRole) => {
    const res = await api.put(`/admin/staff/${id}`, data, getHeaders(role));
    return res.data;
  },

  getAuditLogs: async (filters: any, role: StaffRole) => {
    try {
      const params = new URLSearchParams(filters).toString();
      const res = await api.get(`/admin/audit-logs?${params}`, getHeaders(role));
      return res.data;
    } catch {
      return mockAuditLogs;
    }
  },
};

// ============================================================
// DỮ LIỆU GIẢ LẬP FALLBACK KHI SERVER CHƯA BẬT
// ============================================================
const getMockBookings = (tab: string, role: StaffRole): AdminBookingItem[] => {
  const mask = (num: string) => role === 'admin' ? num : `${num.substring(0, 4)}****${num.substring(num.length - 3)}`;

  if (tab === 'pending_payment') {
    return [
      {
        id: 101,
        booking_code: 'BK-202611-101',
        booking_type: 'overnight',
        booking_status: 'pending_payment',
        booked_start_time: '2026-11-20 14:00:00',
        booked_end_time: '2026-11-21 12:00:00',
        hold_expires_at: new Date(Date.now() + 18 * 60 * 1000).toISOString(),
        hold_remaining_seconds: 18 * 60,
        is_hold_expired: false,
        adults: 2,
        children: 1,
        customer_name: 'Nguyễn Nhật Huy',
        customer_email: 'huy.nguyen@example.com',
        customer_phone: '0901234567',
        verification_status: 'pending',
        created_at: new Date().toISOString(),
        rooms: [
          {
            booking_room_id: 1,
            room_types_id: 1,
            room_id: null, // CHƯA THANH TOÁN THÌ ROOM_ID = NULL
            room_type_name: 'Sunset Penthouse & Jacuzzi 270°',
            room_number: null,
            base_price: 1890000,
          },
        ],
        guests: [
          {
            id: 1,
            name: 'Nguyễn Nhật Huy',
            date_of_birth: '1995-08-20',
            guest_type: 'adult',
            is_booker: true,
            is_staying: true,
            doc_type: 'cccd',
            doc_number: mask('079195001234'),
            doc_number_masked: '0791****234',
            status: 'confirmed',
          },
          {
            id: 2,
            name: 'Trần Thị Mai',
            date_of_birth: '1998-03-15',
            guest_type: 'adult',
            is_booker: false,
            is_staying: true,
            doc_type: 'cccd',
            doc_number: mask('079198008899'),
            doc_number_masked: '0791****899',
            status: 'confirmed',
          },
          {
            id: 3,
            name: 'Nguyễn Minh Khang',
            date_of_birth: '2019-06-10',
            guest_type: 'child',
            is_booker: false,
            is_staying: true,
            doc_type: 'birth_cert',
            doc_number: mask('KS123456'),
            doc_number_masked: 'KS12****456',
            status: 'manual_child',
          },
        ],
      },
    ];
  }

  return [
    {
      id: 202,
      booking_code: 'BK-202611-202',
      booking_type: 'daily',
      booking_status: 'confirmed',
      booked_start_time: '2026-11-22 14:00:00',
      booked_end_time: '2026-11-24 12:00:00',
      adults: 2,
      children: 0,
      customer_name: 'Lê Hoàng Nam',
      customer_email: 'nam.le@example.com',
      customer_phone: '0912345678',
      verification_status: 'passed',
      created_at: new Date(Date.now() - 3600000).toISOString(),
      rooms: [
        {
          booking_room_id: 2,
          room_types_id: 2,
          room_id: 3,
          room_type_name: 'Sea View Balcony Room',
          room_number: 'P203',
          base_price: 850000,
          concrete_room_status: 'available',
        },
      ],
      guests: [
        {
          id: 4,
          name: 'Lê Hoàng Nam',
          doc_type: 'cccd',
          doc_number: mask('034200001234'),
          doc_number_masked: '0342****234',
          status: 'confirmed',
          guest_type: 'adult',
          is_booker: true,
          is_staying: true,
        },
      ],
    },
  ];
};

const getMockBookingDetail = (id: number, role: StaffRole) => {
  const bookings = getMockBookings('pending_payment', role);
  return bookings[0] || bookings;
};

const mockAlerts: EmergencyAlertItem[] = [
  {
    id: 'ALERT-01',
    booking_id: 202,
    booking_code: 'BK-202611-202',
    room_types_id: 2,
    previous_room_id: 3,
    reason: 'Phòng P203 bảo trì đột xuất, hệ thống đã cố gắng gán lại nhưng loại phòng Sea View Balcony Room đã hết sạch phòng trống.',
    created_at: new Date().toISOString(),
    severity: 'URGENT',
  },
];

const mockVerificationQueue: VerificationQueueItem[] = [
  {
    guest_id: 10,
    name: 'Phạm Quỳnh Anh',
    date_of_birth: '1992-11-04',
    doc_type: 'cccd',
    doc_number: '079192004561',
    doc_image_front: 'https://images.unsplash.com/photo-1544717305-2782549b5136?auto=format&fit=crop&w=600&q=80',
    ocr_confidence: 62,
    guest_doc_status: 'ocr_low_confidence',
    booking_id: 301,
    booking_code: 'BK-202611-301',
    verification_status: 'manual_review',
    booked_start_time: '2026-11-25 14:00:00',
    booked_end_time: '2026-11-26 12:00:00',
    created_at: new Date().toISOString(),
  },
];

const mockCustomers: AdminCustomerItem[] = [
  {
    id: 1,
    full_name: 'Nguyễn Nhật Huy',
    email: 'huy.nguyen@example.com',
    phone: '0901234567',
    is_blocked: 0,
    account_type: 'REGISTERED',
    created_at: '2026-10-01 10:00:00',
    total_bookings_count: 3,
  },
  {
    id: 2,
    full_name: 'Khách vãng lai Đặt phòng',
    email: 'guest.order@example.com',
    phone: '0988776655',
    is_blocked: 0,
    account_type: 'GUEST_UNACTIVATED',
    created_at: '2026-11-02 15:30:00',
    total_bookings_count: 1,
  },
];

const mockLockPins: AdminLockPinItem[] = [
  {
    id: 1,
    booking_id: 202,
    lock_id: 1,
    pin: '849201',
    lock_pin_start_time: '2026-11-22 14:00:00',
    lock_pin_end_time: '2026-11-24 12:00:00',
    pin_status: 'sent',
    booking_code: 'BK-202611-202',
    booking_status: 'confirmed',
    verification_status: 'passed',
    customer_name: 'Lê Hoàng Nam',
    customer_email: 'nam.le@example.com',
    room_number: 'P203',
    lock_name: 'Smart Lock P203',
  },
];

const mockRetentionStats: RetentionStatsResponse = {
  stats: {
    deleted_photos_count: 34,
    pending_photo_deletions_count: 3,
    anonymized_guests_count: 18,
    upcoming_anonymization_count: 2,
    retention_config: {
      photoDeleteGraceDaysAfterCheckout: 0,
      dataAnonymizeMonthsAfterCheckout: 36,
    },
  },
  execution_logs: [
    {
      id: 'JOB-01',
      job_type: 'PHOTO_CLEANUP',
      executed_at: '2026-11-03 14:00:00',
      records_processed: 2,
      status: 'SUCCESS',
      details: 'Đã xóa an toàn ảnh CCCD của các đơn đã check-out.',
    },
    {
      id: 'JOB-02',
      job_type: 'ANONYMIZATION',
      executed_at: '2026-11-03 02:00:00',
      records_processed: 0,
      status: 'SUCCESS',
      details: 'Không có bản ghi nào quá 36 tháng cần ẩn danh hôm nay.',
    },
  ],
};

const mockRoomTypes = [
  { id: 1, name: 'Sunset Penthouse & Jacuzzi 270°', max_occupancy: 3, base_price: 1890000, bed_config: '1 Queen Bed + Sofa Bed' },
  { id: 2, name: 'Sea View Balcony Room', max_occupancy: 2, base_price: 850000, bed_config: '1 King/Queen' },
  { id: 3, name: 'The Cotton Cloud Suite', max_occupancy: 2, base_price: 920000, bed_config: '1 Giường King' },
  { id: 4, name: 'The Family Attic & Terrace', max_occupancy: 6, base_price: 1250000, bed_config: '2 Phòng ngủ' },
];

const mockPrices = [
  { id: 1, price_type: 'base', amount: 850000, price_modifier_type: 'fixed', valid_from: '2026-01-01', valid_to: '2026-12-31', is_active: 1 },
];

const mockExtraFees = [
  { extra_fee_id: 1, name: 'Phụ thu cuối tuần (T6, T7)', type: 'weekend', percent: 15, status: 'active', days_of_week: '5,6' },
  { extra_fee_id: 2, name: 'Phụ thu ngày lễ', type: 'holiday', percent: 25, status: 'active', days_of_week: 'all' },
];

const mockVouchers = [
  { id: 1, code: 'BONGGON15', title: 'Giảm 15% khi đặt từ 2 đêm', discount_type: 'percentage', discount_value: 15, min_order_value: 1000000, is_active: 1 },
];

const mockServices = [
  { services_id: 1, name: 'BBQ sân vườn cao cấp', price: 250000, description: 'Bao gồm bếp nướng, than và dụng cụ BBQ', is_active: 1 },
  { services_id: 2, name: 'Trang trí phòng trăng mật lãng mạn', price: 400000, description: 'Hoa hồng, nến thơm và rượu vang', is_active: 1 },
];

const mockStaff = [
  { staff_id: 1, full_name: 'Quản trị viên Hệ thống (Admin)', email: 'admin@homestay.com', phone: '0909999001', role_id: 1, role_name: 'admin', is_blocked: 0 },
  { staff_id: 2, full_name: 'Quản lý Vận hành (Manager)', email: 'manager@homestay.com', phone: '0909999002', role_id: 2, role_name: 'manager', is_blocked: 0 },
];

const mockAuditLogs: AuditLogItem[] = [
  {
    id: 1,
    actor: 'admin@homestay.com',
    action: 'ADMIN_CANCEL_PAID_AND_REFUND',
    entity_type: 'BOOKINGS',
    entity_id: '105',
    old_value: '{"status":"confirmed"}',
    new_value: '{"status":"cancelled","refund_amount":1700000,"reason":"Khách đổi lịch khẩn cấp"}',
    created_at: '2026-11-03 14:15:20',
  },
  {
    id: 2,
    actor: 'manager@homestay.com',
    action: 'APPROVE_DOCUMENT',
    entity_type: 'BOOKINGS',
    entity_id: '301',
    new_value: '{"decision":"passed"}',
    created_at: '2026-11-03 14:20:00',
  },
  {
    id: 3,
    actor: 'manager@homestay.com',
    action: 'VIEW_UNMASKED_DOC_NUMBER',
    entity_type: 'booking_guests',
    entity_id: '10',
    new_value: '{"masked":"0791****561"}',
    created_at: '2026-11-03 14:19:30',
  },
];

// ============================================================
// MOCK DATA – CHI NHÁNH, LOẠI PHÒNG, PHÒNG
// ============================================================
const mockBranches: BranchItem[] = [
  {
    id: 1,
    name: 'Chi nhánh 1 – Triền Núi Nhỏ',
    address: 'Đường Hải Đăng, Phường 2, TP. Vũng Tàu',
    hotline: '0903123456',
    status: 'active',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-10-01T00:00:00Z',
    total_rooms: 8,
    available_rooms: 6,
    maintenance_rooms: 1,
    hidden_rooms: 1,
    active_future_bookings: 3,
  },
  {
    id: 2,
    name: 'Chi nhánh 2 – Bãi Trước / Núi Lớn',
    address: 'Đường Vi Ba, Phường 1, TP. Vũng Tàu',
    hotline: '0903789123',
    status: 'active',
    created_at: '2026-01-15T00:00:00Z',
    updated_at: '2026-10-10T00:00:00Z',
    total_rooms: 6,
    available_rooms: 5,
    maintenance_rooms: 0,
    hidden_rooms: 1,
    active_future_bookings: 2,
  },
];

const mockAdminRoomTypes: RoomTypeItem[] = [
  {
    id: 1,
    name: 'Sunset Penthouse & Jacuzzi 270°',
    apartment_id: 1,
    apartment_name: 'Chi nhánh 1 – Triền Núi Nhỏ',
    base_price: 1890000,
    max_occupancy: 4,
    description: 'Phòng penthouse tầng cao với jacuzzi ngoài trời và tầm nhìn 270 độ hướng biển.',
    bed_config: '1 giường King',
    area: 65,
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
    total_rooms: 2,
    active_rooms: 2,
    images: [{ id: 1, image_url: 'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?w=800', sort_order: 1 }],
    amenities: [{ id: 1, name: 'Jacuzzi' }, { id: 2, name: 'Tầm nhìn biển' }],
  },
  {
    id: 2,
    name: 'Sea View Balcony Room',
    apartment_id: 1,
    apartment_name: 'Chi nhánh 1 – Triền Núi Nhỏ',
    base_price: 850000,
    max_occupancy: 2,
    description: 'Phòng tiêu chuẩn view biển, ban công riêng.',
    bed_config: '1 giường đôi',
    area: 32,
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
    total_rooms: 4,
    active_rooms: 4,
    images: [],
    amenities: [{ id: 2, name: 'Tầm nhìn biển' }, { id: 3, name: 'Ban công' }],
  },
  {
    id: 3,
    name: 'Garden Bungalow',
    apartment_id: 2,
    apartment_name: 'Chi nhánh 2 – Bãi Trước / Núi Lớn',
    base_price: 650000,
    max_occupancy: 3,
    description: 'Bungalow gần sân vườn, yên tĩnh và thoáng mát.',
    bed_config: '1 giường đôi + 1 giường đơn',
    area: 40,
    is_active: true,
    created_at: '2026-01-15T00:00:00Z',
    total_rooms: 3,
    active_rooms: 3,
    images: [],
    amenities: [{ id: 4, name: 'Sân vườn' }],
  },
];

const mockAdminRooms: RoomItem[] = [
  {
    room_id: 1,
    room_number: 'P101',
    floor: 1,
    room_group_id: 1,
    room_group_name: 'Phòng góc',
    note: null,
    housekeeping: 'clean',
    deleted_at: null,
    apartment_id: 1,
    apartment_name: 'Chi nhánh 1 – Triền Núi Nhỏ',
    room_type_id: 1,
    room_type_name: 'Sunset Penthouse & Jacuzzi 270°',
    status: 'available',
    is_hidden: false,
    created_at: '2026-01-01T00:00:00Z',
    lock_id: 1,
    lock_name: 'Khóa TTLock P101',
    lock_status: 'online',
    battery_level: 85,
    is_ready_for_booking: true,
    special_features: 'Ban công ngắm hoàng hôn 270°, bồn sục Jacuzzi ngoài trời',
  },
  {
    room_id: 2,
    room_number: 'P102',
    floor: 1,
    room_group_id: null,
    room_group_name: null,
    note: null,
    housekeeping: 'clean',
    deleted_at: null,
    apartment_id: 1,
    apartment_name: 'Chi nhánh 1 – Triền Núi Nhỏ',
    room_type_id: 1,
    room_type_name: 'Sunset Penthouse & Jacuzzi 270°',
    status: 'maintenance',
    is_hidden: false,
    created_at: '2026-01-01T00:00:00Z',
    lock_id: 2,
    lock_name: 'Khóa TTLock P102',
    lock_status: 'offline',
    battery_level: 12,
    is_ready_for_booking: false,
  },
  {
    room_id: 3,
    room_number: 'P201',
    floor: 2,
    room_group_id: null,
    room_group_name: null,
    note: null,
    housekeeping: 'clean',
    deleted_at: null,
    apartment_id: 1,
    apartment_name: 'Chi nhánh 1 – Triền Núi Nhỏ',
    room_type_id: 2,
    room_type_name: 'Sea View Balcony Room',
    status: 'available',
    is_hidden: false,
    created_at: '2026-01-01T00:00:00Z',
    is_ready_for_booking: false,
  },
];

export const adminService = adminApi;

