import {ForbiddenException} from '@nestjs/common';
import { FloorTemplateService } from './floor-template.service';
import { PropertyService } from './property.service';
import { ClosureService } from './closure.service';
import { CustomerManagementService } from '../customer/customer-management.service';
import { ReviewCustomerRequestDto } from '../customer/customer.dto';
import {
  Controller,
  Get,
  Post,
  Put,
  BadRequestException,
  Body,
  Param,
  Query,
  UseGuards,
  Req,
  ParseIntPipe,
  ParseBoolPipe,
  Sse,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import { IncomingRoomImage, maxRoomImageFiles, parseRoomTypeImagePayload, prepareRoomImageUploads, roomImageMultipartLimits } from '../rooms/room-image-files';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Permission, StaffRole, StaffContext } from '../../common/config/permissions.config';
import { CurrentStaff } from '../../common/decorators/current-staff.decorator';
import { AdminBookingService } from './admin-booking.service';
import { RealtimeSyncService } from './realtime-sync.service';
import { AutoRoomAssignmentService } from './auto-room-assignment.service';
import { FrontDeskService } from './front-desk.service';
import { RetentionJobsService } from './retention-jobs.service';
import { AdminCustomerService, CreateCustomerDto, UpdateCustomerDto } from './admin-customer.service';
import { AdminLockPinService } from './admin-lock-pin.service';
import { AdminCatalogStaffService } from './admin-catalog-staff.service';
import { AuditLogService } from './audit-log.service';
import { AdminBranchService, CreateBranchDto, UpdateBranchDto } from './admin-branch.service';
import {
  AdminRoomService,
  CreateRoomFeatureDto,
} from './admin-room.service';

@Controller('admin')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AdminController {
  constructor(
    private readonly templates:FloorTemplateService,
    private readonly properties:PropertyService,
    private readonly frontDesk: FrontDeskService,
    private readonly closures:ClosureService,
    private readonly customerManagement: CustomerManagementService,
    private readonly bookingService: AdminBookingService,
    private readonly autoAssignService: AutoRoomAssignmentService,
    private readonly retentionService: RetentionJobsService,
    private readonly customerService: AdminCustomerService,
    private readonly lockPinService: AdminLockPinService,
    private readonly catalogStaffService: AdminCatalogStaffService,
    private readonly auditLogService: AuditLogService,
    private readonly branchService: AdminBranchService,
    private readonly roomService: AdminRoomService,
    private readonly realtimeSyncService: RealtimeSyncService,
  ) {}

  @Get('customer-requests')
  @RequirePermissions(Permission.BOOKINGS_VIEW)
  customerRequests(@CurrentStaff() staff: StaffContext, @Query('apartment_id') branch?:string) {
    const id=Number(branch);
    return this.customerManagement.staffRequests(staff.role==='admin' && Number.isSafeInteger(id) && id>0 ? {...staff,apartmentId:id} : staff);
  }

  @Put('customer-requests/:id')
  @RequirePermissions(Permission.OPERATE)
  reviewCustomerRequest(@CurrentStaff() staff: StaffContext, @Param('id', ParseIntPipe) id: number, @Body() body: ReviewCustomerRequestDto) {
    return this.customerManagement.reviewRequest(staff, id, body);
  }

  // ============================================================
  // 1. QUẢN LÝ CHI NHÁNH (BRANCHES / APARTMENT)
  // ============================================================
  @Get('nightly-policy')
  @RequirePermissions(Permission.BRANCHES_MANAGE)
  campaignData(){return this.branchService.campaignData();}

  @Put('nightly-policy')
  @RequirePermissions(Permission.BRANCHES_MANAGE)
  async saveCampaigns(@Body() data:import('@shared/night-pricing').Policy,@CurrentStaff() staff:StaffContext){
    const result=await this.branchService.saveCampaigns(data,staff.actor);
    this.realtimeSyncService.emitPostCommit('catalog.changed',0,{});
    return result;
  }

  @Get('price-zones')
  @RequirePermissions(Permission.BRANCHES_MANAGE)
  prices(){ return this.branchService.prices(); }

  @Put('price-zones')
  @RequirePermissions(Permission.BRANCHES_MANAGE)
  async savePrices(@Body() data:{rates:number[];previous:number[]},@CurrentStaff() staff:StaffContext){
    const rates=await this.branchService.setPrices(data.rates,data.previous,staff.actor);
    this.realtimeSyncService.emitPostCommit('catalog.changed',0,{});
    return rates;
  }

  @Get('branches')
  @RequirePermissions(Permission.BRANCHES_VIEW)
  async getBranches(@CurrentStaff() staff: StaffContext) {
    return this.branchService.getBranches(staff);
  }

  @Get('branches/:id')
  @RequirePermissions(Permission.BRANCHES_VIEW)
  async getBranchById(
    @Param('id', ParseIntPipe) id: number,
    @CurrentStaff() staff: StaffContext,
  ) {
    return this.branchService.getBranchById(id, staff);
  }

  @Post('branches')
  @RequirePermissions(Permission.BRANCHES_MANAGE)
  async createBranch(
    @Body() dto: CreateBranchDto,
    @CurrentStaff() staff: StaffContext,
  ) {
    const branch = await this.branchService.createBranch(dto, staff.actor);
    this.realtimeSyncService.emitPostCommit('catalog.changed', branch.id, { apartment_id: branch.id });
    return branch;
  }

  @Put('branches/:id')
  @RequirePermissions(Permission.BRANCHES_MANAGE)
  async updateBranch(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateBranchDto,
    @CurrentStaff() staff: StaffContext,
  ) {
    if(dto.operation && dto.operation!=='active') throw new BadRequestException('Hãy xem trước lịch đóng cửa.');
    const branch = await this.branchService.updateBranch(id, dto, staff.actor);
    this.realtimeSyncService.emitPostCommit('catalog.changed', id, { apartment_id: id });
    return branch;
  }

  @Post('branches/:id/activate')
  @RequirePermissions(Permission.BRANCHES_MANAGE)
  async activateBranch(
    @Param('id', ParseIntPipe) id: number,
    @CurrentStaff() staff: StaffContext,
  ) {
    return this.updateBranch(id, { operation: 'active' }, staff);
  }

  // ============================================================
  // 2. QUẢN LÝ LOẠI PHÒNG (ROOM TYPES)
  // ============================================================
  @Get('room-types')
  @RequirePermissions(Permission.ROOM_TYPES_VIEW)
  async getRoomTypes(
    @Query('apartment_id') apartmentId?: number,
    @CurrentStaff() staff?: StaffContext,
  ) {
    return this.roomService.getRoomTypes(apartmentId ? Number(apartmentId) : undefined, staff);
  }

  @Get('room-types/:id')
  @RequirePermissions(Permission.ROOM_TYPES_VIEW)
  async getRoomTypeById(
    @Param('id', ParseIntPipe) id: number,
    @CurrentStaff() staff?: StaffContext,
  ) {
    return this.roomService.getRoomTypeById(id, staff);
  }

  @Get('grades')
  @RequirePermissions(Permission.ROOM_TYPES_MANAGE)
  grades(){ return this.properties.grades(); }

  @Get('grades/:id/rooms')
  @RequirePermissions(Permission.ROOM_TYPES_MANAGE)
  gradeRooms(@Param('id', ParseIntPipe) id: number) {
    return this.properties.gradeRooms(id);
  }

  @Get('amenities')
  @RequirePermissions(Permission.ROOM_TYPES_MANAGE)
  listAmenities() {
    return this.properties.amenities();
  }

  @Post('amenities')
  @RequirePermissions(Permission.ROOM_TYPES_MANAGE)
  async createAmenity(@Body() body: { name: string; category?: string | null }, @CurrentStaff() staff: StaffContext) {
    const result = await this.properties.saveAmenity(body, staff.actor);
    this.realtimeSyncService.emitPostCommit('catalog.changed', result.id, {});
    return result;
  }

  @Put('amenities/:id')
  @RequirePermissions(Permission.ROOM_TYPES_MANAGE)
  async updateAmenity(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { name: string; category?: string | null },
    @CurrentStaff() staff: StaffContext,
  ) {
    const result = await this.properties.saveAmenity(body, staff.actor, id);
    this.realtimeSyncService.emitPostCommit('catalog.changed', id, {});
    return result;
  }

  @Put('amenities/:id/visibility')
  @RequirePermissions(Permission.ROOM_TYPES_MANAGE)
  async setAmenityVisibility(
    @Param('id', ParseIntPipe) id: number,
    @Body('is_active') isActive: boolean,
    @CurrentStaff() staff: StaffContext,
  ) {
    const result = await this.properties.setAmenityVisibility(id, isActive, staff.actor);
    this.realtimeSyncService.emitPostCommit('catalog.changed', id, {});
    return result;
  }

  @Post('grades')
  @RequirePermissions(Permission.ROOM_TYPES_MANAGE)
  @UseInterceptors(FilesInterceptor('images',maxRoomImageFiles,{limits:roomImageMultipartLimits}))
  async saveGrade(@Body() body:any,@CurrentStaff() staff:StaffContext,@Req() request:Request,@UploadedFiles() files?:IncomingRoomImage[]){
    const result=await this.properties.grade(parseRoomTypeImagePayload(body),
      prepareRoomImageUploads(files,process.env.FRONTEND_URL || request.protocol+'://'+request.get('host')),staff.actor);
    this.realtimeSyncService.emitPostCommit('catalog.changed',result.id,{});
    return result;
  }

  @Get('branches/:id/board')
  @RequirePermissions(Permission.ROOMS_VIEW)
  board(@Param('id',ParseIntPipe) id:number,@CurrentStaff() staff:StaffContext){
    return this.properties.board(id,staff);
  }

  @Put('branches/:id/configuration')
  @RequirePermissions(Permission.ROOMS_MANAGE)
  async configure(@Param('id',ParseIntPipe) id:number,@Body() data:any,@CurrentStaff() staff:StaffContext){
    const result=await this.properties.configure(id,data,staff.actor);
    this.realtimeSyncService.emitPostCommit('catalog.changed',id,{apartment_id:id});
    return result;
  }

  @Get('branches/:id/templates')
  @RequirePermissions(Permission.ROOMS_MANAGE)
  listTemplates(@Param('id',ParseIntPipe) id:number) {
    return this.templates.list(id);
  }

  @Post('branches/:id/templates')
  @RequirePermissions(Permission.ROOMS_MANAGE)
  saveTemplate(@Param('id',ParseIntPipe) id:number,@Body() data:any,@CurrentStaff() staff:StaffContext){
    return this.templates.save(id,data,staff.actor);
  }

  @Post('branches/:id/templates/:template/:step')
  @RequirePermissions(Permission.ROOMS_MANAGE)
  async useTemplate(@Param('id',ParseIntPipe) id:number,@Param('template',ParseIntPipe) template:number,
    @Param('step') step:string,@Body() data:any,@CurrentStaff() staff:StaffContext){
    if(step==='remove') return this.templates.remove(id,template,data.revision,staff.actor);
    if(!['preview','confirm'].includes(step)) throw new BadRequestException();
    const result=await this.templates.apply(id,template,data,staff.actor,step==='confirm');
    if(step==='confirm') this.realtimeSyncService.emitPostCommit('catalog.changed',id,{apartment_id:id});
    return result;
  }

  @Get('branches/:id/retirements')
  @RequirePermissions(Permission.ROOMS_MANAGE)
  retirements(@Param('id',ParseIntPipe) id:number) {
    return this.closures.retirementHistory(id);
  }

  @Put('branches/:id/retirements/:block/restore')
  @RequirePermissions(Permission.ROOMS_MANAGE)
  async restore(@Param('id',ParseIntPipe) id:number,@Param('block',ParseIntPipe) block:number,@CurrentStaff() staff:StaffContext){
    const result=await this.closures.restore(id,block,staff);
    this.realtimeSyncService.emitPostCommit('catalog.changed',id,{apartment_id:id});
    return result;
  }

  @Post('branches/:id/retirements/:step')
  @RequirePermissions(Permission.ROOMS_MANAGE)
  async retire(@Param('id',ParseIntPipe) id:number,@Param('step') step:string,@Body() data:any,@CurrentStaff() staff:StaffContext){
    if(!['preview','confirm'].includes(step)) throw new BadRequestException();
    const result=await this.closures.schedule(id,{...data,reason:'Ngừng sử dụng phòng'},staff,step==='confirm',true);
    if(step==='confirm') this.realtimeSyncService.emitPostCommit('catalog.changed',id,{apartment_id:id});
    return result;
  }

  @Put('branches/:id/reopen')
  @RequirePermissions(Permission.OPERATE)
  async reopenBranch(@Param('id',ParseIntPipe) id:number,@CurrentStaff() staff:StaffContext) {
    if(staff.apartmentId!==id) throw new ForbiddenException();
    const result=await this.branchService.updateBranch(id,{operation:'active'},staff.actor);
    this.realtimeSyncService.emitPostCommit('catalog.changed',id,{apartment_id:id});
    return result;
  }

  @Post('branches/:id/closure/:step')
  @RequirePermissions(Permission.ROOMS_STATUS_UPDATE)
  async closure(@Param('id',ParseIntPipe) id:number,@Param('step') step:string,@Body() data:any,@CurrentStaff() staff:StaffContext){
    if(!['preview','confirm'].includes(step)) throw new BadRequestException();
    const result=await this.closures.schedule(id,data,staff,step==='confirm');
    if(step==='confirm') this.realtimeSyncService.emitPostCommit('catalog.changed',id,{apartment_id:id});
    return result;
  }

  @Get('rooms/available-locks')
  @RequirePermissions(Permission.ROOMS_VIEW)
  async getAvailableLocks() {
    return this.roomService.getAvailableLocks();
  }

  @Get('rooms')
  @RequirePermissions(Permission.ROOMS_VIEW)
  async getRooms(
    @Query('apartment_id') apartmentId?: number,
    @Query('room_type_id') roomTypeId?: number,
    @Query('status') status?: 'available' | 'maintenance',
    @Query('is_hidden') isHidden?: string,
    @CurrentStaff() staff?: StaffContext,
  ) {
    return this.roomService.getRooms(
      {
        apartment_id: apartmentId ? Number(apartmentId) : undefined,
        room_type_id: roomTypeId ? Number(roomTypeId) : undefined,
        status,
        is_hidden: isHidden !== undefined ? isHidden === 'true' : undefined,
      },
      staff,
    );
  }

  @Get('rooms/:id')
  @RequirePermissions(Permission.ROOMS_VIEW)
  async getRoomById(
    @Param('id', ParseIntPipe) id: number,
    @CurrentStaff() staff: StaffContext,
  ) {
    return this.roomService.getRoomById(id, staff);
  }

  @Put('rooms/:id/housekeeping')
  @RequirePermissions(Permission.ROOMS_HOUSEKEEPING)
  async updateHousekeeping(
    @Param('id', ParseIntPipe) id: number,
    @Body('housekeeping') housekeeping: 'clean' | 'dirty',
    @CurrentStaff() staff: StaffContext,
  ) {
    return this.roomService.updateHousekeeping(id, housekeeping, staff);
  }

  @Post('rooms/:id/assign-lock')
  @RequirePermissions(Permission.ROOMS_MANAGE)
  async assignLock(
    @Param('id', ParseIntPipe) id: number,
    @Body('lock_id') lockId: number | null,
    @CurrentStaff() staff: StaffContext,
  ) {
    return this.roomService.assignLock(id, lockId !== undefined ? (lockId === null ? null : Number(lockId)) : null, staff.actor);
  }

  // Room Features
  @Get('room-features')
  @RequirePermissions(Permission.ROOMS_VIEW)
  async getRoomFeatures(@Query('onlyActive') onlyActive?: string) {
    return this.roomService.getRoomFeatures(onlyActive === '1' || onlyActive === 'true');
  }

  @Post('room-features')
  @RequirePermissions(Permission.ROOMS_MANAGE)
  async createRoomFeature(
    @Body() dto: CreateRoomFeatureDto,
    @CurrentStaff() staff: StaffContext,
  ) {
    return this.roomService.createRoomFeature(dto, staff.actor);
  }

  @Put('room-features/:id')
  @RequirePermissions(Permission.ROOMS_MANAGE)
  async updateRoomFeature(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: Partial<CreateRoomFeatureDto>,
    @CurrentStaff() staff: StaffContext,
  ) {
    return this.roomService.updateRoomFeature(id, dto, staff.actor);
  }

  @Post('room-features/:id/toggle')
  @RequirePermissions(Permission.ROOMS_MANAGE)
  async toggleRoomFeature(
    @Param('id', ParseIntPipe) id: number,
    @CurrentStaff() staff: StaffContext,
  ) {
    return this.roomService.toggleRoomFeature(id, staff.actor);
  }

  // Room Blocks (Lịch bảo trì)
  @Get('rooms/:id/blocks')
  @RequirePermissions(Permission.ROOMS_VIEW)
  async getRoomBlocks(@Param('id', ParseIntPipe) id: number, @CurrentStaff() staff: StaffContext) {
    await this.roomService.getRoomById(id, staff);
    return this.roomService.getRoomBlocks(id);
  }

  // ============================================================
  // 4. QUẢN LÝ ĐƠN ĐẶT PHÒNG (BOOKINGS MANAGEMENT)
  // ============================================================
  @Get('bookings/date-counts')
  @RequirePermissions(Permission.BOOKINGS_VIEW)
  async getDateCounts(@Query('apartment_id') apartmentId?: number) {
    return this.bookingService.getDateCounts(apartmentId ? Number(apartmentId) : undefined);
  }

  @Get('bookings')
  @RequirePermissions(Permission.BOOKINGS_VIEW)
  async getBookings(
    @Query('tab') tab?: 'maintenance_pending' | 'pending_payment' | 'confirmed' | 'expired' | 'cancelled',
    @Query('sub_status') subStatus?: any,
    @Query('apartment_id') apartmentId?: number,
    @Query('booking_type') bookingType?: any,
    @Query('check_in_from') checkInFrom?: string,
    @Query('check_in_to') checkInTo?: string,
    @Query('room_type_id') roomTypeId?: number,
    @Query('source') source?: any,
    @Query('is_waiting_info') isWaitingInfo?: string,
    @Query('search') search?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('sort_by') sortBy?: string,
    @Query('sort_order') sortOrder?: 'ASC' | 'DESC',
    @Query('dateView') dateView?: 'all' | 'today' | 'checkin_today' | 'checkout_today' | 'upcoming',
    @Query('dateSub') dateSub?: any,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @CurrentStaff() staff?: StaffContext,
  ) {
    const staffInfo = {
      id: staff?.staffId || 1,
      role: (staff?.role || 'admin') as any,
      apartment_id: staff?.apartmentId ?? null,
      full_name: staff?.actor || 'Admin',
    };

    return this.bookingService.getBookings(
      {
        tab: tab || 'pending_payment',
        sub_status: subStatus,
        apartment_id: apartmentId ? Number(apartmentId) : undefined,
        booking_type: bookingType,
        check_in_from: checkInFrom,
        check_in_to: checkInTo,
        room_type_id: roomTypeId ? Number(roomTypeId) : undefined,
        source,
        is_waiting_info: isWaitingInfo === 'true',
        search,
        page: page ? Number(page) : 1,
        limit: limit ? Number(limit) : 15,
        sort_by: sortBy,
        sort_order: sortOrder,
        dateView,
        dateSub,
        from,
        to,
      },
      staffInfo
    );
  }

  @Get('bookings/realtime-alerts')
  @RequirePermissions(Permission.BOOKINGS_VIEW)
  async getBookingRealtimeAlerts(@CurrentStaff() staff: StaffContext) {
    const staffInfo = {
      id: staff?.staffId || 1,
      role: (staff?.role || 'admin') as any,
      apartment_id: staff?.apartmentId ?? null,
      full_name: staff?.actor || 'Staff',
    };
    return this.bookingService.getRealtimeAlerts(staffInfo);
  }

  @Post('branches/:id/front-desk/offers')
  @RequirePermissions(Permission.OPERATE)
  async frontDeskOffers(@Param('id',ParseIntPipe) id:number,@Body() body:any,@CurrentStaff() staff:StaffContext) {
    return this.frontDesk.offers(id,body,staff);
  }

  @Get('branches/:id/front-desk/arrival-warnings')
  @RequirePermissions(Permission.ROOMS_VIEW)
  async arrivalWarnings(@Param('id',ParseIntPipe) id:number,@CurrentStaff() staff:StaffContext) {
    return this.frontDesk.arrivalWarnings(id,staff);
  }

  @Post('branches/:id/front-desk/hourly')
  @RequirePermissions(Permission.OPERATE)
  async startHourly(@Param('id',ParseIntPipe) id:number,@Body() body:any,@CurrentStaff() staff:StaffContext) {
    return this.frontDesk.startHourly(id,body,staff);
  }

  @Get('bookings/:id/hourly-checkout')
  @RequirePermissions(Permission.BOOKINGS_VIEW)
  async quoteHourlyCheckout(@Param('id',ParseIntPipe) id:number,@CurrentStaff() staff:StaffContext) {
    return this.frontDesk.quoteCheckout(id,staff);
  }

  @Post('bookings/:id/hourly-checkout')
  @RequirePermissions(Permission.OPERATE)
  async finishHourly(@Param('id',ParseIntPipe) id:number,@Body() body:any,@CurrentStaff() staff:StaffContext) {
    return this.frontDesk.finishHourly(id,body,staff);
  }

  @Post('bookings/calculate-quote')
  @RequirePermissions(Permission.OPERATE)
  async calculateQuote(@Body() body: any) {
    return this.bookingService.calculateQuote({
      apartment_id: Number(body.apartment_id),
      room_type_id: Number(body.room_type_id),
      check_in: body.check_in,
      check_out: body.check_out,
      adults: Number(body.adults || 1),
      children: Number(body.children || 0),
      booking_type: body.booking_type,
    });
  }

  @Post('bookings/voucher-preview')
  @RequirePermissions(Permission.OPERATE)
  async previewBookingVoucher(@Body() body: { code: string; order_value: number }) {
    return this.bookingService.previewWalkInVoucher(body?.code, Number(body?.order_value || 0));
  }

  @Post('bookings/manual-hold')
  @RequirePermissions(Permission.OPERATE)
  async manualHoldBooking(@Body() body: any, @CurrentStaff() staff: StaffContext) {
    const staffInfo = {
      id: staff?.staffId || 1,
      role: (staff?.role || 'admin') as any,
      apartment_id: staff?.apartmentId ?? null,
      full_name: staff?.actor || 'Staff',
    };
    return this.bookingService.holdManualBooking(body, staffInfo);
  }

  @Get('bookings/:id')
  @RequirePermissions(Permission.BOOKINGS_VIEW)
  async getBookingDetail(@Param('id', ParseIntPipe) id: number, @CurrentStaff() staff: StaffContext) {
    const staffInfo = {
      id: staff?.staffId || 1,
      role: (staff?.role || 'admin') as any,
      apartment_id: staff?.apartmentId ?? null,
      full_name: staff?.actor || 'Staff',
    };
    return this.bookingService.getBookingDetail(id, staffInfo);
  }

  @Get('bookings/:id/guests/:guestId/doc-image')
  @RequirePermissions(Permission.DOCS_VIEW_UNMASKED)
  async getGuestDocSignedUrl(
    @Param('id', ParseIntPipe) id: number,
    @Param('guestId', ParseIntPipe) guestId: number,
    @Query('side') side: 'front' | 'back' = 'front',
    @CurrentStaff() staff: StaffContext,
  ) {
    const staffInfo = {
      id: staff?.staffId || 1,
      role: (staff?.role || 'admin') as any,
      apartment_id: staff?.apartmentId ?? null,
      full_name: staff?.actor || 'Admin',
    };
    return this.bookingService.getSignedDocumentUrl(id, guestId, side, staffInfo);
  }

  @Post('bookings/:id/record-payment')
  @RequirePermissions(Permission.OPERATE)
  async recordCounterPayment(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: any,
    @CurrentStaff() staff: StaffContext,
  ) {
    const staffInfo = {
      id: staff?.staffId || 1,
      role: (staff?.role || 'admin') as any,
      apartment_id: staff?.apartmentId ?? null,
      full_name: staff?.actor || 'Staff',
    };
    return this.bookingService.recordCounterPayment(
      id,
      {
        amount: Number(body.amount),
        payment_method: body.payment_method || 'counter_cash',
        note: body.note,
        room_ids: Array.isArray(body.room_ids) ? body.room_ids.map((id: any) => Number(id)).filter((id: number) => id > 0) : undefined,
      },
      staffInfo
    );
  }

  @Post('bookings/:id/fill-guests')
  @RequirePermissions(Permission.OPERATE)
  async fillGuestInfo(
    @Param('id', ParseIntPipe) id: number,
    @Body('guests') guests: any[],
    @CurrentStaff() staff: StaffContext,
  ) {
    const staffInfo = {
      id: staff?.staffId || 1,
      role: (staff?.role || 'admin') as any,
      apartment_id: staff?.apartmentId ?? null,
      full_name: staff?.actor || 'Staff',
    };
    return this.bookingService.fillGuestInfo(id, guests || [], staffInfo);
  }

  @Put('bookings/:id/guests')
  @RequirePermissions(Permission.OPERATE)
  async updateBookingGuests(
    @Param('id', ParseIntPipe) id: number,
    @Body('guests') guests: any[],
    @CurrentStaff() staff: StaffContext,
  ) {
    const staffInfo = {
      id: staff?.staffId || 1,
      role: (staff?.role || 'admin') as any,
      apartment_id: staff?.apartmentId ?? null,
      full_name: staff?.actor || 'Staff',
    };
    return this.bookingService.updateBookingGuests(id, guests || [], staffInfo);
  }

  @Put('bookings/:id')
  @RequirePermissions(Permission.OPERATE)
  async editBooking(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: any,
    @CurrentStaff() staff: StaffContext,
  ) {
    const staffInfo = {
      id: staff?.staffId || 1,
      role: (staff?.role || 'admin') as any,
      apartment_id: staff?.apartmentId ?? null,
      full_name: staff?.actor || 'Staff',
    };
    return this.bookingService.editBooking(id, body, staffInfo);
  }

  @Put('bookings/:id/edit-details')
  @RequirePermissions(Permission.OPERATE)
  async editBookingDetails(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: any,
    @CurrentStaff() staff: StaffContext,
  ) {
    const staffInfo = {
      id: staff?.staffId || 1,
      role: (staff?.role || 'admin') as any,
      apartment_id: staff?.apartmentId ?? null,
      full_name: staff?.actor || 'Staff',
    };
    return this.bookingService.editBookingDetails(id, body, staffInfo);
  }

  @Post('bookings/:id/maintenance-refund/:step')
  @RequirePermissions(Permission.OPERATE)
  async maintenanceRefund(@Param('id', ParseIntPipe) id:number,@Param('step') step:string,
    @Body() body:any,@CurrentStaff() staff:StaffContext) {
    if(!['preview','confirm'].includes(step)) throw new BadRequestException();
    const result=await this.closures.careRefund(id,staff,body,step==='confirm');
    if(step==='confirm') this.realtimeSyncService.emitPostCommit('booking.updated',id,{});
    return result;
  }

  @Put('bookings/:id/change-room')
  @RequirePermissions(Permission.OPERATE)
  async changeBookingRoom(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: any,
    @CurrentStaff() staff: StaffContext,
  ) {
    const staffInfo = {
      id: staff?.staffId || 1,
      role: (staff?.role || 'admin') as any,
      apartment_id: staff?.apartmentId ?? null,
      full_name: staff?.actor || 'Staff',
    };
    return this.bookingService.changeBookingRoom(id, body, staffInfo);
  }

  @Post('bookings/:id/cancel')
  @RequirePermissions(Permission.OPERATE)
  async cancelBooking(
    @Param('id', ParseIntPipe) id: number,
    @Body('reason') reason: string,
    @CurrentStaff() staff: StaffContext,
  ) {
    const staffInfo = {
      id: staff?.staffId || 1,
      role: (staff?.role || 'admin') as any,
      apartment_id: staff?.apartmentId ?? null,
      full_name: staff?.actor || 'Staff',
    };
    return this.bookingService.cancelBooking(id, reason, staffInfo);
  }

  @Post('bookings/:id/cancel-unpaid')
  @RequirePermissions(Permission.OPERATE)
  async cancelUnpaidBooking(
    @Param('id', ParseIntPipe) id: number,
    @Body('reason') reason: string,
    @CurrentStaff() staff: StaffContext,
  ) {
    const staffInfo = {
      id: staff?.staffId || 1,
      role: (staff?.role || 'admin') as any,
      apartment_id: staff?.apartmentId ?? null,
      full_name: staff?.actor || 'Staff',
    };
    return this.bookingService.cancelBooking(id, reason || 'Hủy đơn giữ chỗ chưa thanh toán', staffInfo);
  }

  @Post('bookings/:id/extend-hold')
  @RequirePermissions(Permission.OPERATE)
  async extendHoldTime(
    @Param('id', ParseIntPipe) id: number,
    @CurrentStaff() staff: StaffContext,
  ) {
    const staffInfo = {
      id: staff?.staffId || 1,
      role: (staff?.role || 'admin') as any,
      apartment_id: staff?.apartmentId ?? null,
      full_name: staff?.actor || 'Staff',
    };
    return this.bookingService.extendHold(id, staffInfo);
  }

  @Put('bookings/:id/guests/:guestId/birth-cert')
  @RequirePermissions(Permission.OPERATE)
  async toggleGuestBirthCert(
    @Param('id', ParseIntPipe) id: number,
    @Param('guestId', ParseIntPipe) guestId: number,
    @Body() body: { verified: boolean },
    @CurrentStaff() staff: StaffContext,
  ) {
    const staffInfo = {
      id: staff?.staffId || 1,
      role: (staff?.role || 'admin') as any,
      apartment_id: staff?.apartmentId ?? null,
      full_name: staff?.actor || 'Staff',
    };
    return this.bookingService.toggleGuestBirthCert(id, guestId, Boolean(body?.verified), staffInfo);
  }

  @Post('bookings/:id/check-in')
  @RequirePermissions(Permission.OPERATE)
  async checkIn(@Param('id', ParseIntPipe) id: number, @CurrentStaff() staff: StaffContext) {
    const staffInfo = {
      id: staff?.staffId || 1,
      role: (staff?.role || 'admin') as any,
      apartment_id: staff?.apartmentId ?? null,
      full_name: staff?.actor || 'Staff',
    };
    return this.bookingService.checkIn(id, staffInfo);
  }

  @Post('bookings/:id/check-out')
  @RequirePermissions(Permission.OPERATE)
  async checkOut(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { compensation_amount?: number; compensation_reason?: string; payment_method?: 'counter_cash' | 'bank_transfer' | 'wallet' },
    @CurrentStaff() staff: StaffContext,
  ) {
    const staffInfo = {
      id: staff?.staffId || 1,
      role: (staff?.role || 'admin') as any,
      apartment_id: staff?.apartmentId ?? null,
      full_name: staff?.actor || 'Staff',
    };
    return this.bookingService.checkOut(id, staffInfo, body);
  }

  @Post('bookings/expire-overdue-holds')
  @RequirePermissions(Permission.BOOKINGS_SUPERVISE)
  async expireOverdueHolds() {
    return this.bookingService.expireOverdueHolds();
  }

  // ============================================================
  // REALTIME SYNCHRONIZATION: SSE STREAM & POLLING FALLBACK
  // ============================================================
  @Sse('events/stream')
  @RequirePermissions(Permission.BOOKINGS_VIEW)
  streamEvents(
    @Query('apartment_id') apartmentId?: number,
    @Query('customer_id') customerId?: number,
    @CurrentStaff() staff?: StaffContext,
  ) {
    const isStaff = !!staff;
    const staffApartmentId = staff && staff.role !== 'admin' ? staff.apartmentId || undefined : (apartmentId ? Number(apartmentId) : undefined);
    return this.realtimeSyncService.getEventStream({
      apartment_id: staffApartmentId,
      customer_id: customerId ? Number(customerId) : undefined,
      isStaff,
    });
  }

  @Get('events/poll')
  @RequirePermissions(Permission.BOOKINGS_VIEW)
  pollEvents(
    @Query('since') since?: string,
    @Query('apartment_id') apartmentId?: number,
    @Query('customer_id') customerId?: number,
    @CurrentStaff() staff?: StaffContext,
  ) {
    const scopedApartmentId = staff && staff.role !== 'admin'
      ? staff.apartmentId
      : apartmentId ? Number(apartmentId) : undefined;
    return this.realtimeSyncService.pollEvents(
      since,
      scopedApartmentId,
      customerId ? Number(customerId) : undefined,
      true,
    );
  }

  // ============================================================
  // 5. GÁN PHÒNG TỰ ĐỘNG & BẢO TRÌ PHÒNG
  // ============================================================
  @Post('rooms/auto-assign-on-payment/:bookingId')
  @RequirePermissions(Permission.ROOMS_MANAGE)
  async triggerAutoAssign(@Param('bookingId', ParseIntPipe) bookingId: number, @Req() req: any) {
    const actor: string = req.staffActor || 'system_payment';
    return this.autoAssignService.assignRoomsOnPaymentSuccess(bookingId, actor);
  }

  @Put('branches/:id/maintenance/end')
  @RequirePermissions(Permission.OPERATE)
  async endSelectedMaintenance(@Param('id', ParseIntPipe) id:number, @Body() body:{room_ids:number[]}, @CurrentStaff() staff:StaffContext) {
    if (staff.role !== 'manager' || staff.apartmentId !== id) throw new ForbiddenException();
    const result = await this.autoAssignService.endSelected(id, body.room_ids, staff.actor);
    this.realtimeSyncService.emitPostCommit('catalog.changed', id, {apartment_id:id});
    return result;
  }

  @Put('rooms/:id/maintenance')
  @RequirePermissions(Permission.OPERATE)
  async setRoomMaintenance(
    @Param('id', ParseIntPipe) roomId: number,
    @Body() body: { enabled?: boolean; reason?: string },
    @Req() req: any,
  ) {
    if(body.enabled!==false) throw new BadRequestException('Hãy xem trước lịch bảo trì.');
    const room = await this.roomService.getRoomById(roomId, req.staffContext);
    const result = await this.autoAssignService.handleRoomMaintenance(roomId,false,req.staffActor,body.reason);
    this.realtimeSyncService.emitPostCommit('catalog.changed', room.apartment_id, { apartment_id: room.apartment_id });
    return result;
  }

  @Put('rooms/:id/blocks/:blockId/end')
  @RequirePermissions(Permission.OPERATE)
  async finishBlock(@Param('id',ParseIntPipe) id:number,@Param('blockId',ParseIntPipe) blockId:number,@CurrentStaff() staff:StaffContext){
    const result = await this.closures.finishBlock(id,blockId,staff);
    this.realtimeSyncService.emitPostCommit('catalog.changed', result.apartment_id, { apartment_id: result.apartment_id });
    return result;
  }

  @Get('rooms/emergency-alerts')
  @RequirePermissions(Permission.ALERTS_VIEW)
  async getEmergencyAlerts() {
    return this.autoAssignService.getEmergencyAlerts();
  }

  @Post('rooms/emergency-alerts/:alertId/dismiss')
  @RequirePermissions(Permission.ALERTS_VIEW)
  async dismissEmergencyAlert(@Param('alertId') alertId: string) {
    return this.autoAssignService.dismissAlert(alertId);
  }

  // ============================================================
  // 6. DUYỆT GIẤY TỜ (VERIFICATION QUEUE - MENU RIÊNG)
  // ============================================================
  @Get('verification/queue')
  @RequirePermissions(Permission.VERIFICATION_REVIEW)
  async getVerificationQueue() {
    return this.bookingService.getVerificationQueue();
  }

  @Post('verification/review')
  @RequirePermissions(Permission.OPERATE)
  async reviewGuestDocument(
    @Body()
    body: {
      booking_id: number;
      guest_id: number;
      decision: 'passed' | 'rejected';
      notes?: string;
      corrected_data?: { name?: string; date_of_birth?: string; doc_number?: string };
    },
    @Req() req: any,
  ) {
    const reviewedBy: string = req.staffActor || 'staff_reviewer';
    return this.bookingService.reviewGuestDocument(
      body.booking_id,
      body.guest_id,
      body.decision,
      reviewedBy,
      body.notes,
      body.corrected_data,
    );
  }

  @Get('verification/guest/:guestId/unmasked')
  @RequirePermissions(Permission.DOCS_VIEW_UNMASKED)
  async getUnmaskedGuestDoc(@Param('guestId', ParseIntPipe) guestId: number, @Req() req: any) {
    const actor: string = req.staffActor || 'staff';
    return this.bookingService.getUnmaskedGuestDoc(guestId, actor);
  }

  @Get('verification/guest/:guestId/signed-doc-url')
  @RequirePermissions(Permission.VERIFICATION_REVIEW)
  async getSignedDocUrl(
    @Param('guestId', ParseIntPipe) guestId: number,
    @Query('type') type: 'front' | 'back' = 'front',
    @Query('url') rawUrl: string,
    @Req() req: any,
  ) {
    const actor: string = req.staffActor || 'staff';
    const signedUrl = this.retentionService.generateSignedDocUrl(guestId, type, actor, rawUrl);
    return { signed_url: signedUrl };
  }

  // ============================================================
  // 7. VÒNG ĐỜI DỮ LIỆU & STORAGE PRIVACY (RETENTION JOBS)
  // ============================================================
  @Get('retention/dashboard')
  @RequirePermissions(Permission.RETENTION_VIEW_JOBS)
  async getRetentionDashboard() {
    return this.retentionService.getRetentionDashboardStats();
  }

  @Post('retention/run-photo-cleanup')
  @RequirePermissions(Permission.RETENTION_CONFIGURE)
  async runPhotoCleanupJob(@Req() req: any) {
    const actor: string = req.staffActor || 'manual_trigger';
    return this.retentionService.runPhotoCleanupJob(actor);
  }

  @Get('retention/config')
  @RequirePermissions(Permission.RETENTION_VIEW_JOBS)
  async getRetentionConfig() {
    return this.retentionService.getConfig();
  }

  @Put('retention/config')
  @RequirePermissions(Permission.RETENTION_CONFIGURE)
  async updateRetentionConfig(@Body() body: any, @Req() req: any) {
    const actor: string = req.staffActor || 'admin_user';
    return this.retentionService.updateConfig(body, actor);
  }

  // ============================================================
  // 8. QUẢN LÝ KHÁCH HÀNG (CUSTOMER MANAGEMENT)
  // ============================================================
  @Get('customers')
  @RequirePermissions(Permission.CUSTOMERS_VIEW)
  async getCustomers(
    @Query('search') search?: string,
    @Query('status') status?: 'all' | 'active' | 'hidden' | 'blocked',
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.customerService.getCustomers({
      search,
      status,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
    });
  }

  @Get('customers/:id')
  @RequirePermissions(Permission.CUSTOMERS_VIEW)
  async getCustomerById(@Param('id', ParseIntPipe) id: number) {
    return this.customerService.getCustomerById(id);
  }

  @Post('customers')
  @RequirePermissions(Permission.CUSTOMERS_MANAGE)
  async createCustomer(
    @Body() dto: CreateCustomerDto,
    @CurrentStaff() staff: StaffContext,
  ) {
    return this.customerService.createCustomer(dto, staff.actor);
  }

  @Put('customers/:id')
  @RequirePermissions(Permission.CUSTOMERS_MANAGE)
  async updateCustomer(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCustomerDto,
    @CurrentStaff() staff: StaffContext,
  ) {
    return this.customerService.updateCustomer(id, dto, staff.actor);
  }

  @Post('customers/:id/toggle-hide')
  @RequirePermissions(Permission.CUSTOMERS_MANAGE)
  async toggleHideCustomer(
    @Param('id', ParseIntPipe) id: number,
    @Body('is_hidden') isHidden: boolean,
    @CurrentStaff() staff: StaffContext,
  ) {
    return this.customerService.toggleHideCustomer(id, Boolean(isHidden), staff.actor);
  }

  @Get('customers/:id/history')
  @RequirePermissions(Permission.CUSTOMERS_VIEW)
  async getCustomerHistory(
    @Param('id', ParseIntPipe) id: number,
    @CurrentStaff() staff: StaffContext,
  ) {
    return this.customerService.getCustomerBookingHistory(id, staff);
  }

  @Put('customers/:id/block')
  @RequirePermissions(Permission.CUSTOMERS_MANAGE)
  async toggleBlockCustomer(
    @Param('id', ParseIntPipe) id: number,
    @Body('block') block: boolean,
    @Body('reason') reason: string,
    @Req() req: any,
  ) {
    const actor: string = req.staffActor || 'staff';
    return this.customerService.toggleBlockCustomer(id, block, reason, actor);
  }

  @Post('customers/merge/preview')
  @RequirePermissions(Permission.CUSTOMERS_MANAGE)
  previewMerge(@Body() data:any, @CurrentStaff() staff:StaffContext) {
    return this.customerService.mergeDuplicateAccounts(data,staff,false);
  }

  @Post('customers/merge')
  @RequirePermissions(Permission.CUSTOMERS_MANAGE)
  mergeDuplicateAccounts(@Body() data:any, @CurrentStaff() staff:StaffContext) {
    return this.customerService.mergeDuplicateAccounts(data,staff,true);
  }

  @Post('customers/:id/resend-invite')
  @RequirePermissions(Permission.CUSTOMERS_MANAGE)
  async resendActivationInvite(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
    const actor: string = req.staffActor || 'staff';
    return this.customerService.resendActivationInvite(id, actor);
  }

  // ============================================================
  // 9. MÃ KHÓA THÔNG MINH (LOCK PINS MANAGEMENT)
  // ============================================================
  @Get('locks/pins')
  @RequirePermissions(Permission.LOCKS_VIEW)
  async getLockPins(@Query('status') status?: string, @Query('search') search?: string) {
    return this.lockPinService.getLockPins({ status, search });
  }

  @Post('locks/pins/issue')
  @RequirePermissions(Permission.LOCKS_MANAGE)
  async issueOrRegeneratePin(
    @Body('booking_id') bookingId: number,
    @Body('lock_id') lockId: number,
    @Req() req: any,
  ) {
    const actor: string = req.staffActor || 'staff';
    return this.lockPinService.issueOrRegeneratePin(Number(bookingId), Number(lockId), actor);
  }

  @Post('locks/pins/revoke')
  @RequirePermissions(Permission.LOCKS_MANAGE)
  async revokePin(
    @Body('booking_id') bookingId: number,
    @Body('reason') reason: string,
    @Req() req: any,
  ) {
    const actor: string = req.staffActor || 'staff';
    return this.lockPinService.revokePin(Number(bookingId), reason || 'Thu hồi thủ công', actor);
  }

  @Post('locks/pins/resend-email')
  @RequirePermissions(Permission.LOCKS_MANAGE)
  async resendPinEmail(@Body('booking_id') bookingId: number, @Req() req: any) {
    const actor: string = req.staffActor || 'staff';
    return this.lockPinService.resendPinEmail(Number(bookingId), actor);
  }

  // ============================================================
  // 10. DANH MỤC & CẤU HÌNH HỆ THỐNG (CATALOG & STAFF & AUDIT)
  // ============================================================
  @Get('catalog/room-types')
  @RequirePermissions(Permission.CATALOG_VIEW)
  async getCatalogRoomTypes() {
    return this.catalogStaffService.getRoomTypes();
  }

  @Get('catalog/prices')
  @RequirePermissions(Permission.CATALOG_VIEW)
  async getPrices() {
    return this.catalogStaffService.getPrices();
  }

  @Post('catalog/prices')
  @RequirePermissions(Permission.CATALOG_MANAGE)
  async savePrice(@Body() body: any, @Req() req: any) {
    const actor: string = req.staffActor || 'admin_user';
    return this.catalogStaffService.savePrice(body, actor);
  }

  @Get('catalog/extra-fees')
  @RequirePermissions(Permission.CATALOG_VIEW)
  async getExtraFees() {
    return this.catalogStaffService.getExtraFees();
  }

  @Post('catalog/extra-fees')
  @RequirePermissions(Permission.CATALOG_MANAGE)
  async saveExtraFee(@Body() body: any, @Req() req: any) {
    const actor: string = req.staffActor || 'admin_user';
    return this.catalogStaffService.saveExtraFee(body, actor);
  }

  @Get('catalog/vouchers')
  @RequirePermissions(Permission.CATALOG_VIEW)
  async getVouchers() {
    return this.catalogStaffService.getVouchers();
  }

  @Post('catalog/vouchers')
  @RequirePermissions(Permission.CATALOG_MANAGE)
  async saveVoucher(@Body() body: any, @Req() req: any) {
    const actor: string = req.staffActor || 'admin_user';
    return this.catalogStaffService.saveVoucher(body, actor);
  }

  @Get('catalog/services')
  @RequirePermissions(Permission.CATALOG_VIEW)
  async getServices() {
    return this.catalogStaffService.getServices();
  }

  @Post('catalog/services')
  @RequirePermissions(Permission.CATALOG_MANAGE)
  async saveService(@Body() body: any, @Req() req: any) {
    const actor: string = req.staffActor || 'admin_user';
    return this.catalogStaffService.saveService(body, actor);
  }

  @Get('staff')
  @RequirePermissions(Permission.STAFF_MANAGE)
  async getStaffList() {
    return this.catalogStaffService.getStaffList();
  }

  @Put('staff/:id')
  @RequirePermissions(Permission.STAFF_MANAGE)
  async updateStaff(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { role_id?: number; is_blocked?: boolean },
    @Req() req: any,
  ) {
    const role: StaffRole = req.staffRole || 'admin';
    const actor: string = req.staffActor || 'admin_user';
    return this.catalogStaffService.updateStaffRoleOrBlock(id, body, role, actor);
  }

  @Get('reviews')
  @RequirePermissions(Permission.BOOKINGS_VIEW)
  async getReviews(
    @Query('apartment_id') apartmentId?: number,
    @Query('rating') rating?: number,
    @Query('search') search?: string,
    @Query('include_hidden') includeHidden?: string,
    @CurrentStaff() staff?: StaffContext,
  ) {
    const scopedApt = staff && staff.role !== 'admin' ? (staff.apartmentId || 1) : (apartmentId ? Number(apartmentId) : undefined);
    return this.catalogStaffService.getReviews({
      apartment_id: scopedApt,
      rating: rating ? Number(rating) : undefined,
      search,
      include_hidden: includeHidden === 'true' || includeHidden === '1',
    });
  }

  @Put('reviews/:id/reply')
  @RequirePermissions(Permission.BOOKINGS_VIEW)
  async replyReview(
    @Param('id', ParseIntPipe) id: number,
    @Body('staff_reply') staffReply: string,
    @CurrentStaff() staff: StaffContext,
  ) {
    return this.catalogStaffService.replyReview(id, staffReply, staff);
  }

  @Put('reviews/:id/visibility')
  @RequirePermissions(Permission.BOOKINGS_VIEW)
  async toggleReviewVisibility(
    @Param('id', ParseIntPipe) id: number,
    @Body('is_hidden', ParseBoolPipe) isHidden: boolean,
    @CurrentStaff() staff: StaffContext,
  ) {
    return this.catalogStaffService.toggleReviewVisibility(id, isHidden, staff);
  }

  @Get('audit-logs')
  @RequirePermissions(Permission.AUDIT_VIEW)
  async getAuditLogs(
    @Query('actor') actor?: string,
    @Query('entity_type') entityType?: string,
    @Query('action') action?: string,
    @Query('from_date') fromDate?: string,
    @Query('to_date') toDate?: string,
    @Query('limit') limit?: number,
    @Query('offset') offset?: number,
  ) {
    return this.auditLogService.queryLogs({
      actor,
      entity_type: entityType,
      action,
      from_date: fromDate,
      to_date: toDate,
      limit,
      offset,
    });
  }
}
