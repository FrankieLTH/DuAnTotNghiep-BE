"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var RealtimeSyncService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.RealtimeSyncService = void 0;
const common_1 = require("@nestjs/common");
const rxjs_1 = require("rxjs");
const operators_1 = require("rxjs/operators");
const index_1 = require("../../../../shared/index");
let RealtimeSyncService = RealtimeSyncService_1 = class RealtimeSyncService {
    constructor() {
        this.logger = new common_1.Logger(RealtimeSyncService_1.name);
        this.eventBus$ = new rxjs_1.Subject();
        this.eventHistory = [];
        this.MAX_HISTORY = 200;
    }
    emitPostCommit(type, entityId, options) {
        const event = {
            id: `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
            type,
            apartment_id: options?.apartment_id ?? null,
            customer_id: options?.customer_id ?? null,
            entity_id: entityId,
            timestamp: new Date().toISOString(),
        };
        this.eventHistory.push(event);
        if (this.eventHistory.length > this.MAX_HISTORY) {
            this.eventHistory.shift();
        }
        this.logger.log(`[Realtime Event Emitted] ${event.type} -> entity_id: ${entityId}, apt: ${event.apartment_id}, cust: ${event.customer_id}`);
        this.eventBus$.next(event);
    }
    getEventStream(filters) {
        return this.eventBus$.pipe((0, operators_1.filter)((ev) => {
            if (filters?.isStaff) {
                if (!filters.apartment_id)
                    return true;
                return !ev.apartment_id || ev.apartment_id === filters.apartment_id;
            }
            if (ev.type === index_1.REALTIME_EVENTS.AVAILABILITY_CHANGED || ev.type === index_1.REALTIME_EVENTS.CATALOG_CHANGED) {
                if (!filters?.apartment_id)
                    return true;
                return !ev.apartment_id || ev.apartment_id === filters.apartment_id;
            }
            if (filters?.customer_id && ev.customer_id) {
                return ev.customer_id === filters.customer_id;
            }
            return false;
        }), (0, operators_1.map)((data) => ({ data })));
    }
    pollEvents(sinceTimestamp, apartment_id, customer_id, isStaff = false) {
        let list = this.eventHistory;
        if (sinceTimestamp) {
            const sinceTime = new Date(sinceTimestamp).getTime();
            list = list.filter((e) => new Date(e.timestamp).getTime() > sinceTime);
        }
        return list.filter((ev) => {
            if (!isStaff)
                return false;
            if (customer_id && ev.customer_id === customer_id)
                return true;
            if (ev.type === index_1.REALTIME_EVENTS.AVAILABILITY_CHANGED || ev.type === index_1.REALTIME_EVENTS.CATALOG_CHANGED) {
                if (!apartment_id)
                    return true;
                return !ev.apartment_id || ev.apartment_id === apartment_id;
            }
            return false;
        });
    }
};
exports.RealtimeSyncService = RealtimeSyncService;
exports.RealtimeSyncService = RealtimeSyncService = RealtimeSyncService_1 = __decorate([
    (0, common_1.Injectable)()
], RealtimeSyncService);
//# sourceMappingURL=realtime-sync.service.js.map