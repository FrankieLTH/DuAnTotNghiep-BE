import { computeStayWindow } from '@shared/stay-window';
import { groupChildAges } from '@shared/guest-booking';
import type { Basket, BookingDraft, SearchParams } from './dataService';

export function bookingDraftFromBasket(
  basket: Basket,
  params: SearchParams,
  branch: { id: number; name: string; address: string },
): BookingDraft | undefined {
  const items = basket.items.filter(item => item.quantity > 0);
  const first = items[0];
  if (!first) return undefined;

  const stayType = params.stayType || 'fullday';
  const { nightsOrDays: nights } = computeStayWindow(params.checkIn, params.checkOut, stayType);
  const extras = (basket.extraMattressTotal ?? 0) + (basket.childSurchargeTotal ?? 0);
  return {
    id: `draft_${Date.now()}`,
    booking_code: '',
    apartment_id: basket.apartmentId ?? branch.id,
    apartment_name: basket.apartmentName ?? branch.name,
    apartment_address: branch.address,
    room_type_id: first.roomTypeId,
    room_type_name: first.roomTypeName,
    room_type_image: first.image || '',
    num_rooms: basket.totalRooms,
    booking_rooms: items.map(item => ({
      room_type_id: item.roomTypeId,
      room_ids: item.roomIds,
      features: item.features || [],
      feature_price_per_night: item.featurePricePerNight || 0,
      room_type_name: item.roomTypeName,
      room_type_image: item.image || '',
      count: item.quantity,
      price: item.unitPrice / nights,
      nightly_prices: item.nightlyPrices,
      max_occupancy: item.maxOccupancy || 1,
      has_extra_bed: !!item.hasExtraMattress,
      extra_beds: item.hasExtraMattress ? item.quantity : 0,
    })),
    total_capacity: basket.totalCapacity,
    has_extra_bed: !!basket.extraMattressTotal,
    extra_bed_fee: basket.extraMattressTotal ?? 0,
    stay_type: stayType,
    check_in_date: params.checkIn,
    check_out_date: params.checkOut,
    nights,
    num_adults: params.adults,
    num_children: params.children,
    children_ages: params.childrenAges,
    child_groups: params.childGroups ?? groupChildAges(params.childrenAges),
    child_surcharge_total: basket.childSurchargeTotal ?? 0,
    price_breakdown: [],
    room_subtotal: basket.roomSubtotal ?? items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
    extra_fee_total: extras,
    service_total: 0,
    discount_amount: basket.discountAmount ?? 0,
    total_price: basket.totalPrice,
    hold_expires_at: Date.now() + 30 * 60 * 1000,
    status: 'pending_info',
    booker: { full_name: '', email: '', phone: '', is_staying: true, email_verified: false, consent_data_protection: false },
    guests: [],
  };
}
