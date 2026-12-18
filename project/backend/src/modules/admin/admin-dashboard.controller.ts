import { ForbiddenException, Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { CurrentStaff } from '../../common/decorators/current-staff.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Permission, StaffContext } from '../../common/config/permissions.config';
import { AdminService, DashboardPeriod } from './admin.service';

const PERIODS: DashboardPeriod[] = ['week', 'month', 'quarter', 'year', 'all'];

@Controller('admin')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AdminDashboardController {
  constructor(private readonly adminService: AdminService) {}

  @Get('dashboard-stats')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions(Permission.BOOKINGS_VIEW)
  stats(
    @CurrentStaff() staff: StaffContext,
    @Query('period') periodRaw?: string,
    @Query('apartment_id') apartmentIdRaw?: string,
  ) {
    const period = PERIODS.includes(periodRaw as DashboardPeriod)
      ? (periodRaw as DashboardPeriod)
      : 'week';
    if ((staff.role==='manager' && !staff.apartmentId)) throw new ForbiddenException();
    const requestedBranch = Number(apartmentIdRaw || 0);
    const apartmentId = staff.role === 'manager'
      ? staff.apartmentId
      : (Number.isFinite(requestedBranch) && requestedBranch > 0 ? requestedBranch : null);
    return this.adminService.getDashboardStats(period, apartmentId);
  }
}