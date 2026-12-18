import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Apartment, Room, Service } from '../../entities/room.entity';
import { branchOperationColumns } from './branch-availability';

@Injectable()
export class RoomsService {
  constructor(
    @InjectRepository(Apartment)
    private apartmentRepository: Repository<Apartment>,
    @InjectRepository(Room)
    private roomRepository: Repository<Room>,
    @InjectRepository(Service)
    private serviceRepository: Repository<Service>,
  ) {}

  async getApartments() {
    return this.apartmentRepository.query(`SELECT a.id, a.name, a.address, a.hotline, a.status,
      ${branchOperationColumns('a')} FROM apartments a WHERE a.status='active' ORDER BY a.id`);
  }

  async getRooms(query: { apartment_id?: number; min_price?: number; max_price?: number; status?: string }) {
    const qb = this.roomRepository
      .createQueryBuilder('room')
      .leftJoinAndSelect('room.apartment', 'apartment')
      .leftJoinAndSelect('room.room_type', 'room_type')
      .leftJoinAndSelect('room_type.parent', 'room_type_parent')
      .leftJoinAndSelect('room.images', 'images')
      .leftJoinAndSelect('room.amenities', 'amenities').andWhere("room.is_hidden=0 AND room.deleted_at IS NULL AND room_type.is_active=1 AND apartment.status='active'");

    if (query.apartment_id) {
      qb.andWhere('room.apartment_id = :apartment_id', { apartment_id: query.apartment_id });
    }

    if (query.status) {
      qb.andWhere('room.status = :status', { status: query.status });
    }

    const rooms = await qb.getMany();

    const typeAmenities=await this.amenitiesByType(rooms.map(r=>r.room_type_id));
    const typeImages=await this.imagesByType(rooms.map(r=>r.room_type_id));
    return rooms.map((r) => ({
      ...this.roomPrices(r),
      id: r.id,
      apartment_id: r.apartment_id,
      apartment_name: r.apartment?.name,
      address: r.apartment?.address,
      room_type_id: r.room_type_id,
      room_type_parent_id: r.room_type?.parent?.id || null,
      room_type_parent_name: r.room_type?.parent?.name || r.room_type?.name,
      room_type_name: r.room_type?.name,
      description: r.room_type?.description || '',
      area: r.room_type?.area || 0,
      bed_type: r.room_type?.bed_config || '',
      room_number: r.room_number,
      status: r.status,
      base_price: r.room_type ? Number(r.room_type.base_price) : 0,
      max_occupancy: r.room_type ? r.room_type.max_occupancy : 2,
      last_maintenance_date: r.last_maintenance_date,
      images: [...new Set([...(r.images ? r.images.map((img) => img.image_url) : []), ...(typeImages.get(r.room_type_id)||[])])],
      amenities: this.mergedAmenities(r,typeAmenities.get(r.room_type_id)||[]),
    }));
  }

  async getRoomById(id: number) {
    const room = await this.roomRepository.findOne({
      where: { id },
      relations: ['features','apartment', 'room_type', 'room_type.parent', 'images', 'amenities'],
    });

    if (!room || room.is_hidden || room.deleted_at || !room.room_type?.is_active || room.apartment?.status!=='active') {
      throw new NotFoundException('Không tìm thấy thông tin phòng');
    }

    const typeAmenities=await this.amenitiesByType([room.room_type_id]);
    const typeImages=await this.imagesByType([room.room_type_id]);
    return {
      ...this.roomPrices(room),
      features: (room.features||[]).filter(f=>f.is_active),
      id: room.id,
      apartment_id: room.apartment_id,
      apartment_name: room.apartment?.name,
      address: room.apartment?.address,
      room_type_id: room.room_type_id,
      room_type_parent_id: room.room_type?.parent?.id || null,
      room_type_parent_name: room.room_type?.parent?.name || room.room_type?.name,
      room_type_name: room.room_type?.name,
      description: room.room_type?.description || '',
      area: room.room_type?.area || 0,
      bed_type: room.room_type?.bed_config || '',
      room_number: room.room_number,
      status: room.status,
      base_price: room.room_type ? Number(room.room_type.base_price) : 0,
      max_occupancy: room.room_type ? room.room_type.max_occupancy : 2,
      last_maintenance_date: room.last_maintenance_date,
      images: [...new Set([...(room.images ? room.images.map((img) => img.image_url) : []), ...(typeImages.get(room.room_type_id)||[])])],
      amenities: this.mergedAmenities(room,typeAmenities.get(room.room_type_id)||[]),
    };
  }

  async getServices() {
    return this.serviceRepository.find({ where: { is_active: true } });
  }

  async getRoomFacilities() {
    return this.roomRepository.manager.query(`
      SELECT DISTINCT f.id, f.name, f.category
      FROM room_features f
      JOIN room_feature_map m ON m.feature_id = f.id
      JOIN rooms r ON r.room_id = m.room_id
      JOIN room_types t ON t.id = r.room_type_id JOIN apartments a ON a.id=r.apartment_id AND a.status='active'
      WHERE f.is_active = 1 AND t.is_active = 1
        AND r.is_hidden = 0 AND r.deleted_at IS NULL AND r.status <> 'inactive'
      ORDER BY f.category, f.name
    `);
  }

  async getCustomerReviews(filters?: { branch: number; rating: number; page: number }) {
    const pageSize = 6;
    const params: number[] = [];
    if (filters?.branch) params.push(filters.branch);
    if (filters?.rating) params.push(filters.rating);
    const rows = await this.roomRepository.manager.query(`
      SELECT review.id, review.rating, review.is_demo, review.created_at,
        ${filters ? `review.apartment_id, TRIM(review.staff_reply) AS staff_reply,
          COUNT(*) OVER() AS total, TRIM(review.comment)` : `CASE WHEN CHAR_LENGTH(TRIM(review.comment)) > 480
          THEN CONCAT(LEFT(TRIM(review.comment), 480), '…')
          ELSE TRIM(review.comment)
        END`} AS comment,
        CASE WHEN review.is_demo = 1 AND TRIM(customer.full_name) REGEXP '[0-9]+$'
          THEN CONCAT('Khách ', REGEXP_SUBSTR(TRIM(customer.full_name), '[0-9]+$'))
          ELSE CONCAT(UPPER(LEFT(TRIM(customer.full_name), 1)), '. ',
            SUBSTRING_INDEX(TRIM(customer.full_name), ' ', -1))
        END AS author,
        CASE WHEN review.is_demo = 1 AND TRIM(customer.full_name) REGEXP '[0-9]{2,}$'
          THEN CONCAT(UPPER(LEFT(TRIM(customer.full_name), 1)), RIGHT(TRIM(customer.full_name), 2))
          ELSE UPPER(CONCAT(LEFT(TRIM(customer.full_name), 1),
            LEFT(SUBSTRING_INDEX(TRIM(customer.full_name), ' ', -1), 1)))
        END AS avatar_initials,
        apartment.name AS apartment_name
      FROM reviews review
      LEFT JOIN bookings booking ON booking.id = review.booking_id
        AND booking.customer_id = review.customer_id
        AND booking.apartment_id = review.apartment_id
      JOIN customer ON customer.customer_id = review.customer_id
      JOIN apartments apartment ON apartment.id = review.apartment_id
      WHERE review.is_hidden = 0 AND customer.is_hidden = 0 AND CHAR_LENGTH(TRIM(customer.full_name)) > 0
        AND ((booking.booking_status = 'checked_out' AND booking.is_archived = 0)
          ${filters ? 'OR (review.is_demo = 1 AND review.booking_id IS NULL)' : ''})
        AND review.rating BETWEEN 1 AND 5 AND CHAR_LENGTH(TRIM(review.comment)) > 0
        ${filters?.branch ? 'AND review.apartment_id = ?' : ''}
        ${filters?.rating ? 'AND review.rating = ?' : ''}
      ORDER BY ${filters ? '' : 'review.is_demo, '}review.created_at DESC, review.id DESC
      LIMIT ? OFFSET ?
    `, [...params, filters ? pageSize : 5, filters ? (filters.page - 1) * pageSize : 0]);
    if (!filters) return rows;
    return {
      total: Number(rows[0]?.total ?? 0), pageSize,
      items: rows.map(({ total, ...review }) => review),
    };
  }
  async getAmenities(){return this.roomRepository.manager.query('SELECT id,name,category FROM amenities WHERE is_active=1 ORDER BY category,name');}
  private async parentOf(typeIds:number[]){
    const ids=[...new Set(typeIds)];
    const map=new Map<number,number>();
    if(!ids.length)return map;
    const rows=await this.roomRepository.manager.query(`SELECT id,parent_id FROM room_types WHERE id IN (${ids.map(()=>'?').join(',')})`,ids);
    for(const r of rows){map.set(Number(r.id), r.parent_id?Number(r.parent_id):Number(r.id));}
    return map;
  }
  private async amenitiesByType(typeIds:number[]){
    const result=new Map<number,{id:number;name:string;category:string}[]>();
    const ids=[...new Set(typeIds)];
    if(!ids.length)return result;
    const parentOf=await this.parentOf(ids);
    const parentIds=[...new Set([...parentOf.values()])];
    const rows=await this.roomRepository.manager.query(`SELECT ra.room_types_id AS typeId,a.id,a.name,a.category FROM room_amenities ra JOIN amenities a ON a.id=ra.amenity_id AND a.is_active=1 WHERE ra.room_types_id IN (${parentIds.map(()=>'?').join(',')})`,parentIds);
    const byParent=new Map<number,{id:number;name:string;category:string}[]>();
    for(const row of rows){const list=byParent.get(Number(row.typeId))||[];list.push({id:Number(row.id),name:row.name,category:row.category});byParent.set(Number(row.typeId),list);}
    for(const id of ids){result.set(id, byParent.get(parentOf.get(id)!)||[]);}
    return result;
  }
  private async imagesByType(typeIds:number[]){
    const result=new Map<number,string[]>();
    const ids=[...new Set(typeIds)];
    if(!ids.length)return result;
    const parentOf=await this.parentOf(ids);
    const parentIds=[...new Set([...parentOf.values()])];
    const rows=await this.roomRepository.manager.query(`SELECT room_types_id AS typeId,image_url FROM ROOM_IMAGES WHERE room_id IS NULL AND room_types_id IN (${parentIds.map(()=>'?').join(',')}) ORDER BY id`,parentIds);
    const byParent=new Map<number,string[]>();
    for(const row of rows){const list=byParent.get(Number(row.typeId))||[];list.push(row.image_url);byParent.set(Number(row.typeId),list);}
    for(const id of ids){result.set(id, byParent.get(parentOf.get(id)!)||[]);}
    return result;
  }
  private mergedAmenities(room:Room,typeAmenities:{id:number;name:string;category:string}[]){
    return [...new Map([...typeAmenities,...(room.amenities||[]).map(a=>({id:a.id,name:a.name,category:a.category}))].map(a=>[a.id,a])).values()];
  }
  private roomPrices(room:Room){const price=Number(room.room_type?.base_price||0);return {features:[],feature_surcharge_per_night:0,base_type_price:price,effective_price_per_night:price};}
}
