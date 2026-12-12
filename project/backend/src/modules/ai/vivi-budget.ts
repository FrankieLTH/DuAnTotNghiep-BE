import { ViviItineraryReply } from './vivi-itinerary';
import { VIVI_MAX_TRIP_BUDGET, ViviTourPreferences } from './vivi.dto';
import { buildViviItinerary, ItineraryStop, StayWindow, VIVI_PLACES } from './vivi-itinerary-schedule';
import { suggestViviMeals } from './vivi-itinerary-meals';

const AMOUNT = /(?<![\w.,])(-?\d+(?:[.,]\d+)*|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi)\s*(trieu|tr|nghin|ngan|k|vnd|dong|d)\b/g;
const BUDGET_CUE = /\b(?:ngan sach|tui tien|tai khoan[g]?|chi toi da|chi tam|kinh phi)\b/;
const BARE_BUDGET = /\b(?:ngan sach(?: con)?|chi toi da|con|kinh phi)\s+(?:la\s+)?(-?\d{1,3}(?:[.,]\d{3})+)(?![\d.,/])/;
const AMOUNT_ONLY = /^(?:(?:chi )?con(?: lai)?|tam|khoang|tang len|giam xuong)?\s*-?\d+(?:[.,]\d+)*\s*(?:trieu|tr|nghin|ngan|k|vnd|dong|d)(?:\s+(?:vnd|dong))?[.!]?$/;
const TRIP_CUE = /\b(?:di choi|du lich|lich trinh|chuyen di|(?:len|lap|xep) (?:lich|plan|ke hoach))\b/;
const WORD_AMOUNTS = ['khong', 'mot', 'hai', 'ba', 'bon', 'nam', 'sau', 'bay', 'tam', 'chin', 'muoi'];
const MEAL_PER_PERSON_DAY = 100_000;
const TRANSPORT_PER_STOP_PER_GROUP = 40_000;
const TRAVEL_CAPACITY = 4;
const KNOWN_PRICES = new Map(VIVI_PLACES.filter(place => place.referenceTicketVnd !== undefined)
  .map(place => [place.id, place.referenceTicketVnd]));

export const formatVnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format;

function toVnd(value: string, unit: string): number {
  const scale = ['trieu', 'tr'].includes(unit) ? 1_000_000 : ['nghin', 'ngan', 'k'].includes(unit) ? 1_000 : 1;
  const number = !/\d/.test(value) ? WORD_AMOUNTS.indexOf(value)
    : /^-?\d{1,3}(?:[.,]\d{3})+$/.test(value) ? Number(value.replace(/[.,]/g, ''))
      : Number(value.replace(',', '.'));
  return number * scale;
}

export function budgetRequest(text: string, waitingForAmount: boolean) {
  const amounts = [...text.matchAll(AMOUNT)].map(([, value, unit]) => toVnd(value, unit));
  const bare = BARE_BUDGET.exec(text) || (waitingForAmount && /^(-?\d+(?:[.,]\d{3})*)[.!]?$/.exec(text.trim()));
  if (!amounts.length && bare) amounts.push(toVnd(bare[1], 'vnd'));
  const hasAmount = amounts.length > 0;
  const invalid = hasAmount && (amounts.length > 1 || !Number.isSafeInteger(amounts[0])
    || amounts[0] < 1 || amounts[0] > VIVI_MAX_TRIP_BUDGET);
  return {
    requested: TRIP_CUE.test(text) && (BUDGET_CUE.test(text) || hasAmount),
    adjustsBudget: hasAmount && (BUDGET_CUE.test(text) || AMOUNT_ONLY.test(text.trim())),
    invalid, budgetVnd: hasAmount && !invalid ? amounts[0] : undefined,
  };
}

export interface ViviBudgetEstimate {
  limitVnd: number;
  roomVnd: number;
  foodVnd: number;
  transportVnd: number;
  ticketsVnd: number;
  totalVnd: number;
  remainingVnd: number;
  days: number;
  guests: number;
  foodPerPersonDayVnd: number;
  transportPerStopVnd: number;
}

interface BudgetOption {
  estimate: ViviBudgetEstimate;
  itinerary: NonNullable<ViviItineraryReply['itinerary']>;
}

export function planViviBudget(
  stay: StayWindow, now: Date, preferences: ViviTourPreferences, days: number,
  guests: number, roomVnd: number, limitVnd: number,
): { plan?: BudgetOption; minimumVnd?: number } {
  const foodVnd = days * guests * MEAL_PER_PERSON_DAY;
  const transportPerStopVnd = Math.ceil(guests / TRAVEL_CAPACITY) * TRANSPORT_PER_STOP_PER_GROUP;
  const available = VIVI_PLACES.filter(place => KNOWN_PRICES.has(place.id) && !preferences.excludedPlaces?.includes(place.id));
  let plan: BudgetOption | undefined;
  let bestPreferred = -1;
  let minimumVnd: number | undefined;
  for (let mask = 1; mask < (1 << available.length); mask++) {
    const chosen = new Set(available.filter((_, index) => mask & (1 << index)).map(place => place.id));
    const entries = buildViviItinerary(stay, now, {
      ...preferences, excludedPlaces: VIVI_PLACES.filter(place => !chosen.has(place.id)).map(place => place.id),
    });
    if (!entries.length) continue;
    const ticketsVnd = entries.reduce((total, stop) => total + KNOWN_PRICES.get(stop.placeId) * guests, 0);
    const transportVnd = entries.length * transportPerStopVnd;
    const totalVnd = roomVnd + foodVnd + transportVnd + ticketsVnd;
    minimumVnd = Math.min(minimumVnd ?? totalVnd, totalVnd);
    if (totalVnd > limitVnd) continue;
    const preferredCount = entries.filter(stop => preferences.preferredPlaces?.includes(stop.placeId)).length;
    if (plan && (preferredCount < bestPreferred || (preferredCount === bestPreferred
      && (entries.length < plan.itinerary.entries.length
        || (entries.length === plan.itinerary.entries.length && totalVnd >= plan.estimate.totalVnd))))) continue;
    bestPreferred = preferredCount;
    const pricedEntries: ItineraryStop[] = entries.map(stop => ({
      ...stop, estimatedTicketVnd: KNOWN_PRICES.get(stop.placeId) * guests,
    }));
    const unscheduledPlaces = VIVI_PLACES.filter(place => preferences.preferredPlaces?.includes(place.id)
      && !entries.some(stop => stop.placeId === place.id)).map(place => place.name);
    plan = {
      estimate: {
        limitVnd, roomVnd, foodVnd, transportVnd, ticketsVnd, totalVnd, remainingVnd: limitVnd - totalVnd,
        days, guests, foodPerPersonDayVnd: MEAL_PER_PERSON_DAY, transportPerStopVnd,
      },
      itinerary: {
        fromBooking: false, fromRoomQuote: true, checkIn: stay.checkIn.toISOString(), checkOut: stay.checkOut.toISOString(),
        apartment: stay.apartment, preferences, entries: pricedEntries, meals: suggestViviMeals(stay, now, preferences, entries),
        availablePlaces: available.map(({ id, name }) => ({ id, name })),
        unscheduledPlaces,
      },
    };
  }
  return { plan, minimumVnd };
}
