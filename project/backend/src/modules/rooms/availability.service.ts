import { policy } from './night-policy';
import { night,plus } from '@shared/night-pricing';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { SearchCriteria, AvailableRoomType, computeStayWindow } from '@shared/recommendation';
import { branchOpenForStay } from './branch-availability';

@Injectable()
export class AvailabilityService {
  constructor(private readonly dataSource: DataSource) {}

  async getAvailableRoomVariants(criteria: SearchCriteria) {
    const types = await this.getAvailableRoomTypes(criteria);
    const roomIds = types.flatMap(type => type.roomIds || []);
    if (!roomIds.length) return [];
    const assignments: Array<{ room_id: number; id: number; name: string }> = await this.dataSource.query(
      `SELECT m.room_id, f.id, f.name
       FROM room_feature_map m JOIN room_features f ON f.id = m.feature_id AND f.is_active = 1
       WHERE m.room_id IN (?) ORDER BY f.id`, [roomIds],
    );
    const byRoom = new Map<number, Array<{ id: number; name: string }>>();
    for (const { room_id, id, name } of assignments) {
      const features = byRoom.get(Number(room_id)) || [];
      features.push({ id, name });
      byRoom.set(Number(room_id), features);
    }
    return types.flatMap(type => {
      const variants = new Map<string, { roomTypeId: number; apartmentId: number; apartmentName: string;
        roomTypeName: string; features: string[]; availableCount: number; key: string }>();
      for (const roomId of type.roomIds || []) {
        const features = byRoom.get(roomId);
        if (!features?.length) continue;
        const key = `${type.apartmentId}-${type.roomTypeId}-${features.map(feature => feature.id).join('-')}`;
        const previous = variants.get(key);
        if (previous) previous.availableCount++;
        else variants.set(key, { key, roomTypeId: type.roomTypeId, apartmentId: type.apartmentId,
          apartmentName: type.apartmentName, roomTypeName: type.name, features: features.map(feature => feature.name), availableCount: 1 });
      }
      return [...variants.values()];
    });
  }

  /**
   * Tính toán danh sách loại phòng trống cho khung giờ & tiêu chí tìm kiếm
   * 1 query tổng hợp: COUNT(rooms status ≠ 'maintenance') − COUNT(booking chiếm trùng)
   * HAVING availableCount > 0
   */
  async getAvailableRoomTypes(criteria: SearchCriteria): Promise<AvailableRoomType[]> {
    const { startAt, endAt, nightsOrDays, priceFactor } = computeStayWindow(
      criteria.checkIn,
      criteria.checkOut,
      criteria.stayType
    );

    const queryParams: any[] = [endAt, startAt, endAt, startAt, endAt, startAt];
    let aptFilter = '';
    if (criteria.apartmentId && Number(criteria.apartmentId) > 0) {
      aptFilter = 'AND (r.apartment_id = ? OR rt.apartment_id = ?)';
      queryParams.push(Number(criteria.apartmentId), Number(criteria.apartmentId));
    }

    const sql = `
      SELECT
        rt.id AS roomTypeId,
        rt.parent_id AS parentId,
        COALESCE(r.apartment_id, rt.apartment_id) AS apartmentId,
        apt.name AS apartmentName,
        rt.name AS name,
        rt.max_occupancy AS maxOccupancy,
        COALESCE(rt.child_capacity, 1) AS childCapacity,
        COALESCE(rt.max_extra_beds, 1) AS maxExtraBeds,
        CAST(COALESCE(rt.extra_bed_price, 200000) AS DECIMAL(12, 2)) AS extraBedPrice,
        CAST(COALESCE(rt.child_surcharge, 150000) AS DECIMAL(12, 2)) AS childSurcharge,
        CAST(rt.base_price AS DECIMAL(12, 2)) AS basePrice,
        COALESCE(rt.area, 28) AS area,
        COALESCE(rt.bed_config, '1 giường đôi') AS bedConfig,
        (
          SELECT COALESCE(
            (SELECT ri.image_url FROM ROOM_IMAGES ri WHERE ri.room_types_id = rt.id LIMIT 1),
            (SELECT ri2.image_url FROM ROOM_IMAGES ri2 JOIN ROOMS r2 ON ri2.room_id = r2.room_id WHERE r2.room_type_id = rt.id LIMIT 1),
            'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=800&q=80'
          )
        ) AS image,
        GROUP_CONCAT(DISTINCT CASE WHEN occ_room.room_id IS NULL THEN r.room_id ELSE NULL END) AS roomIdsStr,
        COUNT(DISTINCT CASE WHEN occ_room.room_id IS NULL THEN r.room_id ELSE NULL END) AS availableCount
      FROM room_types rt
      JOIN ROOMS r ON r.room_type_id = rt.id 
        AND r.is_hidden = 0 
        AND r.deleted_at IS NULL
        AND r.status = 'available'
        AND NOT EXISTS (
          SELECT 1 FROM room_blocks rb 
          WHERE rb.room_id = r.room_id 
            AND rb.from_at < ? 
            AND (rb.to_at IS NULL OR rb.to_at > ?)
        )
      JOIN apartments apt ON r.apartment_id = apt.id AND rt.apartment_id = apt.id
      LEFT JOIN (
        SELECT DISTINCT COALESCE(br.room_id, b.room_id) AS room_id
        FROM BOOKINGS b
        LEFT JOIN Booking_rooms br ON br.bookings_id = b.id
        WHERE b.booking_status IN ('confirmed', 'checked_in', 'pending_payment', 'draft')
          AND (b.booking_status NOT IN ('pending_payment', 'draft') OR b.hold_expires_at > NOW() OR b.hold_expires_at IS NULL)
          AND (
            (b.start_at IS NOT NULL AND b.start_at < ? AND b.end_at > ?)
            OR (b.booked_start_time < ? AND b.booked_end_time > ?)
          )
          AND COALESCE(br.room_id, b.room_id) IS NOT NULL
      ) occ_room ON occ_room.room_id = r.room_id
      WHERE rt.is_active = 1
        ${aptFilter}
        AND ${branchOpenForStay('apt', '?', '?')}
      GROUP BY rt.id, COALESCE(r.apartment_id, rt.apartment_id), apt.name
      HAVING availableCount > 0
      ORDER BY basePrice ASC
    `;

    const rows = await this.dataSource.query(sql, [...queryParams, endAt, startAt]);

    if(!rows.length)return [];
    const pricing=await policy(this.dataSource.manager);
    return rows.map((r: any) => ({
      stayRoomPrice:Array.from({length:nightsOrDays},(_,i)=>night(pricing,plus(criteria.checkIn.slice(0,10),i),
        Number(r.apartmentId),Number(r.roomTypeId),Math.round(Number(r.basePrice)*priceFactor)).price).reduce((a,b)=>a+b,0),
      roomTypeId: Number(r.roomTypeId),
      parentId: r.parentId !== null && r.parentId !== undefined ? Number(r.parentId) : null,
      variantKey: `rt-${r.roomTypeId}-${r.apartmentId}`,
      variantLabel: String(r.name),
      roomIds: r.roomIdsStr ? String(r.roomIdsStr).split(',').map(Number) : [],
      apartmentId: Number(r.apartmentId),
      apartmentName: String(r.apartmentName),
      name: String(r.name),
      maxOccupancy: Number(r.maxOccupancy),
      basePrice: Number(r.basePrice),
      availableCount: Math.max(0, Number(r.availableCount)),
      area: Number(r.area),
      bedConfig: String(r.bedConfig),
      image: String(r.image),
      features: [],
      featurePricePerNight: 0,
    }));
  }
}
