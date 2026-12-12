// ============================================================================
// [VIVI-LOCKED] Khu vực code thuộc về AI Vivi (xem docs/VIVI-PLAN.md).
// KHÔNG chỉnh sửa, xóa, tái sử dụng hoặc gọi tới phần này nếu không được yêu cầu
// thực hiện theo VIVI-PLAN.md.
// ============================================================================

import { Module } from '@nestjs/common';
import { RoomsModule } from '../rooms/rooms.module';
import { CustomerModule } from '../customer/customer.module';
import { AIService } from './ai.service';
import { AIController } from './ai.controller';
import { ViviItineraryService } from './vivi-itinerary';
import { ViviSessions } from './vivi-sessions';

@Module({
  imports: [RoomsModule, CustomerModule],
  providers: [AIService, ViviItineraryService, ViviSessions],
  controllers: [AIController],
  exports: [AIService],
})
export class AIModule {}
