"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var AuditLogService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuditLogService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("typeorm");
let AuditLogService = AuditLogService_1 = class AuditLogService {
    constructor(dataSource) {
        this.dataSource = dataSource;
        this.logger = new common_1.Logger(AuditLogService_1.name);
    }
    async log(dto) {
        try {
            const oldValueStr = dto.old_value !== undefined ? (typeof dto.old_value === 'string' ? dto.old_value : JSON.stringify(dto.old_value)) : null;
            const newValueStr = dto.new_value !== undefined ? (typeof dto.new_value === 'string' ? dto.new_value : JSON.stringify(dto.new_value)) : null;
            await this.dataSource.query(`INSERT INTO audit_logs (actor, action, entity_type, entity_id, old_value, new_value, created_at)
         VALUES (?, ?, ?, ?, ?, ?, NOW())`, [
                dto.actor || 'system',
                dto.action,
                dto.entity_type,
                String(dto.entity_id),
                oldValueStr,
                newValueStr,
            ]);
        }
        catch (err) {
            try {
                const oldValueStr = dto.old_value !== undefined ? (typeof dto.old_value === 'string' ? dto.old_value : JSON.stringify(dto.old_value)) : null;
                const newValueStr = dto.new_value !== undefined ? (typeof dto.new_value === 'string' ? dto.new_value : JSON.stringify(dto.new_value)) : null;
                await this.dataSource.query(`INSERT INTO Audit_logs (actor, action, entity_type, entity_id, old_value, new_value, created_at)
           VALUES (?, ?, ?, ?, ?, ?, NOW())`, [
                    dto.actor || 'system',
                    dto.action,
                    dto.entity_type,
                    String(dto.entity_id),
                    oldValueStr,
                    newValueStr,
                ]);
            }
            catch (innerErr) {
                this.logger.error(`Failed to write audit log: ${err.message}`, err.stack);
            }
        }
    }
    async queryLogs(filters) {
        let sql = `SELECT * FROM audit_logs WHERE 1=1`;
        const params = [];
        if (filters.actor) {
            sql += ` AND actor LIKE ?`;
            params.push(`%${filters.actor}%`);
        }
        if (filters.entity_type) {
            sql += ` AND entity_type = ?`;
            params.push(filters.entity_type);
        }
        if (filters.action) {
            sql += ` AND action LIKE ?`;
            params.push(`%${filters.action}%`);
        }
        if (filters.from_date) {
            sql += ` AND created_at >= ?`;
            params.push(filters.from_date);
        }
        if (filters.to_date) {
            sql += ` AND created_at <= ?`;
            params.push(filters.to_date);
        }
        sql += ` ORDER BY created_at DESC LIMIT ? OFFSET ?`;
        params.push(Number(filters.limit || 50), Number(filters.offset || 0));
        try {
            return await this.dataSource.query(sql, params);
        }
        catch (err) {
            const fallbackSql = sql.replace('audit_logs', 'Audit_logs');
            return await this.dataSource.query(fallbackSql, params);
        }
    }
};
exports.AuditLogService = AuditLogService;
exports.AuditLogService = AuditLogService = AuditLogService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeorm_1.DataSource])
], AuditLogService);
//# sourceMappingURL=audit-log.service.js.map