// ============================================================================
// [VIVI-LOCKED] Khu vực code thuộc về AI Vivi (xem docs/VIVI-PLAN.md).
// KHÔNG chỉnh sửa, xóa, tái sử dụng hoặc gọi tới phần này nếu không được yêu cầu
// thực hiện theo VIVI-PLAN.md.
// ============================================================================

import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches,
  Max, MaxLength, Min, ValidateNested,
} from 'class-validator';

export const VIVI_STEPS = ['budget', 'dates', 'confirm_dates', 'guests', 'ages', 'ready', 'complete'] as const;
export const VIVI_STAYS = ['fullday', 'overnight', 'daytime'] as const;
export const VIVI_MAX_TRIP_BUDGET = Number.MAX_SAFE_INTEGER;
export const VIVI_PLACE_IDS = ['bai-truoc', 'bach-dinh', 'bai-sau', 'hai-dang', 'bai-dua', 'nghinh-phong'] as const;
export type ViviPlaceId = typeof VIVI_PLACE_IDS[number];
const DATE_FORMAT = /^\d{4}-\d{2}-\d{2}$/;
const LOCAL_TIME_FORMAT = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/;
const TIME_FORMAT = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export class ViviTourPreferences {
  @IsOptional() @Matches(DATE_FORMAT)
  date?: string;

  @IsOptional() @Matches(TIME_FORMAT)
  from?: string;

  @IsOptional() @Matches(TIME_FORMAT)
  to?: string;

  @IsOptional() @IsInt() @Min(1) @Max(6)
  stopsPerDay?: number;

  @IsOptional() @IsInt() @Min(1) @Max(30)
  totalStops?: number;

  @IsOptional() @IsArray() @ArrayMaxSize(VIVI_PLACE_IDS.length) @ArrayUnique()
  @IsIn(VIVI_PLACE_IDS, { each: true })
  preferredPlaces?: ViviPlaceId[];

  @IsOptional() @IsArray() @ArrayMaxSize(VIVI_PLACE_IDS.length) @ArrayUnique()
  @IsIn(VIVI_PLACE_IDS, { each: true })
  offeredPlaces?: ViviPlaceId[];

  @IsOptional() @IsArray() @ArrayMaxSize(VIVI_PLACE_IDS.length) @ArrayUnique()
  @IsIn(VIVI_PLACE_IDS, { each: true })
  excludedPlaces?: ViviPlaceId[];

  @IsOptional() @IsInt() @Min(15) @Max(180)
  minutesPerStop?: number;
}

export class ViviManualStay {
  @Matches(LOCAL_TIME_FORMAT)
  checkIn: string;

  @Matches(LOCAL_TIME_FORMAT)
  checkOut: string;
}

export class ViviRoomOffer {
  @Matches(/^[a-f0-9]{24}$/)
  signature: string;

  @IsInt() @Min(0) @Max(Number.MAX_SAFE_INTEGER)
  price: number;

  @IsInt() @Min(0) @Max(10000)
  area: number;

  @IsInt() @Min(0) @Max(1000)
  features: number;

  @IsInt() @Min(0) @Max(1000)
  capacity: number;
}

export class ViviSearchState {
  @IsIn(VIVI_STEPS)
  step: typeof VIVI_STEPS[number];

  @IsOptional() @IsInt() @Min(1) @Max(VIVI_MAX_TRIP_BUDGET)
  budgetVnd?: number;

  @IsOptional() @ValidateNested() @Type(() => ViviTourPreferences)
  tripPreferences?: ViviTourPreferences;

  @IsOptional() @Matches(DATE_FORMAT)
  checkIn?: string;

  @IsOptional() @Matches(DATE_FORMAT)
  checkOut?: string;

  @IsOptional() @IsInt() @Min(1) @Max(30)
  adults?: number;

  @IsOptional() @IsInt() @Min(0) @Max(30)
  children?: number;

  @IsOptional() @IsBoolean()
  assumedNoChildren?: boolean;

  @IsOptional() @IsArray() @ArrayMaxSize(3) @ValidateNested({ each: true }) @Type(() => ViviRoomOffer)
  roomOffers?: ViviRoomOffer[];

  @IsOptional() @IsArray() @ArrayMaxSize(30)
  @IsInt({ each: true }) @Min(0, { each: true }) @Max(14, { each: true })
  childrenAges?: number[];

  @IsOptional() @IsInt() @Min(1) @Max(60)
  totalGuests?: number;

  @IsOptional() @IsInt() @Min(1) @Max(10)
  rooms?: number;

  @IsOptional() @IsInt() @Min(0) @Max(2147483647)
  branchId?: number;

  @IsOptional() @IsIn(VIVI_STAYS)
  stayType?: typeof VIVI_STAYS[number];
}

export class ViviChatDto {
  @IsOptional() @IsUUID('4')
  session_id?: string;

  @IsOptional() @IsString() @MaxLength(500)
  message?: string;

  @IsOptional() @IsIn(['tourism'])
  choiceContext?: 'tourism';

  @IsOptional() @IsIn(['start', 'alternate', 'confirm_dates', 'retry', 'start_itinerary', 'manual_itinerary'])
  action?: 'start' | 'alternate' | 'confirm_dates' | 'retry' | 'start_itinerary' | 'manual_itinerary';

  @IsOptional() @IsInt() @Min(1) @Max(2147483647)
  bookingId?: number;

  @IsOptional() @ValidateNested() @Type(() => ViviManualStay)
  stay?: ViviManualStay;

  @IsOptional() @ValidateNested() @Type(() => ViviTourPreferences)
  preferences?: ViviTourPreferences;

  @IsOptional() @ValidateNested() @Type(() => ViviSearchState)
  state?: ViviSearchState;
}
