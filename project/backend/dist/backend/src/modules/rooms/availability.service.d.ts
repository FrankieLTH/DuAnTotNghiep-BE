import { DataSource } from 'typeorm';
import { SearchCriteria, AvailableRoomType } from '@shared/recommendation';
export declare class AvailabilityService {
    private readonly dataSource;
    constructor(dataSource: DataSource);
    getAvailableRoomTypes(criteria: SearchCriteria): Promise<AvailableRoomType[]>;
}
