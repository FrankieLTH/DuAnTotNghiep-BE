// ============================================================================
// [VIVI-LOCKED] Khu vực code thuộc về AI Vivi (xem docs/VIVI-PLAN.md).
// KHÔNG chỉnh sửa, xóa, tái sử dụng hoặc gọi tới phần này nếu không được yêu cầu
// thực hiện theo VIVI-PLAN.md.
// ============================================================================

import { isBangkokDateOnly } from '../../common/utils/bangkok-date';
import { computeStayWindow } from '@shared/stay-window';
import { CustomerAuthService } from '../customer/customer-auth.service';
import { CustomerBookingsService } from '../customer/customer-bookings.service';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { Booking } from '../../entities/booking.entity';
import { BookingStatus } from '@shared/enums';
import { ViviChatDto, ViviManualStay, ViviPlaceId, ViviTourPreferences } from './vivi.dto';
import { invalidItineraryPreferences, itineraryPreferences } from './vivi-itinerary-preferences';
import { buildViviItinerary, ItineraryStop, StayWindow, VIVI_PLACES } from './vivi-itinerary-schedule';
import { suggestViviMeals, ViviMeal } from './vivi-itinerary-meals';

interface BookingOption {
  id: number;
  code: string;
  apartment?: string;
  checkIn: string;
  checkOut: string;
}

export interface ViviItineraryReply {
  text: string;
  needsStay?: boolean;
  forgetBookingContext?: boolean;
  bookingOptions?: BookingOption[];
  itineraryPreferences?: ViviTourPreferences;
  itinerary?: {
    fromBooking: boolean;
    fromRoomQuote?: boolean;
    bookingId?: number;
    checkIn: string;
    checkOut: string;
    apartment?: string;
    preferences: ViviTourPreferences;
    entries: ItineraryStop[];
    meals?: ViviMeal[];
    availablePlaces: Array<{ id: ViviPlaceId; name: string }>;
    unscheduledPlaces: string[];
  };
}

function manualDate(value?: string): Date | undefined {
  const match = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d$/.exec(value || '');
  return match && isBangkokDateOnly(match[1]) ? new Date(`${value}:00+07:00`) : undefined;
}

function enteredStay(message?: string): ViviManualStay | undefined {
  const dates = [...(message || '').matchAll(
    /\b(?:(\d{4}-\d{2}-\d{2})|(\d{1,2})\/(\d{1,2})\/(\d{4}))(?:T|\s+)(\d{1,2})[:h](\d{2})\b/gi,
  )].map(([, iso, day, month, year, hour, minute]) => {
    const date = iso || `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
    return `${date}T${hour.padStart(2, '0')}:${minute}`;
  });
  return dates.length === 2 ? { checkIn: dates[0], checkOut: dates[1] } : undefined;
}

function bookingWindow(booking: Booking): StayWindow {
  const checkIn = booking.booking_status === BookingStatus.CHECKED_IN && booking.check_in_actual
    ? booking.check_in_actual : booking.booked_start_time;
  return {
    checkIn,
    checkOut: booking.booked_end_time,
    apartment: booking.apartment?.name,
    children: booking.children,
  };
}

function chatStay(state?: ViviChatDto['state']): StayWindow | undefined {
  if (!state?.checkIn || !state.checkOut || !isBangkokDateOnly(state.checkIn) || !isBangkokDateOnly(state.checkOut)) return;
  const type = state.stayType || 'fullday';
  if (type === 'daytime' ? state.checkOut !== state.checkIn : state.checkOut <= state.checkIn) return;
  const { startAt, endAt } = computeStayWindow(state.checkIn, state.checkOut, type);
  return { checkIn: new Date(startAt + '+07:00'), checkOut: new Date(endAt + '+07:00'), children: state.children };
}

@Injectable()
export class ViviItineraryService {
  constructor(private readonly auth: CustomerAuthService, private readonly bookings: CustomerBookingsService) {}

  async plan(input: ViviChatDto, authorization?: string, now = new Date()): Promise<ViviItineraryReply> {
    const entered = input.stay || enteredStay(input.message);
    const preferences = itineraryPreferences(input.message || '', input.preferences || (input.bookingId === undefined && input.state?.tripPreferences) || {}, now);
    const error = invalidItineraryPreferences(preferences);
    if (error) return { text: error };
    const saved = input.bookingId === undefined ? chatStay(input.state) : undefined;
    if (input.action === 'manual_itinerary') {
      if (saved && saved.checkOut > now && manualDate(entered?.checkIn)?.getTime() === saved.checkIn.getTime()
          && manualDate(entered?.checkOut)?.getTime() === saved.checkOut.getTime()) {
        return this.pack(saved, now, preferences, undefined, true);
      }
      return this.manualPlan(entered, now, preferences);
    }
    if (input.bookingId === undefined && entered) return this.manualPlan(entered, now, preferences);
    if (saved && saved.checkOut > now) return this.pack(saved, now, preferences, undefined, true);
    const token = /^Bearer (\S+)$/.exec(authorization || '')?.[1];
    if (!token) {
      return { needsStay: true, forgetBookingContext: true,
        itineraryPreferences: preferences, text: 'Bạn có thể xác thực ở mục Tra cứu đơn để Vivi tự lấy giờ lưu trú, hoặc nhập giờ nhận và trả phòng bên dưới.' };
    }
    let session: Awaited<ReturnType<CustomerAuthService['authenticate']>>;
    try {
      session = await this.auth.authenticate(token);
    } catch (authError) {
      if (!(authError instanceof UnauthorizedException)) throw authError;
      return { needsStay: true, forgetBookingContext: true,
        itineraryPreferences: preferences, text: 'Phiên khách chưa được xác thực hoặc đã hết hạn. Bạn có thể xác thực lại ở Tra cứu đơn, hoặc nhập giờ lưu trú.' };
    }

    const bookings = await this.bookings.itineraryStays(session.customer.id, now, input.bookingId);
    if (!bookings.length) {
      return { needsStay: true, itineraryPreferences: preferences, text: input.bookingId
        ? 'Vivi chưa dùng được đơn này. Bạn mở một đơn đã xác nhận trong Tra cứu đơn hoặc nhập giờ lưu trú.'
        : 'Vivi chưa thấy đơn đã xác nhận còn thời gian lưu trú. Bạn có thể nhập giờ nhận và trả phòng để lên lịch.' };
    }
    if (bookings.length > 1) {
      return {
        text: 'Bạn có nhiều đơn phù hợp. Chọn đơn cần lên lịch nhé.',
        itineraryPreferences: preferences,
        bookingOptions: bookings.map(booking => {
          const stay = bookingWindow(booking);
          return {
            id: booking.id, code: booking.booking_code, apartment: stay.apartment,
            checkIn: stay.checkIn.toISOString(), checkOut: stay.checkOut.toISOString(),
          };
        }),
      };
    }
    return this.pack(bookingWindow(bookings[0]), now, preferences, bookings[0].id);
  }

  private manualPlan(stay: ViviManualStay | undefined, now: Date, preferences: ViviTourPreferences): ViviItineraryReply {
    const checkIn = manualDate(stay?.checkIn);
    const checkOut = manualDate(stay?.checkOut);
    if (!checkIn || !checkOut || checkOut <= checkIn || checkOut <= now) {
      return { needsStay: true, itineraryPreferences: preferences,
        text: 'Bạn chọn giờ nhận và trả phòng hợp lệ. Giờ trả cần sau giờ nhận và sau thời điểm hiện tại.' };
    }
    return this.pack({ checkIn, checkOut }, now, preferences);
  }

  private pack(stay: StayWindow, now: Date, preferences: ViviTourPreferences, bookingId?: number, fromRoomQuote = false): ViviItineraryReply {
    const entries = buildViviItinerary(stay, now, preferences);
    const availablePlaces = VIVI_PLACES.map(({ id, name }) => ({ id, name }));
    const unscheduledPlaces = availablePlaces
      .filter(({ id }) => preferences.preferredPlaces?.includes(id) && !entries.some(entry => entry.placeId === id))
      .map(({ name }) => name);
    const hasWindow = Boolean(preferences.date || preferences.from || preferences.to);
    const summary = entries.length
      ? 'Vivi đã xếp các điểm gợi ý trong khung lưu trú bên dưới.'
      : hasWindow
        ? 'Vivi chưa xếp được điểm nào trong khung giờ bạn muốn mà vẫn kịp quay về trước giờ trả phòng. Bạn có thể điều chỉnh khung đi chơi.'
        : 'Thời gian còn lại chưa đủ để xếp một điểm tham quan và quay về kịp giờ trả phòng.';
    const missing = unscheduledPlaces.length
      ? ` Vivi chưa xếp được các điểm bạn ưu tiên theo điều kiện hiện tại: ${unscheduledPlaces.join(', ')}.`
      : '';
    return {
      text: summary + missing,
      itinerary: {
        fromBooking: bookingId !== undefined, fromRoomQuote, bookingId, apartment: stay.apartment,
        checkIn: stay.checkIn.toISOString(), checkOut: stay.checkOut.toISOString(), preferences, entries,
        meals: suggestViviMeals(stay, now, preferences, entries), availablePlaces, unscheduledPlaces,
      },
    };
  }
}
