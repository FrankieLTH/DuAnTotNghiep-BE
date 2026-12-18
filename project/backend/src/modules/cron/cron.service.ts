import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AdminBookingService } from '../admin/admin-booking.service';
import { RetentionJobsService } from '../admin/retention-jobs.service';

@Injectable()
export class CronService {
  private readonly logger = new Logger(CronService.name);

  constructor(
    private readonly adminBookingService: AdminBookingService,
    private readonly retentionService: RetentionJobsService,
  ) {}

  // A scheduled departure is not evidence of checkout. Only expire unpaid holds.
  /**
   * 2. Quét đơn giữ chỗ quá hạn 30 phút (hold_expires_at < now)
   * Chuyển trạng thái sang expired và nhả phòng giữ chỗ
   */
  @Cron(CronExpression.EVERY_MINUTE)
  async handleExpireOverdueHolds() {
    try {
      await this.adminBookingService.expireOverdueHolds();
    } catch (err: any) {
      this.logger.error(`Error in handleExpireOverdueHolds: ${err.message}`);
    }
  }

  /**
   * 3. Xóa ảnh CCCD sau khi khách check-out (chạy mỗi giờ)
   */
  @Cron(CronExpression.EVERY_HOUR)
  async handlePhotoCleanupJob() {
    try {
      this.logger.log('Running photo cleanup job for checked-out bookings...');
      await this.retentionService.runPhotoCleanupJob('system_cron_hourly');
    } catch (err: any) {
      this.logger.error(`Error in handlePhotoCleanupJob: ${err.message}`);
    }
  }

  // Calendar retention is run by the external encrypted backup timer.
}
