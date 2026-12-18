import type { Basket } from '@shared/index';
import type { BookingDraft, SearchParams } from './dataService';
import type { CustomerScope } from './customerService';
import { followingDate, onlineStay } from '../utils/onlineStay';

export type CheckoutStep = NonNullable<BookingDraft['resume_stage']>;

export type BookingHistory = {
  returnTo?: string;
  returnDepth?: number;
  basket?: Basket;
  basketSearch?: SearchParams;
  customerScope?: CustomerScope;
  accountSection?: string;
  accountWelcome?: boolean;
};

export const pages = {
  home: '/',
  'room-list': '/phong',
  'search-results': '/tim-phong',
  'my-account': '/tra-cuu',
  support: '/ho-tro',
  locations: '/dia-diem',
  vouchers: '/uu-dai',
  admin: '/admin',
} as const;

export type ViewState = keyof typeof pages | 'room-detail' | 'checkout' | 'booking-detail';

const dateOnly = (value: string | null) => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const date = new Date(value + 'T00:00:00Z');
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? '' : value;
};

export function readBookingRoute() {
  const { pathname, search } = window.location;
  const path = pathname.toLowerCase().replace(/\/$/, '') || '/';
  const query = new URLSearchParams(search);
  const roomId = Number(path.match(/^\/phong\/(\d+)$/)?.[1] || 0);
  const bookingId = Number(path.match(/^\/tra-cuu\/don\/(\d+)$/)?.[1] || 0);
  const checkoutId = path.match(/^\/thanh-toan\/([0-9a-f-]{36})$/)?.[1];
  let view: ViewState = 'home';
  if (roomId) view = 'room-detail';
  else if (checkoutId) view = 'checkout';
  else if (bookingId) view = 'booking-detail';
  else if (path === '/account' || path === '/booking-lookup') view = 'my-account';
  else if (path.startsWith('/admin/')) view = 'admin';
  else view = (Object.keys(pages) as (keyof typeof pages)[]).find((key) => pages[key] === path) ?? 'home';

  const int = (key: string, fallback: number, min = 0, max = Number.MAX_SAFE_INTEGER) => {
    const raw = query.get(key);
    const value = Number(raw);
    return raw && Number.isSafeInteger(value) && value >= min && value <= max ? value : fallback;
  };
  const stayType = onlineStay(query.get('goi'));
  const checkIn = dateOnly(query.get('nhan'));
  const checkOut = stayType === 'overnight' ? followingDate(checkIn) : dateOnly(query.get('tra'));
  const selectedSort = query.get('sap-xep');
  const filters: SearchParams | undefined = query.has('nhan') || query.has('tra') || query.has('khach') ? {
    branchId: int('chi-nhanh', 0), checkIn, checkOut, stayType,
    adults: int('khach', 2, 1, 30), children: int('tre-em', 0, 0, 30),
    childrenAges: (query.get('tuoi') || '').split(',').filter(Boolean).map(Number).filter(n => Number.isInteger(n) && n >= 0 && n < 13).slice(0, 30),
    childGroups: query.has('tre-0-6') || query.has('tre-7-12')
      ? { children0To6: int('tre-0-6', 0, 0, 30), children7To12: int('tre-7-12', 0, 0, 30) }
      : undefined,
    rooms: int('phong', 1, 1, 30),
    autoRooms: query.get('tu-dong') !== '0',
    sort: selectedSort === 'price_asc' || selectedSort === 'price_desc' ? selectedSort : undefined,
  } : undefined;
  const stepValue = query.get('buoc');
  const step: CheckoutStep = stepValue === 'khach' ? 'guests' : stepValue === 'tra-tien' ? 'payment' : 'booker';
  return {
    view, roomId, checkoutId, bookingId, step, filters, variant: int('hang', 0),
    state: (window.history.state ?? {}) as BookingHistory,
  };
}

export function bookingUrl(path: string, filters?: SearchParams, extra: Record<string, string> = {}) {
  const query = new URLSearchParams();
  if (filters) {
    query.set('nhan', filters.checkIn);
    query.set('tra', filters.checkOut);
    query.set('khach', String(filters.adults));
    query.set('tre-em', String(filters.children));
    query.set('phong', String(filters.rooms));
    if (filters.branchId) query.set('chi-nhanh', String(filters.branchId));
    if (filters.stayType === 'overnight') query.set('goi', 'overnight');
    if (filters.autoRooms === false) query.set('tu-dong', '0');
    if (filters.sort && filters.sort !== 'default') query.set('sap-xep', filters.sort);
    if (filters.childGroups) {
      query.set('tre-0-6', String(filters.childGroups.children0To6));
      query.set('tre-7-12', String(filters.childGroups.children7To12));
    } else if (filters.childrenAges.length) query.set('tuoi', filters.childrenAges.join(','));
  }
  for (const [key, value] of Object.entries(extra)) query.set(key, value);
  return path + (query.size ? '?' + query : '');
}

type CheckoutSession = { draft?: BookingDraft; serverId?: number; scope?: CustomerScope };
const sessionKey = (id: string) => 'online-checkout:' + id;

export function readCheckoutSession(id: string): CheckoutSession | undefined {
  try {
    return JSON.parse(sessionStorage.getItem(sessionKey(id)) || 'null') ?? undefined;
  } catch {
    return undefined;
  }
}

export function saveCheckoutSession(id: string, draft: BookingDraft) {
  const entry: CheckoutSession = draft.server_booking_id
    ? { serverId: draft.server_booking_id, scope: draft.customer_scope }
    : {
        draft: {
          ...draft,
          booker: { full_name: '', email: '', phone: '', is_staying: true, email_verified: false, consent_data_protection: false },
          guests: [],
        },
      };
  try {
    sessionStorage.setItem(sessionKey(id), JSON.stringify(entry));
  } catch {
    // In-memory checkout remains usable where session storage is disabled.
  }
}
