import { IsEmail, IsIn, IsInt, IsOptional, IsString, Length, Matches, Max, MaxLength, Min, ValidateIf, IsArray, ArrayMinSize, ArrayMaxSize, ValidateNested, IsBoolean } from 'class-validator';
import { Transform, Type } from 'class-transformer';

export class RequestOtpDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim().toLowerCase() : value)
  @IsEmail() @MaxLength(254) email: string;
  @IsIn(['lookup', 'booking', 'account']) purpose: 'lookup' | 'booking' | 'account';
}

export class ActivateAccountDto {
  @IsInt() @Min(1) booking_id: number;
}

export class UpdateCustomerProfileDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @Length(1, 150) full_name: string;
  @Transform(({ value }) => typeof value === 'string' ? value.replace(/[\s.-]/g, '') : value)
  @IsString() @Matches(/^(?:|(?:0|\+84)\d{9})$/) phone: string;
  @IsOptional()
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @Matches(/^(?:|\d{4}-\d{2}-\d{2})$/, { message: 'NgÃ y sinh pháº£i cÃ³ dáº¡ng YYYY-MM-DD.' })
  date_of_birth?: string | null;
  @IsOptional()
  @IsIn(['cccd', 'passport'])
  id_type?: 'cccd' | 'passport' | null;
  @IsOptional()
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @MaxLength(50)
  id_number?: string | null;
}

export class CustomerBookingRequestDto {
  @IsIn(['cancel', 'refund', 'extend', 'change_room']) type: 'cancel' | 'refund' | 'extend' | 'change_room';
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @Length(5, 1000) reason: string;
  @ValidateIf(o => o.type === 'extend' || o.requested_end_date !== undefined)
  @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) requested_end_date?: string;
  @ValidateIf(o => o.type === 'change_room' || o.requested_room_type_id !== undefined)
  @IsInt() @Min(1) requested_room_type_id?: number;
}

export class ReviewCustomerRequestDto {
  @IsIn(['reviewing', 'approved', 'resolved', 'rejected']) status: 'reviewing' | 'approved' | 'resolved' | 'rejected';
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @Length(5, 1000) staff_reply: string;
}
export class VerifyOtpDto extends RequestOtpDto {
  @IsString() @Matches(/^\d{6}$/) code: string;
}
export class CustomerBookingQuery {
  @IsOptional() @IsIn(['draft', 'pending_payment', 'confirmed', 'checked_in', 'checked_out', 'expired', 'cancelled']) status?: string;
  @IsOptional() @IsInt() @Min(1) @Max(100000) page: number = 1;
}
export class GuestRoomSelectionDto {
   @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @IsInt({ each: true }) @Min(1, { each: true }) feature_ids?: number[];
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30) @IsInt({ each: true }) @Min(1, { each: true }) room_ids?: number[];
  @IsInt() @Min(1) room_type_id: number;
  @IsInt() @Min(1) @Max(30) quantity: number;
  @IsOptional() @IsInt() @Min(0) @Max(30) extra_beds?: number;
}
export class GuestBookingDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim().toLowerCase() : value)
  @IsEmail() @MaxLength(254) email: string;
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @Length(1, 150) full_name: string;
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
  @IsOptional() @IsBoolean() is_staying?: boolean;
  @IsOptional() @IsInt() @Min(1) room_type_id?: number;
  @IsOptional() @IsInt() @Min(1) @Max(30) num_rooms?: number;
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30)
  @ValidateNested({ each: true }) @Type(() => GuestRoomSelectionDto)
  selected_rooms?: GuestRoomSelectionDto[];
  @IsOptional() @IsIn(['overnight', 'daytime', 'fullday']) stay_type?: string;
  @IsInt() @Min(1) @Max(30) adults: number;
  @IsInt() @Min(0) @Max(30) children: number;
  @IsOptional() @IsArray() @IsInt({ each: true }) @Min(0, { each: true }) @Max(14, { each: true }) child_ages?: number[];
  @IsOptional() @IsInt() @Min(0) @Max(30) children_0_6?: number;
  @IsOptional() @IsInt() @Min(0) @Max(30) children_7_12?: number;
  @IsOptional() @IsInt() @Min(0) expected_total?: number;
  @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) check_in_date: string;
  @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) check_out_date: string;
}

export class CheckoutGuestDto {
  @IsString() @Length(1, 150) full_name: string;
  @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) date_of_birth: string;
  @IsIn(['adult', 'child']) guest_type: 'adult' | 'child';
  @IsBoolean() is_booker: boolean;
  @IsOptional() @IsBoolean() is_foreigner?: boolean;
  @IsIn(['cccd', 'passport', 'ma_dinh_danh']) id_type: 'cccd' | 'passport' | 'ma_dinh_danh';
  @IsOptional() @IsString() @MaxLength(50) id_number?: string;
}
export class CompleteCheckoutDto {
  @IsOptional() @IsIn(['online', 'reception'])
  guest_declaration?: 'online' | 'reception';

  @IsArray() @ArrayMaxSize(60)
  @ValidateNested({ each: true }) @Type(() => CheckoutGuestDto)
  guests: CheckoutGuestDto[];
}
export class CheckoutBookerDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @Length(1, 150) full_name: string;
  @IsString() @Matches(/^(?:0|\+84)\d{9}$/) phone: string;
  @IsBoolean() is_staying: boolean;
}
export class CheckoutGuestDraftDto {
  @IsString() @MaxLength(150) full_name: string;
  @IsString() @Matches(/^(?:|\d{4}-\d{2}-\d{2})$/) date_of_birth: string;
  @IsIn(['adult', 'child']) guest_type: 'adult' | 'child';
  @IsBoolean() is_booker: boolean;
  @IsBoolean() is_foreigner: boolean;
  @IsIn(['cccd', 'passport', 'ma_dinh_danh']) id_type: 'cccd' | 'passport' | 'ma_dinh_danh';
  @IsString() @MaxLength(50) id_number: string;
  @IsIn(['empty', 'ocr_processing', 'ocr_done', 'confirmed', 'error', 'pending_admin']) slot_status: string;
}
export class SaveGuestDraftDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(60)
  @ValidateNested({ each: true }) @Type(() => CheckoutGuestDraftDto)
  guests: CheckoutGuestDraftDto[];
}

export class VoucherPreviewDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim().toUpperCase() : value)
  @IsString() @Length(1, 50) code: string;
  @IsInt() @Min(0) order_value: number;
}

export class ApplyVoucherDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim().toUpperCase() : value)
  @IsString() @Length(1, 50) code: string;
}

