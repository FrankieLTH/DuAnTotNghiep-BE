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
Object.defineProperty(exports, "__esModule", { value: true });
exports.BookingWorkflowService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("typeorm");
const dayjs_1 = __importDefault(require("dayjs"));
const booking_config_1 = require("../../common/config/booking.config");
const availability_service_1 = require("../rooms/availability.service");
let BookingWorkflowService = class BookingWorkflowService {
    constructor(dataSource, availabilityService) {
        this.dataSource = dataSource;
        this.availabilityService = availabilityService;
    }
    calculateBookedTimes(bookingType, checkIn, checkOut) {
        const config = booking_config_1.BOOKING_TIME_CONFIG[bookingType];
        const start = (0, dayjs_1.default)(checkIn).hour(config.checkInHour).minute(0).second(0);
        let end = (0, dayjs_1.default)(checkOut).hour(config.checkOutHour).minute(0).second(0);
        if (bookingType === 'overnight') {
            end = (0, dayjs_1.default)(checkIn).add(1, 'day').hour(config.checkOutHour).minute(0).second(0);
        }
        if (!end.isAfter(start)) {
            throw new common_1.BadRequestException('Ngày trả phòng phải sau ngày nhận phòng.');
        }
        return {
            bookedStartTime: start.format('YYYY-MM-DD HH:mm:ss'),
            bookedEndTime: end.format('YYYY-MM-DD HH:mm:ss'),
        };
    }
    async searchAvailableRoomTypes(dto) {
        const totalGuests = Number(dto.adults) + Number(dto.children);
        const { bookedStartTime, bookedEndTime } = this.calculateBookedTimes(dto.booking_type, dto.check_in_date, dto.check_out_date);
        const availableRoomTypes = await this.availabilityService.getAvailableRoomTypes({
            apartmentId: dto.apartment_id ? Number(dto.apartment_id) : undefined,
            checkIn: dto.check_in_date,
            checkOut: dto.check_out_date,
            stayType: dto.booking_type,
            adults: Number(dto.adults),
            children: Number(dto.children),
            rooms: 1,
        });
        const filteredResults = availableRoomTypes
            .filter((rt) => rt.maxOccupancy >= totalGuests)
            .map((rt) => ({
            room_types_id: rt.roomTypeId,
            room_type_name: rt.name,
            max_occupancy: rt.maxOccupancy,
            bed_config: rt.bedConfig,
            base_price: rt.basePrice,
            apartment_id: rt.apartmentId,
            apartment_name: rt.apartmentName,
            apartment_address: '',
            available_rooms_count: rt.availableCount,
        }));
        return {
            search_meta: {
                booking_type: dto.booking_type,
                booked_start_time: bookedStartTime,
                booked_end_time: bookedEndTime,
                adults: Number(dto.adults),
                children: Number(dto.children),
                total_guests: totalGuests,
            },
            results: filteredResults,
        };
    }
    async createDraftWithSlots(dto) {
        const queryRunner = this.dataSource.createQueryRunner();
        await queryRunner.connect();
        await queryRunner.startTransaction();
        try {
            const roomsToBook = dto.selected_rooms && dto.selected_rooms.length > 0
                ? dto.selected_rooms
                : dto.room_types_id
                    ? [{ room_types_id: dto.room_types_id, quantity: 1 }]
                    : [];
            if (roomsToBook.length === 0) {
                throw new common_1.BadRequestException('Vui lòng chọn ít nhất 1 loại phòng để đặt.');
            }
            const roomTypeIds = Array.from(new Set(roomsToBook.map((r) => r.room_types_id)));
            const roomTypesInDb = await queryRunner.query(`SELECT id, name, max_occupancy FROM room_types WHERE id IN (${roomTypeIds.map(() => '?').join(',')})`, roomTypeIds);
            const capacityMap = new Map();
            for (const rt of roomTypesInDb) {
                capacityMap.set(Number(rt.id), Number(rt.max_occupancy));
            }
            const olderChildren = (dto.children_ages || []).filter((a) => Number(a) > 15).length;
            const countableGuests = Number(dto.adults) + olderChildren;
            const totalPeople = Number(dto.adults) + Number(dto.children);
            let totalCapacity = 0;
            for (const r of roomsToBook) {
                const cap = capacityMap.get(Number(r.room_types_id)) || 2;
                totalCapacity += cap * Number(r.quantity);
            }
            if (countableGuests > totalCapacity) {
                throw new common_1.BadRequestException(`Đoàn gồm ${totalPeople} người (${dto.adults} người lớn, ${dto.children} trẻ em) cần ${countableGuests} chỗ tính theo sức chứa (trẻ em ≤15 tuổi được miễn tính sức chứa), vượt quá tổng sức chứa của các phòng đã chọn (${totalCapacity} khách). Vui lòng chọn thêm phòng.`);
            }
            const { bookedStartTime, bookedEndTime } = this.calculateBookedTimes(dto.booking_type, dto.check_in_date, dto.check_out_date);
            const holdExpiresAt = (0, dayjs_1.default)().add(booking_config_1.BOOKING_TIME_CONFIG.holdExpiresMinutes, 'minute').toDate();
            const bookingInsert = await queryRunner.query(`INSERT INTO BOOKINGS (
          customer_id, booking_type, booked_start_time, booked_end_time,
          booking_status, adults, children, is_booked_for_other, lock_email,
          hold_expires_at, verification_status, consent_at, created_at
        ) VALUES (?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, 'pending', NOW(), NOW())`, [
                dto.customer_id || null,
                dto.booking_type,
                bookedStartTime,
                bookedEndTime,
                dto.adults,
                dto.children,
                dto.booker.is_booked_for_other ? 1 : 0,
                dto.booker.is_booked_for_other ? (dto.booker.lock_email || dto.booker.email) : null,
                holdExpiresAt,
            ]);
            const bookingId = bookingInsert.insertId;
            for (const r of roomsToBook) {
                const qty = Number(r.quantity) || 1;
                for (let q = 0; q < qty; q++) {
                    await queryRunner.query(`INSERT INTO Booking_rooms (bookings_id, room_types_id, room_id) VALUES (?, ?, NULL)`, [bookingId, r.room_types_id]);
                }
            }
            const adultSlotCount = dto.adults;
            const childSlotCount = dto.children;
            for (let i = 1; i <= adultSlotCount; i++) {
                const isBookerStaying = !dto.booker.is_booked_for_other && i === 1;
                await queryRunner.query(`INSERT INTO booking_guests (
            bookings_id, name, guest_type, is_staying, is_booker, status
          ) VALUES (?, ?, 'adult', 1, ?, 'empty')`, [
                    bookingId,
                    isBookerStaying ? dto.booker.full_name : '',
                    isBookerStaying ? 1 : 0,
                ]);
            }
            for (let i = 1; i <= childSlotCount; i++) {
                await queryRunner.query(`INSERT INTO booking_guests (
            bookings_id, name, guest_type, is_staying, is_booker, status
          ) VALUES (?, '', 'child', 1, 0, 'empty')`, [bookingId]);
            }
            await queryRunner.commitTransaction();
            return {
                booking_id: bookingId,
                booking_status: 'draft',
                hold_expires_at: holdExpiresAt,
                message: 'Khởi tạo đơn draft thành công. Vui lòng hoàn tất trong 15 phút.',
            };
        }
        catch (err) {
            await queryRunner.rollbackTransaction();
            throw err;
        }
        finally {
            await queryRunner.release();
        }
    }
    calculateAgeAtCheckIn(dateOfBirth, checkInDate) {
        const dob = (0, dayjs_1.default)(dateOfBirth);
        const checkIn = (0, dayjs_1.default)(checkInDate);
        return checkIn.diff(dob, 'year');
    }
    async submitChildSlot(bookingId, guestId, data) {
        const [booking] = await this.dataSource.query(`SELECT booked_start_time FROM BOOKINGS WHERE id = ?`, [bookingId]);
        if (!booking)
            throw new common_1.BadRequestException('Không tìm thấy booking.');
        const age = this.calculateAgeAtCheckIn(data.date_of_birth, booking.booked_start_time);
        if (age >= booking_config_1.BOOKING_TIME_CONFIG.childAgeLimit) {
            await this.dataSource.query(`UPDATE booking_guests 
         SET name = ?, date_of_birth = ?, guest_type = 'adult', status = 'empty'
         WHERE id = ? AND bookings_id = ?`, [data.name, data.date_of_birth, guestId, bookingId]);
            return {
                guest_id: guestId,
                guest_type: 'adult',
                status: 'empty',
                requires_document: true,
                message: `Trẻ sinh ngày ${data.date_of_birth} (${age} tuổi tính đến ngày check-in) thuộc diện từ 10 tuổi trở lên. Đã tự chuyển thành slot người lớn, vui lòng chụp ảnh CCCD.`,
            };
        }
        await this.dataSource.query(`UPDATE booking_guests 
       SET name = ?, date_of_birth = ?, guest_type = 'child', status = 'confirmed'
       WHERE id = ? AND bookings_id = ?`, [data.name, data.date_of_birth, guestId, bookingId]);
        return {
            guest_id: guestId,
            guest_type: 'child',
            status: 'confirmed',
            requires_document: false,
        };
    }
    async finalizeGuestsVerification(bookingId) {
        const guests = await this.dataSource.query(`SELECT * FROM booking_guests WHERE bookings_id = ?`, [bookingId]);
        const unconfirmed = guests.filter((g) => g.status !== 'confirmed');
        if (unconfirmed.length > 0) {
            throw new common_1.BadRequestException('Vui lòng hoàn tất xác nhận toàn bộ thông tin các slot người ở.');
        }
        const docNumbers = guests
            .filter((g) => g.doc_number && g.doc_number.trim())
            .map((g) => g.doc_number.trim());
        const uniqueDocs = new Set(docNumbers);
        if (uniqueDocs.size !== docNumbers.length) {
            throw new common_1.BadRequestException('Phát hiện số giấy tờ (CCCD/Hộ chiếu) bị trùng lặp giữa các thành viên trong cùng một đơn.');
        }
        const validAdult = guests.some((g) => g.guest_type === 'adult' && g.doc_number && g.status === 'confirmed');
        if (!validAdult) {
            throw new common_1.BadRequestException('Đoàn bắt buộc phải có ít nhất 1 người lớn có giấy tờ CCCD/Hộ chiếu hợp lệ.');
        }
        const hasLowConfidence = guests.some((g) => g.status === 'ocr_low_confidence' || (g.ocr_confidence && g.ocr_confidence < 80));
        const finalVerification = hasLowConfidence ? 'manual_review' : 'passed';
        await this.dataSource.query(`UPDATE BOOKINGS SET verification_status = ? WHERE id = ?`, [finalVerification, bookingId]);
        return {
            booking_id: bookingId,
            verification_status: finalVerification,
            ready_for_payment: true,
        };
    }
};
exports.BookingWorkflowService = BookingWorkflowService;
exports.BookingWorkflowService = BookingWorkflowService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeorm_1.DataSource,
        availability_service_1.AvailabilityService])
], BookingWorkflowService);
//# sourceMappingURL=booking-workflow.service.js.map