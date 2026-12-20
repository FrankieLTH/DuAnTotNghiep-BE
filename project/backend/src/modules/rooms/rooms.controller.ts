import { policy } from './night-policy';
import { Controller, Get, Param, Query, ParseIntPipe, BadRequestException, NotFoundException, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { RoomsService } from './rooms.service';
import { RecommendationService } from './recommendation.service';
import { BasketService } from './basket.service';
import { AvailabilityService } from './availability.service';
import { computeStayWindow } from '@shared/recommendation';
import { DataSource } from 'typeorm';
import { RoomType } from '../../entities/room.entity';
import { RoomInventoryService } from './room-inventory.service';
import { bangkokDateString, isBangkokDateOnly } from '../../common/utils/bangkok-date';
import { bookingParty } from '@shared/guest-booking';
import { isStayBookableNow } from '../customer/customer-stay-window';

@Controller()
export class RoomsController {
  constructor(
    private readonly roomsService: RoomsService,
    private readonly recommendationService: RecommendationService,
    private readonly basketService: BasketService,
    private readonly availabilityService: AvailabilityService,
    private readonly db: DataSource,
    private readonly inventory: RoomInventoryService,
  ) {}

  @Get('nightly-policy')
  async activePricing(){
    const p=await policy(this.db.manager);
    const branches=await this.db.query('SELECT id,name FROM apartments WHERE status=?',['active']);
    return {...p,branches:Object.fromEntries(branches.map(b=>[b.id,b.name])),campaigns:p.campaigns.filter(c=>c.state==='active').map(({id,name,from,until,branch,mode,value,state,prices})=>({id,name,from,until,branch,mode,value,state,prices}))};
  }

  @Get('room-type-images/:key')
  async roomTypeImage(@Param('key') key: string, @Res({ passthrough: true }) response: Response) {
    if (!/^[a-f0-9]{64}$/.test(key)) throw new NotFoundException();
    const [file] = await this.db.query('SELECT mime_type, content FROM room_image_files WHERE storage_key = ?', [key]);
    if (!file) throw new NotFoundException();
    response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(file.content, { type: file.mime_type });
  }

  @Get('room-types/:id/variants')
  async roomTypeVariants(@Param('id',ParseIntPipe) id:number) {
    const type=await this.db.getRepository(RoomType).findOneBy({id,is_active:true});
    if(!type)throw new BadRequestException('Không tìm thấy loại phòng.');
    const parentId=type.parent_id??type.id;
    let types=await this.db.getRepository(RoomType).find({where:{parent_id:parentId,is_active:true},order:{base_price:'ASC',id:'ASC'}});
    if (!types.length) {
      types = [type];
    }
    const rooms=types.length
      ? await this.db.query('SELECT room_id,room_type_id FROM ROOMS WHERE apartment_id IN (SELECT id FROM apartments WHERE status=\'active\') AND is_hidden=0 AND deleted_at IS NULL AND room_type_id IN ('+types.map(()=>'?').join(',')+') ORDER BY room_id',types.map(row=>row.id))
      : [];
    const amenRows=await this.db.query('SELECT ra.room_types_id AS typeId,a.id,a.name,a.category FROM room_amenities ra JOIN amenities a ON a.id=ra.amenity_id AND a.is_active=1 WHERE ra.room_types_id IN ('+types.map(()=>'?').join(',')+')',types.map(t=>t.id));
    return types.filter(row=>rooms.some(r=>r.room_type_id===row.id)).map(row=>({
      roomTypeId:row.id,
      roomId:rooms.find(room=>room.room_type_id===row.id)?.room_id,
      name:row.name,
      variantLabel:row.name,
      basePrice:Number(row.base_price),
      maxOccupancy:row.max_occupancy,
      childCapacity:Number(row.child_capacity ?? 1),
      maxExtraBeds:Number(row.max_extra_beds ?? 1),
      extraBedPrice:Number(row.extra_bed_price ?? 200000),
      childSurcharge:Number(row.child_surcharge ?? 150000),
      amenities:amenRows.filter(r=>Number(r.typeId)===row.id).map(r=>({id:Number(r.id),name:r.name,category:r.category}))
    }));
  }

  @Get('room-types/:id/calendar')
  async roomTypeCalendar(@Param('id',ParseIntPipe) id:number,@Query('month') month:string,@Query('nights') nightsText:string,@Query('rooms') roomsText:string,@Query('stay_type') stayTypeRaw:string) {
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month||''))throw new BadRequestException('Tháng không hợp lệ.');
    const nights=Number(nightsText||1);
    const rooms=Math.max(1,Math.min(30,Number(roomsText||1)||1));
    const stayType=['overnight','daytime','fullday'].includes(stayTypeRaw||'')?stayTypeRaw:'fullday';
    if(!Number.isInteger(nights)||nights<1||nights>30)throw new BadRequestException('Số đêm phải từ 1 đến 30.');
    const type=await this.db.getRepository(RoomType).findOneBy({id,is_active:true});
    if(!type)throw new BadRequestException('Không tìm thấy biến thể phòng.');
    const [year,monthNumber]=month.split('-').map(Number);
    const days=new Date(Date.UTC(year,monthNumber,0)).getUTCDate();
    const today=bangkokDateString(new Date());
    const dates=Array.from({length:days},(_,index)=>`${month}-${String(index+1).padStart(2,'0')}`);
    const calendar: Array<{date:string;availableCount:number;status:'past'|'available'|'sold_out'}>=[];
    // One availability query per day is expensive under the small QEMU VM.
    // Run small batches in parallel so a month calendar stays inside the FE timeout.
    for(let offset=0;offset<dates.length;offset+=6){
      const batch=dates.slice(offset,offset+6);
      const rows=await Promise.all(batch.map(async date=>{
        if(date<today)return {date,availableCount:0,status:'past' as const};
        const endDate = new Date(Date.UTC(year, monthNumber - 1, Number(date.slice(-2)) + nights)).toISOString().slice(0, 10);
        const availableTypes = await this.availabilityService.getAvailableRoomTypes({
          checkIn: date,
          checkOut: endDate,
          stayType,
          adults: 1,
          children: 0,
          rooms,
          apartmentId: type.apartment_id,
        });
        const availableCount = availableTypes.find(item => item.roomTypeId === id)?.availableCount || 0;
        return {date,availableCount,status:availableCount>=rooms?'available' as const:'sold_out' as const};
      }));
      calendar.push(...rows);
    }
    return {roomTypeId:id,month,nights,days:calendar,suggestedDates:calendar.filter(day=>day.status==='available').slice(0,3).map(day=>day.date)};
  }

  @Get('room-types/:id/options')
  async roomTypeOptions(@Param('id', ParseIntPipe) id: number, @Query('check_in') checkIn: string, @Query('check_out') checkOut: string, @Query('adults') adults: string, @Query('stay_type') stayTypeRaw?: string) {
    const count = Number(adults);
    const stayType = ['overnight', 'daytime', 'fullday'].includes(stayTypeRaw || '') ? stayTypeRaw : 'fullday';
    if (!isBangkokDateOnly(checkIn) || !isBangkokDateOnly(checkOut) || checkOut < checkIn || (stayType !== 'daytime' && checkOut === checkIn) || !Number.isInteger(count) || count < 1 || count > 30) throw new BadRequestException('Ngày lưu trú hoặc số khách không hợp lệ.');
    if (checkIn < bangkokDateString(new Date())) throw new BadRequestException('Ngày nhận phòng không được ở quá khứ.');
    const stay = computeStayWindow(checkIn, checkOut, stayType);
    const type=await this.db.getRepository(RoomType).findOneBy({id,is_active:true});
    if(!type)throw new BadRequestException('Không tìm thấy loại phòng.');
    const parentId = type.parent_id ?? type.id;
    const variants = (await this.db.getRepository(RoomType).find({
      where: [{ id: parentId, is_active: true }, { parent_id: parentId, is_active: true }],
      order: { id: 'ASC' },
    })).filter(variant => variant.apartment_id === type.apartment_id);
    return this.quoteRoomTypes(variants, type.apartment_id, stay, true);
  }

  @Get('rooms/basket-options')
  async basketRoomOptions(
    @Query('apartment_id', ParseIntPipe) apartmentId: number,
    @Query('check_in') checkIn: string,
    @Query('check_out') checkOut: string,
    @Query('stay_type') stayType: string = 'fullday',
  ) {
    if (apartmentId < 1 || !['overnight', 'daytime', 'fullday'].includes(stayType)
      || !isBangkokDateOnly(checkIn) || !isBangkokDateOnly(checkOut) || checkIn < bangkokDateString(new Date())
      || checkOut < checkIn || (stayType !== 'daytime' && checkOut === checkIn)) {
      throw new BadRequestException('Chi nhánh hoặc kỳ lưu trú không hợp lệ.');
    }
    const stay = computeStayWindow(checkIn, checkOut, stayType);
    if (stay.nightsOrDays > 90) throw new BadRequestException('Kỳ lưu trú tối đa 90 đêm.');
    if (!isStayBookableNow(new Date(`${stay.startAt}+07:00`), new Date(`${stay.endAt}+07:00`))) return [];
    const types = await this.db.getRepository(RoomType).find({
      where: { apartment_id: apartmentId, is_active: true },
      order: { id: 'ASC' },
    });
    return this.quoteRoomTypes(types, apartmentId, stay);
  }

  private async quoteRoomTypes(variants: RoomType[], apartmentId: number, stay: ReturnType<typeof computeStayWindow>, includeFeatures = false) {
    const units = await this.inventory.available(variants.map(variant => variant.id),
      new Date(`${stay.startAt}+07:00`), new Date(`${stay.endAt}+07:00`), undefined, 0, apartmentId);
    if (includeFeatures) await this.inventory.loadFeatures(units);
    return variants.flatMap(variant => {
      const available = units.filter(unit => unit.type.id === variant.id);
      if (!available.length) return [];
      const offer = this.inventory.guestOffer(available[0], stay.nightsOrDays, stay.priceFactor);
      return [{
        variantKey: String(variant.id), roomTypeId: variant.id,
        parentId: variant.parent_id ?? variant.id,
        roomIds: available.map(unit => unit.room.id), availableCount: available.length,
        name: variant.name, variantLabel: variant.name, maxOccupancy: offer.capacity,
        childCapacity: offer.childCapacity, childFee: offer.childFee,
        area: Number(variant.area || 0), bedConfig: variant.bed_config,
        features: [], featureGroups: includeFeatures ? this.inventory.featureGroups(available) : undefined,
         featurePricePerNight: offer.snapshot.feature_price_per_night,
        nightlyPrices:offer.snapshot.nightly_prices, basePricePerNight: offer.snapshot.base_nightly_price, nights: stay.nightsOrDays, totalPrice: offer.roomTotal,
      }];
    });
  }

  @Get('apartments')
  async getApartments() {
    return this.roomsService.getApartments();
  }

  @Get('amenities')
  async getAmenities(){return this.roomsService.getAmenities();}

  @Get('room-facilities')
  async getRoomFacilities() {
    return this.roomsService.getRoomFacilities();
  }

  @Get('customer-reviews')
  async getCustomerReviews() {
    return this.roomsService.getCustomerReviews();
  }

  @Get('customer-reviews/list')
  async listCustomerReviews(
    @Query('apartment_id') branch?: string,
    @Query('rating') rating?: string,
    @Query('page') page = '1',
  ) {
    const valid = (value: string, max: number) =>
      typeof value === 'string' && /^[1-9]\d*$/.test(value) && Number(value) <= max;
    if (!valid(page, 2147483647) || (branch !== undefined && !valid(branch, 2147483647))
      || (rating !== undefined && !valid(rating, 5))) {
      throw new BadRequestException('Bộ lọc đánh giá không hợp lệ.');
    }
    return this.roomsService.getCustomerReviews({
      branch: Number(branch || 0), rating: Number(rating || 0), page: Number(page),
    });
  }

  @Get('rooms/baskets')
  async getBaskets(
    @Query('apartment_id') apartment_id?: string,
    @Query('check_in') check_in?: string,
    @Query('check_out') check_out?: string,
    @Query('stay_type') stay_type?: string,
    @Query('adults') adults?: string,
    @Query('children') children?: string,
    @Query('children_0_6') children0To6?: string,
    @Query('children_7_12') children7To12?: string,
    @Query('rooms') rooms?: string,
    @Query('sort') sort?: 'default' | 'price_asc' | 'price_desc',
    @Query('auto_rooms') autoRoomsRaw?: string,
  ) {
    const readCount = (raw: string | undefined, fallback: number) =>
      raw === undefined ? fallback : /^\d+$/.test(raw) ? Number(raw) : NaN;
    const numAdults = readCount(adults, 1);
    const numChildren = readCount(children, 0);
    const numRooms = readCount(rooms, 1);
    const branch = readCount(apartment_id, 0);
    const autoRooms = autoRoomsRaw === undefined ? rooms === undefined : autoRoomsRaw === 'true';
    const groups = {
      children0To6: readCount(children0To6, numChildren === 0 ? 0 : NaN),
      children7To12: readCount(children7To12, numChildren === 0 ? 0 : NaN),
    };
    if (!bookingParty(numAdults, numChildren, groups) || numAdults > 30 || numChildren > 30) {
      throw new BadRequestException('Cần ít nhất 1 khách từ 13 tuổi; tổng hai nhóm tuổi phải bằng số trẻ em đã nhập.');
    }
    if ((!autoRooms && (!Number.isSafeInteger(numRooms) || numRooms < 1 || numRooms > numAdults)) || !Number.isSafeInteger(branch)) {
      throw new BadRequestException('Số phòng phải từ 1 đến số khách từ 13 tuổi và chi nhánh phải hợp lệ.');
    }
    const today = bangkokDateString(new Date());
    const inDate = check_in || today;
    const outDate = check_out || inDate;
    const sType = stay_type || 'fullday';
    if (!isBangkokDateOnly(inDate) || !isBangkokDateOnly(outDate) || !['overnight', 'daytime', 'fullday'].includes(sType)
      || outDate < inDate || (sType !== 'daytime' && outDate === inDate)
      || computeStayWindow(inDate, outDate, sType).nightsOrDays > 90) {
      throw new BadRequestException('Kỳ lưu trú phải hợp lệ và tối đa 90 đêm.');
    }
    if (inDate < today) throw new BadRequestException('Ngày nhận phòng không được ở quá khứ.');
    return this.basketService.searchGuestBaskets({
      apartmentId: branch || undefined,
      checkIn: inDate,
      checkOut: outDate,
      stayType: sType,
      adults: numAdults,
      children: numChildren,
      rooms: numRooms,
      autoRooms,
      sort,
    }, groups);
  }

  @Get('rooms/recommendations')
  async getRecommendations(
    @Query('apartment_id') apartment_id?: string,
    @Query('check_in') check_in?: string,
    @Query('check_out') check_out?: string,
    @Query('stay_type') stay_type?: string,
    @Query('adults') adults?: string,
    @Query('children') children?: string,
    @Query('rooms') rooms?: string,
    @Query('voucher_code') voucher_code?: string,
  ) {
    const numAdults = adults ? parseInt(adults, 10) : 1;
    const numRooms = rooms ? parseInt(rooms, 10) : 1;
    const numChildren = children ? parseInt(children, 10) : 0;
    const inDate = check_in || new Date().toISOString().split('T')[0];
    const outDate = check_out || inDate;
    const sType = stay_type || 'overnight';

    if (numAdults < 1) {
      throw new BadRequestException('Số người lớn (≥15 tuổi) phải từ 1 trở lên.');
    }
    if (numRooms < 1) {
      throw new BadRequestException('Số phòng phải từ 1 trở lên.');
    }
    if (numRooms > numAdults) {
      throw new BadRequestException('Số phòng không được vượt quá số người lớn (mỗi phòng cần tối thiểu 1 người lớn).');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(inDate) || !/^\d{4}-\d{2}-\d{2}$/.test(outDate)) {
      throw new BadRequestException('Ngày lưu trú không hợp lệ.');
    }
    if (inDate < bangkokDateString(new Date())) {
      throw new BadRequestException('Ngày nhận phòng không được ở quá khứ.');
    }
    if (sType !== 'daytime' && sType !== 'daily' && outDate < inDate) {
      throw new BadRequestException('Ngày trả phòng phải sau ngày nhận phòng.');
    }

    return this.recommendationService.getRecommendations({
      apartmentId: apartment_id ? parseInt(apartment_id, 10) : undefined,
      checkIn: inDate,
      checkOut: outDate,
      stayType: sType,
      adults: numAdults,
      children: numChildren,
      rooms: numRooms,
      voucherCode: voucher_code,
    });
  }

  @Get('rooms')
  async getRooms(
    @Query('apartment_id') apartment_id?: string,
    @Query('min_price') min_price?: string,
    @Query('max_price') max_price?: string,
    @Query('status') status?: string,
  ) {
    return this.roomsService.getRooms({
      apartment_id: apartment_id ? parseInt(apartment_id, 10) : undefined,
      min_price: min_price ? parseFloat(min_price) : undefined,
      max_price: max_price ? parseFloat(max_price) : undefined,
      status,
    });
  }

  @Get('rooms/:id')
  async getRoomById(@Param('id', ParseIntPipe) id: number) {
    return this.roomsService.getRoomById(id);
  }

  @Get('services')
  async getServices() {
    return this.roomsService.getServices();
  }
}
