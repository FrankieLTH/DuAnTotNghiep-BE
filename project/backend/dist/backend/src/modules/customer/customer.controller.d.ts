import { CustomerAuthService } from './customer-auth.service';
import { CustomerBookingsService } from './customer-bookings.service';
import { CustomerBookingQuery, GuestBookingDto, RequestOtpDto, VerifyOtpDto, UpdateCustomerProfileDto, CustomerBookingRequestDto, CompleteCheckoutDto, CheckoutBookerDto, SaveGuestDraftDto, ApplyVoucherDto, VoucherPreviewDto, ActivateAccountDto } from './customer.dto';
import { CustomerAccountService } from './customer-account.service';
import { CustomerManagementService } from './customer-management.service';
import { VoucherService } from './voucher.service';
export declare class CustomerController {
    private auth;
    private bookings;
    private management;
    private accounts;
    private vouchers;
    constructor(auth: CustomerAuthService, bookings: CustomerBookingsService, management: CustomerManagementService, accounts: CustomerAccountService, vouchers: VoucherService);
    private account;
    publicVouchers(): Promise<{
        id: number;
        code: string;
        title: string;
        discount_type: "percentage" | "fixed_amount";
        discount_value: number;
        max_discount_amount: number;
        min_order_value: number;
        start_date: string | Date;
        end_date: string | Date;
    }[]>;
    previewVoucher(dto: VoucherPreviewDto): Promise<{
        voucher_id: number;
        code: string;
        title: string;
        discount_amount: number;
        final_price: number;
        order_value: number;
    }>;
    applyBookingVoucher(req: any, id: number, dto: ApplyVoucherDto): Promise<{
        success: boolean;
        voucher: any;
        total_price: number;
        discount_amount: number;
    }>;
    removeBookingVoucher(req: any, id: number): Promise<{
        success: boolean;
        total_price: number;
        discount_amount: number;
    }>;
    lookupCheck(email: string, req: any): Promise<{
        has_bookings: boolean;
        has_customer: boolean;
        message: string;
    }>;
    requestOtp(dto: RequestOtpDto, req: any): Promise<{
        message: string;
        expires_in: number;
        retry_after: number;
        dev_code: string;
    }>;
    verifyOtp(dto: VerifyOtpDto): Promise<{
        has_bookings?: boolean;
        access_token: string;
        customer: import("./customer-profile.service").CustomerProfileView;
        scope: "lookup" | "account";
        expires_in: number;
    }>;
    activateAccount(req: any, dto: ActivateAccountDto): Promise<{
        activated: boolean;
        has_bookings?: boolean;
        access_token: string;
        customer: import("./customer-profile.service").CustomerProfileView;
        scope: "lookup" | "account";
        expires_in: number;
    }>;
    me(req: any): {
        customer: import("./customer-profile.service").CustomerProfileView;
        scope: any;
    };
    updateMe(req: any, body: UpdateCustomerProfileDto): Promise<{
        customer: import("./customer-profile.service").CustomerProfileView;
    }>;
    logout(req: any): Promise<{
        message: string;
    }>;
    list(req: any, query: CustomerBookingQuery): Promise<{
        items: {
            id: number;
            booking_code: string;
            booking_status: import("@shared/enums").BookingStatus;
            apartment_name: string;
            address: string;
            booked_start_time: Date;
            booked_end_time: Date;
            adults: number;
            children: number;
            total_price: number;
            discount_amount: number;
            paid_amount: number;
            remaining_amount: number;
            payment_status: string;
            hold_expires_at: Date;
            created_at: Date;
            can_resume: boolean;
            can_continue: boolean;
            rooms: {
                room_type_name: string;
                room_number: string;
            }[];
        }[];
        total: number;
        page: number;
        page_size: number;
    }>;
    detail(req: any, id: number): Promise<{
        payments: {
            id: number;
            amount: number;
            status: string;
            paid_at: Date;
        }[];
        transactions: {
            id: number;
            type: import("@shared/enums").TransactionType;
            amount: number;
            payment_method: string;
            created_at: Date;
        }[];
        refunds: {
            id: number;
            amount: number;
            status: string;
            created_at: Date;
        }[];
        verification_status: import("@shared/enums").VerificationStatus;
        id: number;
        booking_code: string;
        booking_status: import("@shared/enums").BookingStatus;
        apartment_name: string;
        address: string;
        booked_start_time: Date;
        booked_end_time: Date;
        adults: number;
        children: number;
        total_price: number;
        discount_amount: number;
        paid_amount: number;
        remaining_amount: number;
        payment_status: string;
        hold_expires_at: Date;
        created_at: Date;
        can_resume: boolean;
        can_continue: boolean;
        rooms: {
            room_type_name: string;
            room_number: string;
        }[];
    }>;
    requests(req: any, id: number): Promise<any[]>;
    createRequest(req: any, id: number, body: CustomerBookingRequestDto): Promise<{
        id: number;
        status: string;
        message: string;
    }>;
    roomOptions(req: any, id: number): Promise<import("../../entities/room.entity").RoomType[]>;
    pins(req: any, id: number): Promise<{
        room_number: string;
        pin: string;
        valid_from: Date;
        valid_until: Date;
    }[]>;
    createDraft(dto: GuestBookingDto, req: any): Promise<{
        booking_id: number;
        booking_code: string;
        booking_status: import("@shared/enums").BookingStatus.DRAFT | import("@shared/enums").BookingStatus.PENDING_PAYMENT;
        total_price: number;
        hold_expires_at: Date;
    }>;
    resume(req: any, id: number): Promise<{
        paid_amount: number;
        remaining_amount: number;
        id: string;
        server_booking_id: number;
        booking_code: string;
        apartment_id: number;
        apartment_name: string;
        apartment_address: string;
        room_type_id: any;
        room_type_name: any;
        room_type_image: string;
        booking_rooms: any[];
        num_rooms: number;
        check_in_date: string;
        check_out_date: string;
        stay_type: string;
        nights: number;
        num_adults: number;
        num_children: number;
        children_ages: any[];
        price_breakdown: any[];
        extra_bed_fee: number;
        has_extra_bed: boolean;
        room_subtotal: number;
        extra_fee_total: number;
        service_total: number;
        discount_amount: number;
        total_price: number;
        hold_expires_at: number;
        status: string;
        resume_stage: string;
        booker: {
            full_name: string;
            email: string;
            phone: string;
            is_staying: boolean;
            email_verified: boolean;
            consent_data_protection: boolean;
        };
        guests: any[];
    }>;
    checkout(req: any, id: number): Promise<{
        paid_amount: number;
        remaining_amount: number;
        id: string;
        server_booking_id: number;
        booking_code: string;
        apartment_id: number;
        apartment_name: string;
        apartment_address: string;
        room_type_id: any;
        room_type_name: any;
        room_type_image: string;
        booking_rooms: any[];
        num_rooms: number;
        check_in_date: string;
        check_out_date: string;
        stay_type: string;
        nights: number;
        num_adults: number;
        num_children: number;
        children_ages: any[];
        price_breakdown: any[];
        extra_bed_fee: number;
        has_extra_bed: boolean;
        room_subtotal: number;
        extra_fee_total: number;
        service_total: number;
        discount_amount: number;
        total_price: number;
        hold_expires_at: number;
        status: string;
        resume_stage: string;
        booker: {
            full_name: string;
            email: string;
            phone: string;
            is_staying: boolean;
            email_verified: boolean;
            consent_data_protection: boolean;
        };
        guests: any[];
    }>;
    saveGuestDraft(req: any, id: number, dto: SaveGuestDraftDto): Promise<{
        saved: boolean;
    }>;
    updateBooker(req: any, id: number, dto: CheckoutBookerDto): Promise<{
        booking_id: number;
        booking_code: string;
        total_price: number;
        hold_expires_at: Date;
    }>;
    completeCheckout(req: any, id: number, dto: CompleteCheckoutDto): Promise<{
        booking_id: number;
        booking_code: string;
        booking_status: import("@shared/enums").BookingStatus.PENDING_PAYMENT;
        total_price: number;
        hold_expires_at: Date;
    }>;
    create(dto: GuestBookingDto, req: any): Promise<{
        booking_id: number;
        booking_code: string;
        booking_status: import("@shared/enums").BookingStatus.DRAFT | import("@shared/enums").BookingStatus.PENDING_PAYMENT;
        total_price: number;
        hold_expires_at: Date;
    }>;
}
