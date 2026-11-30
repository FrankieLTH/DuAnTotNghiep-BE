import { Repository } from 'typeorm';
import { Booking, LockPin } from '../../entities/booking.entity';
import { Room } from '../../entities/room.entity';
import { AdminBookingService } from '../admin/admin-booking.service';
import { RetentionJobsService } from '../admin/retention-jobs.service';
export declare class CronService {
    private bookingRepository;
    private lockPinRepository;
    private roomRepository;
    private readonly adminBookingService;
    private readonly retentionService;
    private readonly logger;
    constructor(bookingRepository: Repository<Booking>, lockPinRepository: Repository<LockPin>, roomRepository: Repository<Room>, adminBookingService: AdminBookingService, retentionService: RetentionJobsService);
    handleAutoCheckOutCron(): Promise<void>;
    handleExpireOverdueHolds(): Promise<void>;
    handlePhotoCleanupJob(): Promise<void>;
    handleAnonymizationJob(): Promise<void>;
}
