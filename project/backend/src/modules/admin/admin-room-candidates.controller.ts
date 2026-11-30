import { Controller, Get, Param, ParseIntPipe, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { CurrentStaff } from '../../common/decorators/current-staff.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Permission, StaffContext } from '../../common/config/permissions.config';
import { AdminRoomCandidatesService } from './admin-room-candidates.service';

@Controller('admin')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AdminRoomCandidatesController {
  constructor(private readonly candidates: AdminRoomCandidatesService) {}

  @Get('bookings/:id/room-candidates')
  @RequirePermissions(Permission.BOOKINGS_VIEW)
  list(
    @Param('id', ParseIntPipe) bookingId: number,
    @CurrentStaff() staff: StaffContext,
    @Query('room_type_id') roomTypeId?: string,
  ) {
    return this.candidates.getCandidates(bookingId, staff, roomTypeId ? Number(roomTypeId) : undefined);
  }
}