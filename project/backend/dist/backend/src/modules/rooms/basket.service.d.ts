import { DataSource } from 'typeorm';
import { AvailabilityService } from './availability.service';
import { SearchCriteria, Basket } from '@shared/index';
export declare class BasketService {
    private readonly dataSource;
    private readonly availabilityService;
    private readonly logger;
    private cache;
    constructor(dataSource: DataSource, availabilityService: AvailabilityService);
    invalidateCache(): void;
    getBaskets(criteria: SearchCriteria): Promise<Basket[]>;
    private findVoucher;
}
