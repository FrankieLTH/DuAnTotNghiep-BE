import { night, plus, Policy } from '@shared/night-pricing';
import { policy } from './night-policy';
import { bangkokDateString } from '../../common/utils/bangkok-date';
import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { Room, RoomType } from '../../entities/room.entity';
import { Booking, BookingRoom } from '../../entities/booking.entity';
import { EXTRA_BED_PRICE_PER_NIGHT } from '@shared/constants';
import { childFeeForStay } from '@shared/guest-booking';
import { getSuggestedCapacityDefaults } from '@shared/occupancy';
import { branchOpenForStay } from './branch-availability';

export interface AvailableRoomUnit {
  pricing?: Policy; arrival?: string;
  room: Room; type: RoomType; features: {id:number;name:string;extra_price_per_night:number}[]; featurePricePerNight:number;
}
@Injectable()
export class RoomInventoryService {
  constructor(private db: DataSource) {}
  async available(typeIds:number[],start:Date,end:Date,manager:EntityManager=this.db.manager,excludeBookingId=0,apartmentId?:number):Promise<AvailableRoomUnit[]> {
    if(!typeIds.length)return [];
    // Share the branch lock with admin schedule updates while a reservation is being written.
    const openBranches: Array<{ id: number }> = await manager.query(
      `SELECT a.id FROM apartments a WHERE a.id IN (SELECT apartment_id FROM room_types WHERE id IN (?))
       AND ${branchOpenForStay('a', '?', '?')} ORDER BY a.id${manager.queryRunner?.isTransactionActive ? ' FOR SHARE' : ''}`,
      [typeIds, end, start],
    );
    if (!openBranches.length) return [];
    const immediate = start.getTime() <= Date.now() + 60_000;
    let qb = manager.getRepository(Room).createQueryBuilder('r').leftJoinAndSelect('r.room_type','t').leftJoinAndSelect('t.parent','tp').leftJoinAndSelect('r.apartment','a')
      .where('r.room_type_id IN (:...types)',{types:typeIds}).andWhere('r.is_hidden=0 AND r.deleted_at IS NULL')
      .andWhere('r.apartment_id IN (:...branchIds) AND t.apartment_id = r.apartment_id AND t.is_active = 1', { branchIds: openBranches.map(branch => branch.id) })
      .andWhere('NOT EXISTS (SELECT 1 FROM room_blocks rb WHERE rb.room_id = r.room_id AND rb.from_at < :end AND (rb.to_at IS NULL OR rb.to_at > :start))', {start,end})
      .andWhere(immediate ? "r.status = 'available' AND r.housekeeping='clean'" : "r.status NOT IN ('maintenance','inactive')");
    if (apartmentId) {
      qb = qb.andWhere('r.apartment_id = :aptId', { aptId: apartmentId });
    }
    const rooms = await qb.orderBy('r.room_id').getMany();
    const bookings=await manager.getRepository(Booking).createQueryBuilder('b').leftJoinAndSelect('b.booking_rooms','br').leftJoinAndSelect('b.room','legacy')
      .where('b.id != :exclude',{exclude:excludeBookingId})
      .andWhere("((b.booked_start_time<:end AND b.booked_end_time>:start) OR (:immediate = 1 AND b.booking_status='checked_in'))",{start,end,immediate:Number(immediate)})
      .andWhere("(b.booking_status IN ('confirmed','checked_in') OR (b.booking_status IN ('draft','pending_payment') AND (b.hold_expires_at> :now OR (b.hold_expires_at IS NULL AND b.room_id IS NOT NULL))))",{now:new Date()}).getMany();
    const occupied=new Set<number>();const unassigned=new Map<number,number>();
    for(const b of bookings){
      if(b.booking_rooms?.length){for(const line of b.booking_rooms){if(line.room_id)occupied.add(line.room_id);else unassigned.set(line.room_types_id,(unassigned.get(line.room_types_id)||0)+1);}}
      else if(b.room_id)occupied.add(b.room_id);else if(b.room_type_id)unassigned.set(b.room_type_id,(unassigned.get(b.room_type_id)||0)+1);
    }
    const units:AvailableRoomUnit[]=[];
    for(const room of rooms){
      const blocks=Array.isArray(room.blocked_periods)?room.blocked_periods:[];
      if(occupied.has(room.id)||blocks.some(b=>new Date(b.from_at)<end&&(!b.to_at||new Date(b.to_at)>start)))continue;
      units.push({room,type:room.room_type,features:[],featurePricePerNight:0});
    }
    // Existing type-only reservations consume capacity before offering specific rooms.
    const result:AvailableRoomUnit[]=[];
    for(const typeId of typeIds){const pool=units.filter(u=>u.type.id===typeId).sort((a,b)=>a.room.id-b.room.id);result.push(...pool.slice(unassigned.get(typeId)||0));}
    if(result.length){
      const pricing=await policy(manager);
      for(const unit of result){unit.pricing=pricing;unit.arrival=bangkokDateString(start);}
    }
    return result;
  }
  async loadFeatures(units: AvailableRoomUnit[], manager: EntityManager = this.db.manager) {
    if (!units.length) return;
    const byRoom = new Map(units.map(unit => [unit.room.id, unit]));
    const rows = await manager.query(`
      SELECT m.room_id, f.id, f.name
      FROM room_feature_map m JOIN room_features f ON f.id=m.feature_id
      WHERE m.room_id IN (?) AND f.is_active=1
      ORDER BY m.room_id, f.id ${manager.queryRunner?.isTransactionActive ? 'FOR SHARE' : ''}
    `, [[...byRoom.keys()]]);
    for (const unit of units) unit.features = [];
    for (const row of rows) {
      byRoom.get(row.room_id)?.features.push({ id: row.id, name: row.name, extra_price_per_night: 0 });
    }
  }

  featureGroups(units: AvailableRoomUnit[]) {
    const groups = new Map<string, { features: AvailableRoomUnit['features']; roomIds: number[] }>();
    for (const { features } of units) {
      if (!features.length) continue;
      const key = features.map(f => f.id).join('-');
      if (groups.has(key)) continue;
      // A room with extra features also satisfies the selected combination.
      const roomIds = units.filter(unit => features.every(f => unit.features.some(other => other.id === f.id)))
        .map(unit => unit.room.id);
      groups.set(key, { features, roomIds });
    }
    return [...groups.values()];
  }

  guestOffer(unit: AvailableRoomUnit, nights: number, factor: number) {
    const defaults = getSuggestedCapacityDefaults(unit.type.name);
    const snapshot = this.snapshot(unit, nights, factor);
    return {
      id: unit.room.id,
      unit,
      capacity: Number(unit.type.max_occupancy),
      childCapacity: Number(unit.type.child_capacity ?? defaults.child_capacity),
      roomTotal: snapshot.room_total,
      childFee: childFeeForStay(Number(unit.type.child_surcharge ?? defaults.child_surcharge), nights),
      snapshot,
    };
  }
  snapshot(unit:AvailableRoomUnit,nights:number,factor:number,extraBed=false){
    const base=Number(unit.type.base_price);const baseNightly=Math.round(base*factor);const features=unit.features.map(f=>({...f}));const featureNightly=unit.featurePricePerNight;
    const nightly_prices=unit.pricing&&unit.arrival?Array.from({length:nights},(_,i)=>
      night(unit.pricing!,plus(unit.arrival!,i),unit.type.apartment_id,unit.type.id,baseNightly)):undefined;
    const stayTotal=nightly_prices?.reduce((sum,x)=>sum+x.price,0)??baseNightly*nights;
    return {nightly_prices,room_id:unit.room.id,room_number:unit.room.room_number,room_type_id:unit.type.id,base_price_per_night:base,stay_price_factor:factor,base_nightly_price:baseNightly,features,feature_price_per_night:featureNightly,extra_bed:extraBed,extra_bed_price_per_night:extraBed?EXTRA_BED_PRICE_PER_NIGHT:0,nights,room_total:stayTotal+featureNightly*nights,extra_bed_total:extraBed?EXTRA_BED_PRICE_PER_NIGHT*nights:0};
  }
}
