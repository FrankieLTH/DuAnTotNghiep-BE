// ============================================================================
// SHARED OCCUPANCY, SURCHARGE, EXTRA BED & DOCUMENT RULES (PURE FUNCTIONS)
// Dùng chung cho Backend, Frontend Client/Admin và Simulator Store.
// ============================================================================

export const ADULT_AGE_THRESHOLD = 15;
export const CHILD_FREE_AGE_LIMIT = 10;
export const MAX_CHILDREN_PER_ADULT = 2;
export const FREE_CHILDREN_PER_ADULT = 1;
export const CHILD_SURCHARGE_RATE = 0.5;
export const EXTRA_BED_ADULT_BONUS = 1;
export const EXTRA_BED_CHILD_BONUS = 2;
export const BASKET_MAX_EXCESS_ADULT_CAPACITY = 3;
export const ID_NUMBER_REGEX = /^\d{12}$/;

export type GuestCategory = 'adult' | 'child';
export type DocumentType = 'CCCD' | 'MA_DINH_DANH';

export interface ChildSurchargeLine {
  childIndex: number;
  age: number;
  isFree: boolean;
  ratePercent: number;
  surchargePerNight: number;
  nights: number;
  total: number;
  label: string;
}

export interface ExtraBedCalcResult {
  extraBedsNeeded: number;
  valid: boolean;
  maxAdultsWithExtraBeds: number;
  maxChildrenWithExtraBeds: number;
  error?: string;
}

export interface InvoiceLineItem {
  key: string;
  label: string;
  detail?: string;
  amount: number;
  type: 'room' | 'extra_bed' | 'child_free' | 'child_paid' | 'discount';
}

export interface FullStayPricingResult {
  nights: number;
  roomPricePerNight: number;
  roomSubtotal: number;
  extraBedsNeeded: number;
  extraBedPricePerNight: number;
  extraBedTotal: number;
  childSurchargeLines: ChildSurchargeLine[];
  childSurchargeTotal: number;
  rawTotal: number;
  discount: number;
  finalTotal: number;
  capacityValid: boolean;
  capacityError?: string;
  invoiceLines: InvoiceLineItem[];
}

export function getSuggestedCapacityDefaults(roomTypeName: string): {
  adult_capacity: number;
  child_capacity: number;
  max_extra_beds: number;
  extra_bed_price: number;
  child_surcharge: number;
} {
  const n = String(roomTypeName || '').toLowerCase();
  if (n.includes('penthouse')) {
    return { adult_capacity: 6, child_capacity: 3, max_extra_beds: 1, extra_bed_price: 200000, child_surcharge: 150000 };
  }
  if (n.includes('2pn') || n.includes('2 phòng ngủ')) {
    return { adult_capacity: 4, child_capacity: 2, max_extra_beds: 1, extra_bed_price: 200000, child_surcharge: 150000 };
  }
  if (n.includes('1pn') || n.includes('1 phòng ngủ') || n.includes('deluxe')) {
    return { adult_capacity: 3, child_capacity: 2, max_extra_beds: 1, extra_bed_price: 200000, child_surcharge: 150000 };
  }
  return { adult_capacity: 2, child_capacity: 1, max_extra_beds: 1, extra_bed_price: 200000, child_surcharge: 150000 };
}

/**
 * Tính tuổi chính xác tại ngày check-in.
 */
export function calculateAgeAtCheckIn(
  birthDate: string | Date | null | undefined,
  checkInDate: string | Date | null | undefined,
): number | null {
  if (!birthDate || !checkInDate) return null;
  const dob = new Date(birthDate);
  const ref = new Date(checkInDate);
  if (Number.isNaN(dob.getTime()) || Number.isNaN(ref.getTime())) return null;

  let age = ref.getFullYear() - dob.getFullYear();
  const monthDiff = ref.getMonth() - dob.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && ref.getDate() < dob.getDate())) {
    age -= 1;
  }
  return Math.max(0, age);
}

export function classifyGuestByAge(age: number): GuestCategory {
  return age >= ADULT_AGE_THRESHOLD ? 'adult' : 'child';
}

export function getExpectedDocType(age: number | null | undefined): DocumentType {
  if (age !== null && age !== undefined && age < ADULT_AGE_THRESHOLD) {
    return 'MA_DINH_DANH';
  }
  return 'CCCD';
}

/**
 * CCCD tại quầy nhận 9–12 chữ số. Mã định danh trẻ em và đặt trực tuyến giữ 12 chữ số.
 */
export function validateGuestDocument(
  docNumber: string | null | undefined,
  age?: number | null,
  required = false,
  counter = false,
): {
  valid: boolean;
  error?: string;
  normalized: string | null;
  expectedDocType: DocumentType;
} {
  const expectedDocType = getExpectedDocType(age);
  const docLabel = expectedDocType === 'MA_DINH_DANH' ? 'Mã định danh' : 'CCCD';
  const flexible = counter && expectedDocType !== 'MA_DINH_DANH';
  const digits = flexible ? '9 đến 12' : '12';
  const cleaned = String(docNumber || '').trim();

  if (!cleaned) {
    if (required) {
      return {
        valid: false,
        error: `Thiếu ${docLabel} (${digits} chữ số).`,
        normalized: null,
        expectedDocType,
      };
    }
    return { valid: true, normalized: null, expectedDocType };
  }

  if (!(flexible ? /^\d{9,12}$/ : ID_NUMBER_REGEX).test(cleaned)) {
    return {
      valid: false,
      error: `${docLabel} phải gồm ${digits} chữ số.`,
      normalized: cleaned,
      expectedDocType,
    };
  }

  return { valid: true, normalized: cleaned, expectedDocType };
}

/**
 * Kiểm tra giấy tờ từng khách và phát hiện trùng số giấy tờ trong cùng đơn.
 */
export function validateGuestDocumentsUnique(
  guests: Array<{ index: number; name?: string; docNumber?: string | null; age?: number | null }>,
  required = false,
  counter = false,
): Array<{ index: number; message: string }> {
  const errors: Array<{ index: number; message: string }> = [];
  const seen = new Map<string, number>();

  for (const g of guests) {
    const res = validateGuestDocument(g.docNumber, g.age, required, counter);
    const guestTag = g.name ? `${g.name}` : `Khách #${g.index + 1}`;
    if (!res.valid && res.error) {
      errors.push({ index: g.index, message: `${guestTag}: ${res.error}` });
      continue;
    }
    if (res.normalized) {
      const prevIdx = seen.get(res.normalized);
      if (prevIdx !== undefined) {
        errors.push({
          index: g.index,
          message: `${guestTag}: Số giấy tờ ${res.normalized} bị trùng với Khách #${prevIdx + 1}.`,
        });
      } else {
        seen.set(res.normalized, g.index);
      }
    }
  }

  return errors;
}

/**
 * Kiểm tra điều kiện: mỗi người lớn kèm tối đa 2 trẻ em.
 */
export function validateChildrenPerAdult(
  adults: number,
  children: number,
): { valid: boolean; error?: string } {
  const safeAdults = Math.max(0, Math.floor(Number(adults) || 0));
  const safeChildren = Math.max(0, Math.floor(Number(children) || 0));
  if (safeAdults < 1) {
    return { valid: false, error: 'Cần ít nhất 1 người lớn (từ 15 tuổi).' };
  }
  const maxChildren = safeAdults * MAX_CHILDREN_PER_ADULT;
  if (safeChildren > maxChildren) {
    return {
      valid: false,
      error: `Mỗi người lớn chỉ kèm tối đa ${MAX_CHILDREN_PER_ADULT} trẻ em (${safeAdults} người lớn tối đa ${maxChildren} trẻ).`,
    };
  }
  return { valid: true };
}

/**
 * Tính số nệm phụ cần thiết cho 1 phòng theo công thức:
 * extraBedsNeeded = max(0, adults - adult_capacity) + ceil(max(0, children - child_capacity) / 2)
 */
export function calculateExtraBedsNeeded(params: {
  adults: number;
  children: number;
  adultCapacity: number;
  childCapacity: number;
  maxExtraBeds: number;
}): ExtraBedCalcResult {
  const adults = Math.max(0, Math.floor(Number(params.adults) || 0));
  const children = Math.max(0, Math.floor(Number(params.children) || 0));
  const adultCapacity = Math.max(1, Math.floor(Number(params.adultCapacity) || 1));
  const childCapacity = Math.max(0, Math.floor(Number(params.childCapacity) || 0));
  const maxExtraBeds = Math.max(0, Math.floor(Number(params.maxExtraBeds) || 0));

  const extraForAdults = Math.max(0, adults - adultCapacity);
  const extraForChildren = Math.ceil(Math.max(0, children - childCapacity) / EXTRA_BED_CHILD_BONUS);
  const extraBedsNeeded = extraForAdults + extraForChildren;

  const maxAdultsWithExtraBeds = adultCapacity + maxExtraBeds * EXTRA_BED_ADULT_BONUS;
  const maxChildrenWithExtraBeds = childCapacity + maxExtraBeds * EXTRA_BED_CHILD_BONUS;

  const ratioCheck = validateChildrenPerAdult(adults, children);
  if (!ratioCheck.valid) {
    return {
      extraBedsNeeded,
      valid: false,
      maxAdultsWithExtraBeds,
      maxChildrenWithExtraBeds,
      error: ratioCheck.error,
    };
  }

  if (extraBedsNeeded > maxExtraBeds) {
    return {
      extraBedsNeeded,
      valid: false,
      maxAdultsWithExtraBeds,
      maxChildrenWithExtraBeds,
      error: 'Phòng này không đủ chỗ cho đoàn, chọn phòng lớn hơn hoặc đặt thêm phòng',
    };
  }

  return {
    extraBedsNeeded,
    valid: true,
    maxAdultsWithExtraBeds,
    maxChildrenWithExtraBeds,
  };
}

/**
 * Tính phụ thu trẻ em xác định theo thứ tự:
 * - Mỗi người lớn có 1 suất miễn phí cho 1 trẻ < 10 tuổi.
 * - Trẻ còn lại (dưới 10 vượt suất hoặc 10..14 tuổi) tính 50% × child_surcharge × nights.
 */
export function calculateChildSurcharges(params: {
  adults: number;
  childAges: number[];
  childSurchargePerNight: number;
  nights: number;
}): {
  totalChildSurcharge: number;
  lines: ChildSurchargeLine[];
  freeCount: number;
  paidCount: number;
} {
  const adults = Math.max(0, Math.floor(Number(params.adults) || 0));
  const nights = Math.max(1, Math.floor(Number(params.nights) || 1));
  const surchargeBase = Math.max(0, Math.round(Number(params.childSurchargePerNight) || 0));
  const childAges = Array.isArray(params.childAges) ? params.childAges : [];

  let freeSlotsRemaining = adults * FREE_CHILDREN_PER_ADULT;
  let totalChildSurcharge = 0;
  let freeCount = 0;
  let paidCount = 0;
  const lines: ChildSurchargeLine[] = [];

  for (let i = 0; i < childAges.length; i++) {
    const rawAge = Number(childAges[i]);
    const age = Number.isFinite(rawAge) ? Math.max(0, Math.min(14, Math.floor(rawAge))) : 8;
    const eligibleForFree = age < CHILD_FREE_AGE_LIMIT && freeSlotsRemaining > 0;

    if (eligibleForFree) {
      freeSlotsRemaining -= 1;
      freeCount += 1;
      lines.push({
        childIndex: i + 1,
        age,
        isFree: true,
        ratePercent: 0,
        surchargePerNight: 0,
        nights,
        total: 0,
        label: `Bé ${i + 1} (${age} tuổi): Miễn phí`,
      });
    } else {
      paidCount += 1;
      const perNight = Math.round(surchargeBase * CHILD_SURCHARGE_RATE);
      const total = perNight * nights;
      totalChildSurcharge += total;
      lines.push({
        childIndex: i + 1,
        age,
        isFree: false,
        ratePercent: 50,
        surchargePerNight: perNight,
        nights,
        total,
        label: `Bé ${i + 1} (${age} tuổi): 50% phụ thu × ${nights} đêm`,
      });
    }
  }

  return { totalChildSurcharge, lines, freeCount, paidCount };
}

/**
 * Hàm tính giá trọn đơn dùng chung cho Checkout, Chi tiết phòng và Giỏ phòng.
 * Tổng = tiền phòng × số đêm + phụ thu nệm phụ + phụ thu trẻ em - giảm giá.
 */
export function calculateFullStayPricing(params: {
  roomPricePerNight: number;
  nights: number;
  adults: number;
  childAges: number[];
  adultCapacity: number;
  childCapacity: number;
  maxExtraBeds: number;
  extraBedPrice: number;
  childSurcharge: number;
  discountAmount?: number;
}): FullStayPricingResult {
  const nights = Math.max(1, Math.floor(Number(params.nights) || 1));
  const roomPricePerNight = Math.max(0, Math.round(Number(params.roomPricePerNight) || 0));
  const extraBedPricePerNight = Math.max(0, Math.round(Number(params.extraBedPrice) || 0));
  const adults = Math.max(1, Math.floor(Number(params.adults) || 1));
  const childAges = Array.isArray(params.childAges) ? params.childAges : [];

  const capacity = calculateExtraBedsNeeded({
    adults,
    children: childAges.length,
    adultCapacity: params.adultCapacity,
    childCapacity: params.childCapacity,
    maxExtraBeds: params.maxExtraBeds,
  });

  const roomSubtotal = roomPricePerNight * nights;
  const extraBedTotal = capacity.extraBedsNeeded * extraBedPricePerNight * nights;
  const childCalc = calculateChildSurcharges({
    adults,
    childAges,
    childSurchargePerNight: params.childSurcharge,
    nights,
  });

  const rawTotal = roomSubtotal + extraBedTotal + childCalc.totalChildSurcharge;
  const discount = Math.min(rawTotal, Math.max(0, Math.round(Number(params.discountAmount) || 0)));
  const finalTotal = Math.max(0, rawTotal - discount);

  const invoiceLines: InvoiceLineItem[] = [
    {
      key: 'room',
      label: `Tiền phòng (${nights} đêm)`,
      detail: `${roomPricePerNight.toLocaleString('vi-VN')}đ × ${nights} đêm`,
      amount: roomSubtotal,
      type: 'room',
    },
  ];

  if (capacity.extraBedsNeeded > 0) {
    invoiceLines.push({
      key: 'extra_bed',
      label: `Nệm phụ (${capacity.extraBedsNeeded} nệm × ${nights} đêm)`,
      detail: `${extraBedPricePerNight.toLocaleString('vi-VN')}đ/nệm/đêm`,
      amount: extraBedTotal,
      type: 'extra_bed',
    });
  }

  for (const cl of childCalc.lines) {
    invoiceLines.push({
      key: `child_${cl.childIndex}`,
      label: cl.label,
      detail: cl.isFree ? 'Suất miễn phí (< 10 tuổi)' : `${cl.surchargePerNight.toLocaleString('vi-VN')}đ/đêm × ${nights} đêm`,
      amount: cl.total,
      type: cl.isFree ? 'child_free' : 'child_paid',
    });
  }

  if (discount > 0) {
    invoiceLines.push({
      key: 'discount',
      label: 'Giảm giá voucher',
      amount: -discount,
      type: 'discount',
    });
  }

  return {
    nights,
    roomPricePerNight,
    roomSubtotal,
    extraBedsNeeded: capacity.extraBedsNeeded,
    extraBedPricePerNight,
    extraBedTotal,
    childSurchargeLines: childCalc.lines,
    childSurchargeTotal: childCalc.totalChildSurcharge,
    rawTotal,
    discount,
    finalTotal,
    capacityValid: capacity.valid,
    capacityError: capacity.error,
    invoiceLines,
  };
}

/**
 * Định mức dịch vụ tối đa theo số khách trong đơn (mặc định 2 đơn vị / khách / đêm).
 */
export function getServiceQuotaForGuests(totalGuests: number, nights = 1): number {
  const safeGuests = Math.max(1, Math.floor(Number(totalGuests) || 1));
  const safeNights = Math.max(1, Math.floor(Number(nights) || 1));
  return Math.min(99, safeGuests * 2 * safeNights);
}


export function bedCapacity(single: number, double: number) {
  const places = single + double * 2;
  if (![single, double].every(n => Number.isSafeInteger(n) && n >= 0) || places < 1 || places > 10000) return null;
  return {
    bed_config: [single && `${single} giường đơn`, double && `${double} giường đôi`].filter(Boolean).join(', '),
    max_occupancy: places,
    child_capacity: places,
  };
}
