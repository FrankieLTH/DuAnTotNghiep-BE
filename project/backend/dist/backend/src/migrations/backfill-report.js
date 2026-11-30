"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.runBackfillWithReport = runBackfillWithReport;
const dotenv = __importStar(require("dotenv"));
dotenv.config();
async function runBackfillWithReport(dataSource) {
    const queryRunner = dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    const report = {
        totalRoomTypesProcessed: 0,
        roomTypesClonedCount: 0,
        clonedRoomTypeDetails: [],
        roomsUpdatedCount: 0,
        bookingsApartmentIdUpdatedCount: 0,
        executionTimestamp: new Date().toISOString(),
    };
    try {
        const sharedTypes = await queryRunner.query(`
      SELECT room_type_id, COUNT(DISTINCT apartment_id) AS apt_count
      FROM ROOMS
      GROUP BY room_type_id
      HAVING apt_count > 1
    `);
        const singleTypes = await queryRunner.query(`
      SELECT room_type_id, MIN(apartment_id) AS single_apt_id
      FROM ROOMS
      GROUP BY room_type_id
      HAVING COUNT(DISTINCT apartment_id) = 1
    `);
        for (const st of singleTypes) {
            await queryRunner.query(`UPDATE room_types SET apartment_id = ? WHERE id = ? AND apartment_id IS NULL`, [st.single_apt_id, st.room_type_id]);
            report.totalRoomTypesProcessed++;
        }
        for (const item of sharedTypes) {
            const origTypeId = Number(item.room_type_id);
            const [origType] = await queryRunner.query(`SELECT * FROM room_types WHERE id = ?`, [origTypeId]);
            if (!origType)
                continue;
            const aptRows = await queryRunner.query(`SELECT DISTINCT apartment_id FROM ROOMS WHERE room_type_id = ? ORDER BY apartment_id ASC`, [origTypeId]);
            const primaryAptId = Number(aptRows[0].apartment_id);
            await queryRunner.query(`UPDATE room_types SET apartment_id = ? WHERE id = ?`, [primaryAptId, origTypeId]);
            report.totalRoomTypesProcessed++;
            for (let i = 1; i < aptRows.length; i++) {
                const secondaryAptId = Number(aptRows[i].apartment_id);
                const insertRes = await queryRunner.query(`INSERT INTO room_types (name, base_price, max_occupancy, apartment_id, description, bed_config, area, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [
                    origType.name,
                    origType.base_price,
                    origType.max_occupancy,
                    secondaryAptId,
                    origType.description || '',
                    origType.bed_config || '1 giường đôi',
                    origType.area || 28,
                    origType.is_active !== undefined ? origType.is_active : 1,
                ]);
                const newTypeId = insertRes.insertId;
                await queryRunner.query(`INSERT INTO ROOM_IMAGES (room_types_id, image_url)
           SELECT ?, image_url FROM ROOM_IMAGES WHERE room_types_id = ?`, [newTypeId, origTypeId]);
                await queryRunner.query(`INSERT INTO ROOM_AMENITIES (room_types_id, amenity_id)
           SELECT ?, amenity_id FROM ROOM_AMENITIES WHERE room_types_id = ?`, [newTypeId, origTypeId]);
                const updateRoomsRes = await queryRunner.query(`UPDATE ROOMS SET room_type_id = ? WHERE room_type_id = ? AND apartment_id = ?`, [newTypeId, origTypeId, secondaryAptId]);
                const affectedRooms = updateRoomsRes.affectedRows || 0;
                report.roomsUpdatedCount += affectedRooms;
                const updateBrRes = await queryRunner.query(`UPDATE Booking_rooms br
           JOIN ROOMS r ON r.room_id = br.room_id
           SET br.room_types_id = ?
           WHERE br.room_types_id = ? AND r.apartment_id = ?`, [newTypeId, origTypeId, secondaryAptId]);
                const affectedBookingRooms = updateBrRes.affectedRows || 0;
                report.roomTypesClonedCount++;
                report.clonedRoomTypeDetails.push({
                    originalRoomTypeId: origTypeId,
                    newRoomTypeId: newTypeId,
                    roomTypeName: origType.name,
                    targetApartmentId: secondaryAptId,
                    affectedRoomsCount: affectedRooms,
                    affectedBookingRoomsCount: affectedBookingRooms,
                });
            }
        }
        await queryRunner.query(`UPDATE room_types SET apartment_id = 1 WHERE apartment_id IS NULL`);
        const updateBookingsRes = await queryRunner.query(`
      UPDATE BOOKINGS b
      JOIN (
        SELECT br.bookings_id, 
               COALESCE(r.apartment_id, rt.apartment_id, 1) AS derived_apartment_id
        FROM Booking_rooms br
        LEFT JOIN ROOMS r ON r.room_id = br.room_id
        LEFT JOIN room_types rt ON rt.id = br.room_types_id
        GROUP BY br.bookings_id
      ) derived ON derived.bookings_id = b.id
      SET b.apartment_id = derived.derived_apartment_id
      WHERE b.apartment_id IS NULL;
    `);
        report.bookingsApartmentIdUpdatedCount = updateBookingsRes.affectedRows || 0;
        await queryRunner.query(`UPDATE BOOKINGS SET apartment_id = 1 WHERE apartment_id IS NULL`);
        await queryRunner.commitTransaction();
        return report;
    }
    catch (error) {
        await queryRunner.rollbackTransaction();
        throw error;
    }
    finally {
        await queryRunner.release();
    }
}
//# sourceMappingURL=backfill-report.js.map