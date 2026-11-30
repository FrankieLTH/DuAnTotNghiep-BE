"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ApplyVoucherDto = exports.VoucherPreviewDto = exports.SaveGuestDraftDto = exports.CheckoutGuestDraftDto = exports.CheckoutBookerDto = exports.CompleteCheckoutDto = exports.CheckoutGuestDto = exports.GuestBookingDto = exports.GuestRoomSelectionDto = exports.CustomerBookingQuery = exports.VerifyOtpDto = exports.ReviewCustomerRequestDto = exports.CustomerBookingRequestDto = exports.UpdateCustomerProfileDto = exports.ActivateAccountDto = exports.RequestOtpDto = void 0;
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
class RequestOtpDto {
}
exports.RequestOtpDto = RequestOtpDto;
__decorate([
    (0, class_transformer_1.Transform)(({ value }) => typeof value === 'string' ? value.trim().toLowerCase() : value),
    (0, class_validator_1.IsEmail)(),
    (0, class_validator_1.MaxLength)(254),
    __metadata("design:type", String)
], RequestOtpDto.prototype, "email", void 0);
__decorate([
    (0, class_validator_1.IsIn)(['lookup', 'booking', 'account']),
    __metadata("design:type", String)
], RequestOtpDto.prototype, "purpose", void 0);
class ActivateAccountDto {
}
exports.ActivateAccountDto = ActivateAccountDto;
__decorate([
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], ActivateAccountDto.prototype, "booking_id", void 0);
class UpdateCustomerProfileDto {
}
exports.UpdateCustomerProfileDto = UpdateCustomerProfileDto;
__decorate([
    (0, class_transformer_1.Transform)(({ value }) => typeof value === 'string' ? value.trim() : value),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(1, 150),
    __metadata("design:type", String)
], UpdateCustomerProfileDto.prototype, "full_name", void 0);
__decorate([
    (0, class_transformer_1.Transform)(({ value }) => typeof value === 'string' ? value.replace(/[\s.-]/g, '') : value),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^(?:|(?:0|\+84)\d{9})$/),
    __metadata("design:type", String)
], UpdateCustomerProfileDto.prototype, "phone", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(({ value }) => typeof value === 'string' ? value.trim() : value),
    (0, class_validator_1.Matches)(/^(?:|\d{4}-\d{2}-\d{2})$/, { message: 'NgÃ y sinh pháº£i cÃ³ dáº¡ng YYYY-MM-DD.' }),
    __metadata("design:type", String)
], UpdateCustomerProfileDto.prototype, "date_of_birth", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['cccd', 'passport']),
    __metadata("design:type", String)
], UpdateCustomerProfileDto.prototype, "id_type", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(({ value }) => typeof value === 'string' ? value.trim() : value),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(50),
    __metadata("design:type", String)
], UpdateCustomerProfileDto.prototype, "id_number", void 0);
class CustomerBookingRequestDto {
}
exports.CustomerBookingRequestDto = CustomerBookingRequestDto;
__decorate([
    (0, class_validator_1.IsIn)(['cancel', 'refund', 'extend', 'change_room']),
    __metadata("design:type", String)
], CustomerBookingRequestDto.prototype, "type", void 0);
__decorate([
    (0, class_transformer_1.Transform)(({ value }) => typeof value === 'string' ? value.trim() : value),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(5, 1000),
    __metadata("design:type", String)
], CustomerBookingRequestDto.prototype, "reason", void 0);
__decorate([
    (0, class_validator_1.ValidateIf)(o => o.type === 'extend' || o.requested_end_date !== undefined),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d{4}-\d{2}-\d{2}$/),
    __metadata("design:type", String)
], CustomerBookingRequestDto.prototype, "requested_end_date", void 0);
__decorate([
    (0, class_validator_1.ValidateIf)(o => o.type === 'change_room' || o.requested_room_type_id !== undefined),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], CustomerBookingRequestDto.prototype, "requested_room_type_id", void 0);
class ReviewCustomerRequestDto {
}
exports.ReviewCustomerRequestDto = ReviewCustomerRequestDto;
__decorate([
    (0, class_validator_1.IsIn)(['reviewing', 'approved', 'resolved', 'rejected']),
    __metadata("design:type", String)
], ReviewCustomerRequestDto.prototype, "status", void 0);
__decorate([
    (0, class_transformer_1.Transform)(({ value }) => typeof value === 'string' ? value.trim() : value),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(5, 1000),
    __metadata("design:type", String)
], ReviewCustomerRequestDto.prototype, "staff_reply", void 0);
class VerifyOtpDto extends RequestOtpDto {
}
exports.VerifyOtpDto = VerifyOtpDto;
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d{6}$/),
    __metadata("design:type", String)
], VerifyOtpDto.prototype, "code", void 0);
class CustomerBookingQuery {
    constructor() {
        this.page = 1;
    }
}
exports.CustomerBookingQuery = CustomerBookingQuery;
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['draft', 'pending_payment', 'confirmed', 'checked_in', 'checked_out', 'expired', 'cancelled']),
    __metadata("design:type", String)
], CustomerBookingQuery.prototype, "status", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(100000),
    __metadata("design:type", Number)
], CustomerBookingQuery.prototype, "page", void 0);
class GuestRoomSelectionDto {
}
exports.GuestRoomSelectionDto = GuestRoomSelectionDto;
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.ArrayMaxSize)(10),
    (0, class_validator_1.IsInt)({ each: true }),
    (0, class_validator_1.Min)(1, { each: true }),
    __metadata("design:type", Array)
], GuestRoomSelectionDto.prototype, "room_ids", void 0);
__decorate([
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], GuestRoomSelectionDto.prototype, "room_type_id", void 0);
__decorate([
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(10),
    __metadata("design:type", Number)
], GuestRoomSelectionDto.prototype, "quantity", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(10),
    __metadata("design:type", Number)
], GuestRoomSelectionDto.prototype, "extra_beds", void 0);
class GuestBookingDto {
}
exports.GuestBookingDto = GuestBookingDto;
__decorate([
    (0, class_transformer_1.Transform)(({ value }) => typeof value === 'string' ? value.trim().toLowerCase() : value),
    (0, class_validator_1.IsEmail)(),
    (0, class_validator_1.MaxLength)(254),
    __metadata("design:type", String)
], GuestBookingDto.prototype, "email", void 0);
__decorate([
    (0, class_transformer_1.Transform)(({ value }) => typeof value === 'string' ? value.trim() : value),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(1, 150),
    __metadata("design:type", String)
], GuestBookingDto.prototype, "full_name", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(30),
    __metadata("design:type", String)
], GuestBookingDto.prototype, "phone", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], GuestBookingDto.prototype, "is_staying", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], GuestBookingDto.prototype, "room_type_id", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(10),
    __metadata("design:type", Number)
], GuestBookingDto.prototype, "num_rooms", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.ArrayMaxSize)(10),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => GuestRoomSelectionDto),
    __metadata("design:type", Array)
], GuestBookingDto.prototype, "selected_rooms", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['overnight', 'daytime', 'fullday']),
    __metadata("design:type", String)
], GuestBookingDto.prototype, "stay_type", void 0);
__decorate([
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(30),
    __metadata("design:type", Number)
], GuestBookingDto.prototype, "adults", void 0);
__decorate([
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(30),
    __metadata("design:type", Number)
], GuestBookingDto.prototype, "children", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d{4}-\d{2}-\d{2}$/),
    __metadata("design:type", String)
], GuestBookingDto.prototype, "check_in_date", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d{4}-\d{2}-\d{2}$/),
    __metadata("design:type", String)
], GuestBookingDto.prototype, "check_out_date", void 0);
class CheckoutGuestDto {
}
exports.CheckoutGuestDto = CheckoutGuestDto;
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(1, 150),
    __metadata("design:type", String)
], CheckoutGuestDto.prototype, "full_name", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d{4}-\d{2}-\d{2}$/),
    __metadata("design:type", String)
], CheckoutGuestDto.prototype, "date_of_birth", void 0);
__decorate([
    (0, class_validator_1.IsIn)(['adult', 'child']),
    __metadata("design:type", String)
], CheckoutGuestDto.prototype, "guest_type", void 0);
__decorate([
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CheckoutGuestDto.prototype, "is_booker", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CheckoutGuestDto.prototype, "is_foreigner", void 0);
__decorate([
    (0, class_validator_1.IsIn)(['cccd', 'passport']),
    __metadata("design:type", String)
], CheckoutGuestDto.prototype, "id_type", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(50),
    __metadata("design:type", String)
], CheckoutGuestDto.prototype, "id_number", void 0);
class CompleteCheckoutDto {
}
exports.CompleteCheckoutDto = CompleteCheckoutDto;
__decorate([
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.ArrayMaxSize)(60),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => CheckoutGuestDto),
    __metadata("design:type", Array)
], CompleteCheckoutDto.prototype, "guests", void 0);
class CheckoutBookerDto {
}
exports.CheckoutBookerDto = CheckoutBookerDto;
__decorate([
    (0, class_transformer_1.Transform)(({ value }) => typeof value === 'string' ? value.trim() : value),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(1, 150),
    __metadata("design:type", String)
], CheckoutBookerDto.prototype, "full_name", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^(?:0|\+84)\d{9}$/),
    __metadata("design:type", String)
], CheckoutBookerDto.prototype, "phone", void 0);
__decorate([
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CheckoutBookerDto.prototype, "is_staying", void 0);
class CheckoutGuestDraftDto {
}
exports.CheckoutGuestDraftDto = CheckoutGuestDraftDto;
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(150),
    __metadata("design:type", String)
], CheckoutGuestDraftDto.prototype, "full_name", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^(?:|\d{4}-\d{2}-\d{2})$/),
    __metadata("design:type", String)
], CheckoutGuestDraftDto.prototype, "date_of_birth", void 0);
__decorate([
    (0, class_validator_1.IsIn)(['adult', 'child']),
    __metadata("design:type", String)
], CheckoutGuestDraftDto.prototype, "guest_type", void 0);
__decorate([
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CheckoutGuestDraftDto.prototype, "is_booker", void 0);
__decorate([
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CheckoutGuestDraftDto.prototype, "is_foreigner", void 0);
__decorate([
    (0, class_validator_1.IsIn)(['cccd', 'passport']),
    __metadata("design:type", String)
], CheckoutGuestDraftDto.prototype, "id_type", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(50),
    __metadata("design:type", String)
], CheckoutGuestDraftDto.prototype, "id_number", void 0);
__decorate([
    (0, class_validator_1.IsIn)(['empty', 'ocr_processing', 'ocr_done', 'confirmed', 'error', 'pending_admin']),
    __metadata("design:type", String)
], CheckoutGuestDraftDto.prototype, "slot_status", void 0);
class SaveGuestDraftDto {
}
exports.SaveGuestDraftDto = SaveGuestDraftDto;
__decorate([
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.ArrayMaxSize)(60),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => CheckoutGuestDraftDto),
    __metadata("design:type", Array)
], SaveGuestDraftDto.prototype, "guests", void 0);
class VoucherPreviewDto {
}
exports.VoucherPreviewDto = VoucherPreviewDto;
__decorate([
    (0, class_transformer_1.Transform)(({ value }) => typeof value === 'string' ? value.trim().toUpperCase() : value),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(1, 50),
    __metadata("design:type", String)
], VoucherPreviewDto.prototype, "code", void 0);
__decorate([
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], VoucherPreviewDto.prototype, "order_value", void 0);
class ApplyVoucherDto {
}
exports.ApplyVoucherDto = ApplyVoucherDto;
__decorate([
    (0, class_transformer_1.Transform)(({ value }) => typeof value === 'string' ? value.trim().toUpperCase() : value),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(1, 50),
    __metadata("design:type", String)
], ApplyVoucherDto.prototype, "code", void 0);
//# sourceMappingURL=customer.dto.js.map