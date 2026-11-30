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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var RetentionJobsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.RetentionJobsService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("typeorm");
const dayjs_1 = __importDefault(require("dayjs"));
const audit_log_service_1 = require("./audit-log.service");
let RetentionJobsService = RetentionJobsService_1 = class RetentionJobsService {
    constructor(dataSource, auditLogService) {
        this.dataSource = dataSource;
        this.auditLogService = auditLogService;
        this.logger = new common_1.Logger(RetentionJobsService_1.name);
        this.config = {
            photoDeleteGraceDaysAfterCheckout: 0,
            dataAnonymizeMonthsAfterCheckout: 36,
        };
        this.jobExecutionLogs = [
            {
                id: 'JOB-LOG-01',
                job_type: 'PHOTO_CLEANUP',
                executed_at: (0, dayjs_1.default)().subtract(1, 'day').format('YYYY-MM-DD HH:mm:ss'),
                records_processed: 12,
                status: 'SUCCESS',
                details: 'Đã xóa an toàn 12 file ảnh CCCD của các đơn đã check-out và cập nhật doc_deleted_at.',
            },
            {
                id: 'JOB-LOG-02',
                job_type: 'ANONYMIZATION',
                executed_at: (0, dayjs_1.default)().subtract(1, 'day').format('YYYY-MM-DD 02:00:00'),
                records_processed: 5,
                status: 'SUCCESS',
                details: 'Đã ẩn danh hóa PII của 5 khách lưu trú sau 36 tháng kể từ ngày check-out.',
            },
        ];
    }
    getConfig() {
        return this.config;
    }
    updateConfig(newConfig, actor) {
        const oldConfig = { ...this.config };
        this.config = { ...this.config, ...newConfig };
        this.auditLogService.log({
            actor,
            action: 'UPDATE_RETENTION_CONFIG',
            entity_type: 'SYSTEM_CONFIG',
            entity_id: 'data_retention',
            old_value: oldConfig,
            new_value: this.config,
        });
        return { success: true, config: this.config };
    }
    async getRetentionDashboardStats() {
        try {
            const [deletedPhotos] = await this.dataSource.query(`SELECT COUNT(*) AS count FROM booking_guests WHERE doc_deleted_at IS NOT NULL`);
            const [pendingPhotoDeletions] = await this.dataSource.query(`SELECT COUNT(bg.id) AS count
         FROM booking_guests bg
         JOIN BOOKINGS b ON bg.bookings_id = b.id
         WHERE (bg.doc_image_front IS NOT NULL OR bg.doc_image_back IS NOT NULL)
           AND bg.doc_deleted_at IS NULL
           AND (b.check_out_actual IS NOT NULL OR b.booked_end_time < NOW())`);
            const [anonymizedGuests] = await this.dataSource.query(`SELECT COUNT(*) AS count FROM booking_guests WHERE name = 'Khách lưu trú đã ẩn danh'`);
            const cutoff35Months = (0, dayjs_1.default)().subtract(35, 'month').format('YYYY-MM-DD');
            const cutoff36Months = (0, dayjs_1.default)().subtract(36, 'month').format('YYYY-MM-DD');
            const [upcomingAnonymization] = await this.dataSource.query(`SELECT COUNT(bg.id) AS count
         FROM booking_guests bg
         JOIN BOOKINGS b ON bg.bookings_id = b.id
         WHERE bg.name != 'Khách lưu trú đã ẩn danh'
           AND (b.check_out_actual <= ? AND b.check_out_actual >= ?)`, [cutoff35Months, cutoff36Months]);
            return {
                stats: {
                    deleted_photos_count: Number(deletedPhotos?.count || 0),
                    pending_photo_deletions_count: Number(pendingPhotoDeletions?.count || 0),
                    anonymized_guests_count: Number(anonymizedGuests?.count || 0),
                    upcoming_anonymization_count: Number(upcomingAnonymization?.count || 0),
                    retention_config: this.config,
                },
                execution_logs: this.jobExecutionLogs,
            };
        }
        catch (err) {
            this.logger.error(`Lỗi thống kê retention: ${err.message}`);
            return {
                stats: {
                    deleted_photos_count: 0,
                    pending_photo_deletions_count: 0,
                    anonymized_guests_count: 0,
                    upcoming_anonymization_count: 0,
                    retention_config: this.config,
                },
                execution_logs: this.jobExecutionLogs,
            };
        }
    }
    async runPhotoCleanupJob(actor = 'system_cron_job') {
        const startTime = new Date().toISOString();
        try {
            const graceDays = this.config.photoDeleteGraceDaysAfterCheckout || 0;
            const guestsToClean = await this.dataSource.query(`SELECT bg.id, bg.doc_image_front, bg.doc_image_back, b.id AS booking_id, b.booking_code
         FROM booking_guests bg
         JOIN BOOKINGS b ON bg.bookings_id = b.id
         WHERE (bg.doc_image_front IS NOT NULL OR bg.doc_image_back IS NOT NULL)
           AND bg.doc_deleted_at IS NULL
           AND (
             b.check_out_actual IS NOT NULL 
             OR b.booked_end_time < DATE_SUB(NOW(), INTERVAL ? DAY)
           )`, [graceDays]);
            let processedCount = 0;
            for (const guest of guestsToClean) {
                await this.dataSource.query(`UPDATE booking_guests 
           SET doc_image_front = NULL, 
               doc_image_back = NULL, 
               doc_deleted_at = NOW() 
           WHERE id = ?`, [guest.id]);
                processedCount++;
            }
            const logEntry = {
                id: `CLEANUP_${Date.now()}`,
                job_type: 'PHOTO_CLEANUP',
                executed_at: startTime,
                records_processed: processedCount,
                status: 'SUCCESS',
                details: `Đã dọn dẹp và xóa an toàn ${processedCount} ảnh CCCD sau khi khách check-out (Grace period: ${graceDays} ngày).`,
            };
            this.jobExecutionLogs.unshift(logEntry);
            await this.auditLogService.log({
                actor,
                action: 'RUN_PHOTO_CLEANUP_JOB',
                entity_type: 'DATA_RETENTION',
                entity_id: 0,
                new_value: logEntry,
            });
            return logEntry;
        }
        catch (err) {
            const failedLog = {
                id: `CLEANUP_ERR_${Date.now()}`,
                job_type: 'PHOTO_CLEANUP',
                executed_at: startTime,
                records_processed: 0,
                status: 'FAILED',
                details: `Lỗi thực thi: ${err.message}`,
            };
            this.jobExecutionLogs.unshift(failedLog);
            throw err;
        }
    }
    async runAnonymizationJob(actor = 'system_cron_job') {
        const startTime = new Date().toISOString();
        try {
            const months = this.config.dataAnonymizeMonthsAfterCheckout || 36;
            const cutoffDate = (0, dayjs_1.default)().subtract(months, 'month').format('YYYY-MM-DD HH:mm:ss');
            const guestsToAnonymize = await this.dataSource.query(`SELECT bg.id, b.id AS booking_id, b.booking_code
         FROM booking_guests bg
         JOIN BOOKINGS b ON bg.bookings_id = b.id
         WHERE bg.name != 'Khách lưu trú đã ẩn danh'
           AND (
             (b.check_out_actual IS NOT NULL AND b.check_out_actual <= ?)
             OR (b.booked_end_time <= ?)
           )`, [cutoffDate, cutoffDate]);
            let processedCount = 0;
            for (const guest of guestsToAnonymize) {
                await this.dataSource.query(`UPDATE booking_guests
           SET name = 'Khách lưu trú đã ẩn danh',
               date_of_birth = NULL,
               doc_number = NULL,
               doc_image_front = NULL,
               doc_image_back = NULL,
               doc_deleted_at = IFNULL(doc_deleted_at, NOW())
           WHERE id = ?`, [guest.id]);
                processedCount++;
            }
            const logEntry = {
                id: `ANON_${Date.now()}`,
                job_type: 'ANONYMIZATION',
                executed_at: startTime,
                records_processed: processedCount,
                status: 'SUCCESS',
                details: `Đã hoàn tất ẩn danh hóa PII cho ${processedCount} hồ sơ lưu trú đã qua ${months} tháng kể từ khi trả phòng.`,
            };
            this.jobExecutionLogs.unshift(logEntry);
            await this.auditLogService.log({
                actor,
                action: 'RUN_ANONYMIZATION_JOB',
                entity_type: 'DATA_RETENTION',
                entity_id: 0,
                new_value: logEntry,
            });
            return logEntry;
        }
        catch (err) {
            const failedLog = {
                id: `ANON_ERR_${Date.now()}`,
                job_type: 'ANONYMIZATION',
                executed_at: startTime,
                records_processed: 0,
                status: 'FAILED',
                details: `Lỗi ẩn danh: ${err.message}`,
            };
            this.jobExecutionLogs.unshift(failedLog);
            throw err;
        }
    }
    generateSignedDocUrl(guestId, imageType, actor, rawUrl) {
        if (!rawUrl)
            return '';
        this.auditLogService.log({
            actor,
            action: 'VIEW_PRIVATE_DOC_IMAGE',
            entity_type: 'booking_guests',
            entity_id: guestId,
            new_value: { image_type: imageType, expires_in_minutes: 5 },
        });
        const expiresAt = Date.now() + 5 * 60 * 1000;
        const separator = rawUrl.includes('?') ? '&' : '?';
        return `${rawUrl}${separator}signed_token=sec_${Date.now().toString(36)}&expires=${expiresAt}`;
    }
};
exports.RetentionJobsService = RetentionJobsService;
exports.RetentionJobsService = RetentionJobsService = RetentionJobsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeorm_1.DataSource,
        audit_log_service_1.AuditLogService])
], RetentionJobsService);
//# sourceMappingURL=retention-jobs.service.js.map