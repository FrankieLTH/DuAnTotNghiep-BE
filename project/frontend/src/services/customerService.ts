import type { BookingDraft } from './dataService';
import axios from 'axios';
import { clearCustomerToken, getCustomerToken, saveCustomerToken } from './customerSession';
export type CustomerScope = 'account' | 'lookup';
export type OtpPurpose = 'lookup' | 'booking' | 'account';
export interface CustomerProfile {
  id: number; full_name: string; email: string; phone?: string;
  date_of_birth?: string | null; id_type?: 'cccd' | 'passport' | null; id_number?: string | null;
  has_account?: boolean;
  account_created_at?: string; email_verified_at?: string; wallet_balance?: number; wallet_available?: number;
}
export interface VoucherPublic {
  id: number; code: string; title: string;
  discount_type: 'percentage' | 'fixed_amount';
  discount_value: number; max_discount_amount: number; min_order_value: number;
  start_date?: string | null; end_date?: string | null;
}
export interface VoucherPreview {
  voucher_id: number; code: string; title: string;
  discount_amount: number; final_price: number; order_value: number;
}
export type CustomerRequestType = 'cancel' | 'refund' | 'extend' | 'change_room';
export interface CustomerRequest {
  id: number; booking_id: number; type: CustomerRequestType; status: 'pending' | 'reviewing' | 'approved' | 'resolved' | 'rejected' | 'processed';
  refund_amount?: number; reason: string; requested_end_date?: string; requested_room_type_id?: number; staff_reply?: string; created_at: string;
}
export interface CustomerPin { room_number: string; pin: string; valid_from: string; valid_until: string }
export interface CustomerRoomOption { id: number; name: string; max_occupancy: number; base_price: number }
export interface CustomerBooking {
  can_continue?: boolean;
  can_resume?: boolean;
  id: number; booking_code: string; booking_status: string; apartment_id?: number | null; apartment_name: string | null; address: string | null;
  stay_type?: string;
  booked_start_time: string; booked_end_time: string; created_at: string; adults: number; children: number;
  total_price: number; discount_amount: number; paid_amount: number; remaining_amount: number; payment_status: string;
  hold_expires_at: string | null; rooms: { room_type_id?: number | null; room_type_name?: string; room_number: string | null }[];
  payments?: { id: number; amount: number; status: string; paid_at: string | null }[];
  transactions?: { id: number; type: string; amount: number; payment_method: string; created_at: string }[];
  refunds?: { id: number; amount: number; status: string; created_at: string }[];
  verification_status?: string;
  guest_declaration?: 'online' | 'reception';
  child_groups?: import('@shared/guest-booking').ChildGroups;
  guests?: Array<{ full_name: string; guest_type: string; id_status?: string; doc_number_masked?: string }>;
  review?: { id: number; rating: number; comment: string; admin_reply?: string | null; created_at: string } | null;
}
const client = axios.create({ baseURL: `${import.meta.env.VITE_API_URL || '/api'}/customer`, timeout: 15000 });
const lookupClient = axios.create({ baseURL: `${import.meta.env.VITE_API_URL || '/api'}/customer`, timeout: 15000 });
lookupClient.interceptors.request.use(config => {
  const token = getCustomerToken('lookup');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
const forScope = (scope: CustomerScope) => scope === 'lookup' ? lookupClient : client;
client.interceptors.request.use(config => {
  const token = getCustomerToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
export const customerService = {
  resume: (id: number, scope: CustomerScope) => forScope(scope).post(`/bookings/${id}/resume`).then(r => ({ ...r.data, customer_scope: scope } as BookingDraft)),
  lookupCheck: (email: string) => lookupClient.post('/auth/lookup/check', { email: email.trim() }).then(r => r.data as { has_bookings: boolean; has_customer: boolean; message: string }),
  listVouchers: () => lookupClient.get('/vouchers').then(r => r.data as VoucherPublic[]),
  previewVoucher: (code: string, orderValue: number) => lookupClient.post('/vouchers/apply', { code: code.trim().toUpperCase(), order_value: Math.round(orderValue) }).then(r => r.data as VoucherPreview),
  applyBookingVoucher: (bookingId: number, code: string, scope: CustomerScope) => forScope(scope).put(`/bookings/${bookingId}/voucher`, { code: code.trim().toUpperCase() }).then(r => r.data),
  removeBookingVoucher: (bookingId: number, scope: CustomerScope) => forScope(scope).delete(`/bookings/${bookingId}/voucher`).then(r => r.data),
  requestOtp: (email: string, purpose: OtpPurpose) => lookupClient.post('/auth/otp/request', { email: email.trim(), purpose }).then(r => r.data),
  verifyOtp: async (email: string, purpose: OtpPurpose, code: string) => {
    const { data } = await lookupClient.post('/auth/otp/verify', { email: email.trim(), purpose, code });
    if (data.access_token) saveCustomerToken(data.access_token, data.scope === 'account' ? 'account' : 'lookup');
    return data as { customer: CustomerProfile | null; scope: CustomerScope; verified?: boolean; has_bookings?: boolean; message?: string };
  },
  activateAccount: async (bookingId: number, scope: CustomerScope) => {
    const { data } = await forScope(scope).post('/account/activate', { booking_id: bookingId });
    if (data.access_token) saveCustomerToken(data.access_token, 'account');
    return data as { customer: CustomerProfile; scope: 'account'; activated: boolean };
  },
  me: async (scope: CustomerScope = 'account') => {
    const token = getCustomerToken(scope);
    try { return (await forScope(scope).get('/me')).data as { customer: CustomerProfile; scope: CustomerScope }; }
    catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 401) clearCustomerToken(token, scope);
      throw error;
    }
  },
  logout: async (scope: CustomerScope = 'account') => {
    const token = getCustomerToken(scope);
    try { await forScope(scope).post('/auth/logout'); }
    catch (error) {
      if (!axios.isAxiosError(error) || error.response?.status !== 401) throw error;
    }
    clearCustomerToken(token, scope);
  },
  updateProfile: (data: { full_name: string; phone: string; date_of_birth?: string | null; id_type?: 'cccd' | 'passport' | null; id_number?: string | null }) => client.put('/me', data).then(r => r.data as { customer: CustomerProfile }),
  requests: (id: number, scope: CustomerScope = 'account') => forScope(scope).get(`/bookings/${id}/requests`).then(r => r.data as CustomerRequest[]),
  createRequest: (id: number, data: { type: CustomerRequestType; reason: string; requested_end_date?: string; requested_room_type_id?: number }, scope: CustomerScope = 'account') => forScope(scope).post(`/bookings/${id}/requests`, data).then(r => r.data),
  roomOptions: (id: number, scope: CustomerScope = 'account') => forScope(scope).get(`/bookings/${id}/room-options`).then(r => r.data as CustomerRoomOption[]),
  pins: (id: number, scope: CustomerScope = 'account') => forScope(scope).get(`/bookings/${id}/pins`).then(r => r.data as CustomerPin[]),
  list: (status: string, page: number, scope: CustomerScope = 'account') => forScope(scope).get('/bookings', { params: { status: status || undefined, page } }).then(r => r.data as { items: CustomerBooking[]; total: number; page_size: number }),
  detail: (id: number, scope: CustomerScope = 'account') => forScope(scope).get(`/bookings/${id}`).then(r => r.data as CustomerBooking),
  startDraft: (data: { email: string; full_name: string; phone: string; is_staying: boolean; selected_rooms: { room_type_id: number; quantity: number; extra_beds?: number; room_ids?: number[]; feature_ids?: number[] }[]; stay_type: string; adults: number; children: number; child_ages?: number[]; children_0_6?: number; children_7_12?: number; expected_total?: number; check_in_date: string; check_out_date: string }, scope: CustomerScope) => forScope(scope).post('/booking-drafts', data).then(r => r.data),
  checkout: (id: number, scope: CustomerScope) => forScope(scope).get(`/bookings/${id}/checkout`).then(r => ({ ...r.data, customer_scope: scope }) as BookingDraft),
  updateBooker: (id: number, data: { full_name: string; phone: string; is_staying: boolean }, scope: CustomerScope) => forScope(scope).put(`/bookings/${id}/checkout/booker`, data).then(r => r.data),
  saveGuestDraft: (id: number, guests: { full_name: string; date_of_birth: string; guest_type: string; is_booker: boolean; is_foreigner: boolean; id_type: string; id_number: string; slot_status: string }[], scope: CustomerScope) => forScope(scope).put(`/bookings/${id}/checkout/guest-draft`, { guests }).then(r => r.data),
  completeCheckout: (id: number, payload: { guest_declaration?: 'online' | 'reception'; guests: { full_name: string; date_of_birth: string; guest_type: string; is_booker: boolean; is_foreigner: boolean; id_type: string; id_number: string }[] } | { full_name: string; date_of_birth: string; guest_type: string; is_booker: boolean; is_foreigner: boolean; id_type: string; id_number: string }[], scope: CustomerScope) => forScope(scope).put(`/bookings/${id}/checkout`, Array.isArray(payload) ? { guests: payload } : payload).then(r => r.data),
  createGuestBooking: (data: { selected_rooms?: { room_type_id: number; quantity: number; extra_beds?: number; room_ids?: number[]; feature_ids?: number[] }[]; stay_type?: string; email: string; full_name: string; phone: string; room_type_id: number; num_rooms: number; adults: number; children: number; check_in_date: string; check_out_date: string }, scope: CustomerScope = 'lookup') => forScope(scope).post('/guest-bookings', data).then(r => r.data),
  submitReview: (id: number, data: { rating: number; comment: string }, scope: CustomerScope = 'account') => forScope(scope).post(`/bookings/${id}/review`, data).then(r => r.data),
};
export function customerError(error: unknown) {
  if (axios.isAxiosError(error)) {
    const message = error.response?.data?.message;
    if (message) return Array.isArray(message) ? message.join('. ') : String(message);
    if (!error.response) return 'Chưa kết nối được máy chủ. Vui lòng thử lại.';
  }
  return 'Không thể hoàn tất thao tác. Vui lòng thử lại.';
}

