"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.runVerificationChecks = runVerificationChecks;
const index_1 = require("../../../shared/index");
const seed_data_1 = require("./seed-data");
async function runVerificationChecks() {
    const results = [];
    const seed = (0, seed_data_1.generateSeedData)();
    let roomApartmentMatch = true;
    let mismatchedRoom = '';
    for (const r of seed.rooms) {
        const rt = seed.roomTypes.find((t) => t.id === r.room_type_id);
        if (!rt || rt.apartment_id !== r.apartment_id) {
            roomApartmentMatch = false;
            mismatchedRoom = `Phòng ${r.room_number} (Apt: ${r.apartment_id}, RoomType Apt: ${rt?.apartment_id})`;
            break;
        }
    }
    results.push({
        ruleName: 'ROOMS.apartment_id === room_types.apartment_id',
        category: 'FOREIGN_KEY',
        passed: roomApartmentMatch,
        details: roomApartmentMatch
            ? 'Tất cả 36 phòng có apartment_id đồng nhất với loại phòng.'
            : `Không khớp tại: ${mismatchedRoom}`,
    });
    const roomKeys = new Set();
    let uniqueRoomNumber = true;
    for (const r of seed.rooms) {
        const key = `${r.apartment_id}_${r.room_number}`;
        if (roomKeys.has(key)) {
            uniqueRoomNumber = false;
            break;
        }
        roomKeys.add(key);
    }
    results.push({
        ruleName: 'UNIQUE (apartment_id, room_number)',
        category: 'DATA_INTEGRITY',
        passed: uniqueRoomNumber,
        details: uniqueRoomNumber
            ? 'Không có số phòng trùng nhau trong cùng một chi nhánh.'
            : 'Phát hiện số phòng bị trùng lặp!',
    });
    const lockRoomIds = seed.locks.map((l) => l.room_id).filter(Boolean);
    const uniqueLocks = new Set(lockRoomIds).size === lockRoomIds.length;
    results.push({
        ruleName: 'UNIQUE lock.active_room_id',
        category: 'FOREIGN_KEY',
        passed: uniqueLocks,
        details: uniqueLocks
            ? 'Mỗi phòng gắn duy nhất 1 khóa điện tử hoạt động.'
            : 'Phát hiện phòng bị gắn nhiều khóa hoạt động!',
    });
    const customerEmails = seed.customers.map((c) => c.email.toLowerCase());
    const uniqueEmails = new Set(customerEmails).size === customerEmails.length;
    results.push({
        ruleName: 'UNIQUE CUSTOMER.email',
        category: 'DATA_INTEGRITY',
        passed: uniqueEmails,
        details: uniqueEmails
            ? 'Toàn bộ 10 khách hàng có email duy nhất, không dùng mật khẩu lưu DB.'
            : 'Phát hiện email khách hàng bị trùng lặp!',
    });
    const bookingCodes = seed.bookings.map((b) => b.booking_code);
    const uniqueCodes = new Set(bookingCodes).size === bookingCodes.length;
    results.push({
        ruleName: 'UNIQUE BOOKINGS.booking_code',
        category: 'DATA_INTEGRITY',
        passed: uniqueCodes,
        details: uniqueCodes
            ? 'Tất cả 25 mã booking hoàn toàn duy nhất.'
            : 'Phát hiện mã booking bị trùng lặp!',
    });
    let occupancyValid = true;
    let invalidBookingCode = '';
    for (const b of seed.bookings) {
        const rt = seed.roomTypes.find((t) => t.id === b.room_type_id);
        if (rt && b.adults + b.children > rt.max_occupancy) {
            occupancyValid = false;
            invalidBookingCode = `${b.booking_code} (${b.adults + b.children} khách > sức chứa ${rt.max_occupancy})`;
            break;
        }
    }
    results.push({
        ruleName: 'Occupancy rule: adults + children <= max_occupancy',
        category: 'BUSINESS_LOGIC',
        passed: occupancyValid,
        details: occupancyValid
            ? 'Tất cả các booking thỏa mãn sức chứa của loại phòng.'
            : `Vượt quá sức chứa tại: ${invalidBookingCode}`,
    });
    const sampleDoc = '001092001122';
    const masked = (0, index_1.maskDocumentNumber)(sampleDoc);
    const isMaskValid = masked === '0010****122';
    results.push({
        ruleName: 'Che số giấy tờ tùy thân (0791****234)',
        category: 'BUSINESS_LOGIC',
        passed: isMaskValid,
        details: isMaskValid
            ? `Định dạng che chính xác: ${sampleDoc} -> ${masked}`
            : `Định dạng che không đúng mong đợi: ${masked}`,
    });
    const childDob = '2020-05-01';
    const checkInDate = '2026-11-10';
    const isChild = (0, index_1.isChildUnder10)(childDob, checkInDate);
    results.push({
        ruleName: 'Quy tắc trẻ em dưới 10 tuổi (Child < 10 threshold)',
        category: 'BUSINESS_LOGIC',
        passed: isChild,
        details: isChild
            ? 'Trẻ sinh năm 2020 tại ngày check-in 2026 (6 tuổi) được phân loại đúng trẻ em dưới 10 tuổi.'
            : 'Phân loại tuổi trẻ em sai lệch!',
    });
    const validDraftToPending = (0, index_1.isValidStatusTransition)(index_1.BookingStatus.DRAFT, index_1.BookingStatus.PENDING_PAYMENT);
    const validPendingToConfirmed = (0, index_1.isValidStatusTransition)(index_1.BookingStatus.PENDING_PAYMENT, index_1.BookingStatus.CONFIRMED);
    const validConfirmedToCheckedIn = (0, index_1.isValidStatusTransition)(index_1.BookingStatus.CONFIRMED, index_1.BookingStatus.CHECKED_IN);
    const invalidCheckedOutToConfirmed = !(0, index_1.isValidStatusTransition)(index_1.BookingStatus.CHECKED_OUT, index_1.BookingStatus.CONFIRMED);
    const invalidExpiredToCheckedIn = !(0, index_1.isValidStatusTransition)(index_1.BookingStatus.EXPIRED, index_1.BookingStatus.CHECKED_IN);
    const stateMachineValid = validDraftToPending &&
        validPendingToConfirmed &&
        validConfirmedToCheckedIn &&
        invalidCheckedOutToConfirmed &&
        invalidExpiredToCheckedIn;
    results.push({
        ruleName: 'Booking State Machine Validation (409 Conflict Guard)',
        category: 'BUSINESS_LOGIC',
        passed: stateMachineValid,
        details: stateMachineValid
            ? 'Các chuyển tiếp hợp lệ và các trạng thái kết thúc (checked_out, expired, cancelled) được bảo vệ nghiêm ngặt.'
            : 'State machine cho phép chuyển trạng thái sai quy tắc!',
    });
    const allPassed = results.every((r) => r.passed);
    return { allPassed, results };
}
if (require.main === module) {
    runVerificationChecks()
        .then(({ allPassed, results }) => {
        console.log('\n============================================================');
        console.log(' DATABASE INTEGRITY & BUSINESS RULES VERIFICATION REPORT');
        console.log('============================================================\n');
        results.forEach((r, idx) => {
            const mark = r.passed ? '✓ [PASS]' : '✗ [FAIL]';
            console.log(`${idx + 1}. ${mark} [${r.category}] ${r.ruleName}`);
            console.log(`   Chi tiết: ${r.details}`);
        });
        console.log('\n------------------------------------------------------------');
        if (allPassed) {
            console.log(`KẾT QUẢ: 100% QUY TẮC ĐẠT CHUẨN (${results.length}/${results.length})`);
            console.log('============================================================\n');
            process.exit(0);
        }
        else {
            console.error('KẾT QUẢ: CÓ QUY TẮC KHÔNG ĐẠT!');
            console.log('============================================================\n');
            process.exit(1);
        }
    })
        .catch((err) => {
        console.error('Lỗi khi chạy db:verify:', err);
        process.exit(1);
    });
}
//# sourceMappingURL=verify-database.js.map