import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BookingsService } from './bookings.service';
import { BookingsController, VouchersController } from './bookings.controller';
import { BookingWorkflowService } from './booking-workflow.service';
import { BookingWorkflowController } from './booking-workflow.controller';
import { Booking, Voucher, Refund, LockPin } from '../../entities/booking.entity';
import { Room } from '../../entities/room.entity';
import { RoomsModule } from '../rooms/rooms.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Booking, Voucher, Refund, LockPin, Room]),
    RoomsModule,
  ],
  providers: [BookingsService, BookingWorkflowService],
  controllers: [BookingsController, VouchersController, BookingWorkflowController],
  exports: [BookingsService, BookingWorkflowService],
})
export class BookingsModule {}
