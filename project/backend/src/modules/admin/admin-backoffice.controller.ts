import { Body, Controller, Param, ParseIntPipe, Post, Put, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { CurrentStaff } from '../../common/decorators/current-staff.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Permission, StaffContext } from '../../common/config/permissions.config';
import { AdminCatalogStaffService } from './admin-catalog-staff.service';

@Controller('admin')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermissions(Permission.STAFF_MANAGE)
export class AdminBackofficeController {
  constructor(private readonly catalogStaffService: AdminCatalogStaffService) {}

  @Post('staff')
  createStaff(@Body() body: any, @CurrentStaff() staff: StaffContext) {
    return this.catalogStaffService.createStaff(body, staff.actor);
  }

  @Put('staff/:id/profile')
  updateStaffProfile(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: any,
    @CurrentStaff() staff: StaffContext,
  ) {
    return this.catalogStaffService.updateStaffProfile(id, body, staff.actor);
  }

  @Post('staff/:id/reset-password')
  resetStaffPassword(@Param('id', ParseIntPipe) id: number, @CurrentStaff() staff: StaffContext) {
    return this.catalogStaffService.resetStaffPassword(id, staff.actor);
  }
}