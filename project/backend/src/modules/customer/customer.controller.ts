import { Body, Controller, Delete, Get, Param, ParseIntPipe, Post, Put, Query, Req, UseGuards, ForbiddenException, Header } from '@nestjs/common';
import { CustomerAuthService } from './customer-auth.service';
import { CustomerBookingsService } from './customer-bookings.service';
import { CustomerGuard } from './customer.guard';
import { CustomerBookingQuery, GuestBookingDto, RequestOtpDto, VerifyOtpDto, UpdateCustomerProfileDto, CustomerBookingRequestDto, CompleteCheckoutDto, CheckoutBookerDto, SaveGuestDraftDto, ApplyVoucherDto, VoucherPreviewDto, ActivateAccountDto } from './customer.dto';
import { CustomerAccountService } from './customer-account.service';
import { CustomerManagementService } from './customer-management.service';
import { VoucherService } from './voucher.service';

@Controller('customer')
export class CustomerController {
  constructor(private auth: CustomerAuthService, private bookings: CustomerBookingsService, private management: CustomerManagementService, private accounts: CustomerAccountService, private vouchers: VoucherService) {}
  private account(req) {
    if (req.customerSession.scope !== 'account') throw new ForbiddenException('Vui lòng đăng nhập tài khoản để dùng chức năng này.');
    return req.customerSession.customer.id;
  }
  @Get('vouchers')
  publicVouchers() { return this.vouchers.listPublic(); }
  @Post('vouchers/apply')
  previewVoucher(@Body() dto: VoucherPreviewDto) { return this.vouchers.preview(dto.code, dto.order_value); }
  @UseGuards(CustomerGuard) @Put('bookings/:id/voucher')
  applyBookingVoucher(@Req() req, @Param('id', ParseIntPipe) id: number, @Body() dto: ApplyVoucherDto) {
    return this.vouchers.applyToBooking(req.customerSession.customer.id, id, dto.code);
  }
  @UseGuards(CustomerGuard) @Delete('bookings/:id/voucher')
  removeBookingVoucher(@Req() req, @Param('id', ParseIntPipe) id: number) {
    return this.vouchers.removeFromBooking(req.customerSession.customer.id, id);
  }
  @Post('auth/lookup/check')
  lookupCheck(@Body('email') email: string, @Req() req) { return this.auth.lookupCheck(email, req.ip); }
  @Post('auth/otp/request')
  requestOtp(@Body() dto: RequestOtpDto, @Req() req) { return this.auth.requestOtp(dto.email, dto.purpose, req.ip); }
  @Post('auth/otp/verify')
  verifyOtp(@Body() dto: VerifyOtpDto) { return this.auth.verifyOtp(dto.email, dto.purpose, dto.code); }
  @UseGuards(CustomerGuard) @Post('account/activate')
  activateAccount(@Req() req, @Body() dto: ActivateAccountDto) {
    return this.accounts.activateFromBooking(req.customerSession.customer.id, dto.booking_id);
  }
  @UseGuards(CustomerGuard) @Get('me')
  me(@Req() req) { return { customer: this.auth.profile(req.customerSession.customer), scope: req.customerSession.scope }; }
  @UseGuards(CustomerGuard) @Put('me')
  updateMe(@Req() req, @Body() body: UpdateCustomerProfileDto) { return this.management.updateProfile(this.account(req), body); }
  @UseGuards(CustomerGuard) @Post('auth/logout')
  logout(@Req() req) { return this.auth.logout(req.customerSession.jti); }
  @UseGuards(CustomerGuard) @Get('bookings')
  list(@Req() req, @Query() query: CustomerBookingQuery) { return this.bookings.list(req.customerSession.customer.id, query); }
  @UseGuards(CustomerGuard) @Get('bookings/:id')
  detail(@Req() req, @Param('id', ParseIntPipe) id: number) { return this.bookings.detail(req.customerSession.customer.id, id); }
  @UseGuards(CustomerGuard) @Get('bookings/:id/requests')
  requests(@Req() req, @Param('id', ParseIntPipe) id: number) { return this.management.requests(req.customerSession.customer.id, id); }
  @UseGuards(CustomerGuard) @Post('bookings/:id/requests')
  createRequest(@Req() req, @Param('id', ParseIntPipe) id: number, @Body() body: CustomerBookingRequestDto) { return this.management.createRequest(req.customerSession.customer.id, id, body); }
  @UseGuards(CustomerGuard) @Get('bookings/:id/room-options')
  roomOptions(@Req() req, @Param('id', ParseIntPipe) id: number) { return this.management.roomOptions(req.customerSession.customer.id, id); }
  @UseGuards(CustomerGuard) @Get('bookings/:id/pins') @Header('Cache-Control', 'no-store')
  pins(@Req() req, @Param('id', ParseIntPipe) id: number) { return this.management.pins(req.customerSession.customer.id, id); }
  @UseGuards(CustomerGuard) @Post('booking-drafts')
  createDraft(@Body() dto: GuestBookingDto, @Req() req) {
    if (dto.email.trim().toLowerCase() !== req.customerSession.customer.email.trim().toLowerCase()) throw new ForbiddenException('Email người đặt chưa được xác thực.');
    return this.bookings.createGuestBooking(dto, true);
  }
  @UseGuards(CustomerGuard) @Post('bookings/:id/resume')
  resume(@Req() req, @Param('id', ParseIntPipe) id: number) { return this.bookings.resume(req.customerSession.customer.id, id); }
  @UseGuards(CustomerGuard) @Get('bookings/:id/checkout') @Header('Cache-Control', 'no-store')
  checkout(@Req() req, @Param('id', ParseIntPipe) id: number) { return this.bookings.checkout(req.customerSession.customer.id, id); }
  @UseGuards(CustomerGuard) @Put('bookings/:id/checkout/guest-draft')
  saveGuestDraft(@Req() req, @Param('id', ParseIntPipe) id: number, @Body() dto: SaveGuestDraftDto) { return this.bookings.saveGuestDraft(req.customerSession.customer.id, id, dto); }
  @UseGuards(CustomerGuard) @Put('bookings/:id/checkout/booker')
  updateBooker(@Req() req, @Param('id', ParseIntPipe) id: number, @Body() dto: CheckoutBookerDto) { return this.bookings.updateBooker(req.customerSession.customer.id, id, dto); }
  @UseGuards(CustomerGuard) @Put('bookings/:id/checkout')
  completeCheckout(@Req() req, @Param('id', ParseIntPipe) id: number, @Body() dto: CompleteCheckoutDto) { return this.bookings.completeCheckout(req.customerSession.customer.id, id, dto); }
  @UseGuards(CustomerGuard) @Post('guest-bookings')
  create(@Body() dto: GuestBookingDto, @Req() req) {
    if (dto.email.trim().toLowerCase() !== req.customerSession.customer.email.trim().toLowerCase()) throw new ForbiddenException('Email người đặt chưa được xác thực.');
    return this.bookings.createGuestBooking(dto);
  }
  @UseGuards(CustomerGuard) @Post('bookings/:id/review')
  submitReview(
    @Req() req,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { rating: number; comment: string },
  ) {
    return this.bookings.submitReview(req.customerSession.customer.id, id, body);
  }
}
