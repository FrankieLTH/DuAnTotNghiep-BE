import { DataSource } from 'typeorm';
import { AvailabilityService } from './availability.service';
import { SearchCriteria, Recommendation } from '@shared/recommendation';
export declare class RecommendationService {
    private readonly availabilityService;
    private readonly dataSource;
    private readonly logger;
    private cache;
    private readonly CACHE_TTL_MS;
    constructor(availabilityService: AvailabilityService, dataSource: DataSource);
    private buildCacheKey;
    clearCache(): void;
    getRecommendations(criteria: SearchCriteria): Promise<Recommendation[]>;
}
