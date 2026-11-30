import { Observable } from 'rxjs';
import { RealtimeEventType } from '@shared/index';
export interface DomainEvent {
    id: string;
    type: RealtimeEventType;
    apartment_id?: number | null;
    customer_id?: number | null;
    entity_id: number;
    timestamp: string;
}
export declare class RealtimeSyncService {
    private readonly logger;
    private readonly eventBus$;
    private readonly eventHistory;
    private readonly MAX_HISTORY;
    emitPostCommit(type: RealtimeEventType, entityId: number, options?: {
        apartment_id?: number | null;
        customer_id?: number | null;
    }): void;
    getEventStream(filters?: {
        apartment_id?: number;
        customer_id?: number;
        isStaff?: boolean;
    }): Observable<{
        data: DomainEvent;
    }>;
    pollEvents(sinceTimestamp?: string, apartment_id?: number, customer_id?: number, isStaff?: boolean): DomainEvent[];
}
