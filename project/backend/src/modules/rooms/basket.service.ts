import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { OnEvent } from '@nestjs/event-emitter';
import { AvailabilityService } from './availability.service';
import { RoomInventoryService } from './room-inventory.service';
import { bookingParty, ChildGroups, findGuestRoomPlan } from '@shared/guest-booking';
import { computeStayWindow } from '@shared/stay-window';
import { nearbyRooms } from '@shared/front-desk';
import { isStayBookableNow } from '../customer/customer-stay-window';
import {
  SearchCriteria,
  AvailableRoomType,
  Basket,
  BasketConfig,
  DEFAULT_BASKET_CONFIG,
  buildBaskets,
  fallbackBaskets,
  VoucherRule,
} from '@shared/index';

@Injectable()
export class BasketService {
  private readonly logger = new Logger(BasketService.name);
  private cache = new Map<string, { baskets: Basket[]; expiresAt: number }>();

  constructor(
    private readonly dataSource: DataSource,
    private readonly availabilityService: AvailabilityService,
    private readonly inventory: RoomInventoryService,
  ) {}

  async searchGuestBaskets(criteria: SearchCriteria, groups: ChildGroups): Promise<Basket[]> {
    const party = bookingParty(criteria.adults, criteria.children, groups);
    if (!party) return [];
    const window = computeStayWindow(criteria.checkIn, criteria.checkOut, criteria.stayType);
    const start = new Date(`${window.startAt}+07:00`);
    const end = new Date(`${window.endAt}+07:00`);
    if (!isStayBookableNow(start, end)) return [];
    const typeRows: { id: number }[] = await this.dataSource.query(
      'SELECT id FROM room_types WHERE is_active = 1' + (criteria.apartmentId ? ' AND apartment_id = ?' : '') + ' ORDER BY id',
      criteria.apartmentId ? [criteria.apartmentId] : [],
    );
    const units = await this.inventory.available(typeRows.map(row => Number(row.id)), start, end, undefined, 0, criteria.apartmentId);
    type Offer = ReturnType<RoomInventoryService['guestOffer']>;
    const branches = new Map<number, Offer[]>();
    for (const unit of units) {
      const branch = branches.get(unit.type.apartment_id) ?? [];
      branch.push(this.inventory.guestOffer(unit, window.nightsOrDays, window.priceFactor));
      branches.set(unit.type.apartment_id, branch);
    }
    const baskets: Basket[] = [];
    for (const [apartmentId, offers] of branches) {
      const plan = findGuestRoomPlan(offers, party, { roomCount: criteria.autoRooms ? undefined : criteria.rooms });
      if (!plan) continue;
      const signature = (offer:Offer) => [offer.unit.type.id,offer.roomTotal,offer.childFee,offer.capacity,
        offer.childCapacity,offer.unit.features.map(f=>f.id).join(',')].join(':');
      const shortlist = nearbyRooms(plan.assignments.map(({room}) => offers
        .filter(offer=>signature(offer)===signature(room))
        .map(offer=>({offer,id:offer.id,floor:offer.unit.room.floor,roomNumber:offer.unit.room.room_number}))));
      const items = new Map<string, Basket['items'][number]>();
      for (const [index,assignment] of plan.assignments.entries()) {
        const room = shortlist[index]?.offer ?? assignment.room;
        const { unit, snapshot } = room;
        const key = `${unit.type.id}-${unit.features.map(feature => feature.id).join('-')}`;
        const item = items.get(key) ?? {
          variantKey: key,
          roomTypeId: unit.type.id,
          roomId: room.id,
          roomIds: [],
          roomTypeName: unit.type.name,
          quantity: 0,
          maxOccupancy: room.capacity,
          childCapacity: room.childCapacity,
          childFee: room.childFee,
          basePrice: Number(unit.type.base_price),
          unitPrice: room.roomTotal,
          nightlyPrices: snapshot.nightly_prices,
          area: Number(unit.type.area || 0),
          bedConfig: unit.type.bed_config,
          features: snapshot.features,
          featurePricePerNight: snapshot.feature_price_per_night,
          guests: [],
        };
        item.quantity++;
        item.roomIds.push(room.id);
        item.guests.push({ adults: assignment.adults, children: assignment.children });
        items.set(key, item);
      }
      const count = plan.assignments.length;
      const spare = plan.capacity - party.capacity;
      baskets.push({
        id: `guest-${apartmentId}-${count}`, apartmentId,
        apartmentName: offers[0].unit.room.apartment?.name,
        items: [...items.values()], totalRooms: count, totalCapacity: plan.capacity, spare,
        roomSubtotal: plan.roomTotal, childSurchargeTotal: plan.childSurcharge,
        totalPrice: plan.total, nightlyPrice: Math.round(plan.total / window.nightsOrDays),
        tags: spare === 0 ? ['exact_fit'] : [], reasons: [],
      });
    }
    const byValue = (a: Basket, b: Basket) => a.totalPrice - b.totalPrice || a.totalRooms - b.totalRooms || a.spare - b.spare;
    baskets.sort(byValue);
    if (baskets.length) baskets[0].tags.push('cheapest');
    return criteria.sort === 'price_desc'
      ? [...baskets].sort((a, b) => b.totalPrice - a.totalPrice || byValue(a, b))
      : baskets;
  }

  /**
   * Xóa toàn bộ cache khi có booking mới hoặc phòng thay đổi trạng thái
   */
  @OnEvent('booking.*')
  @OnEvent('room.*')
  public invalidateCache(): void {
    this.cache.clear();
    this.logger.log('Basket cache invalidated');
  }

  /**
   * Tìm kiếm và xây dựng danh sách Giỏ phòng
   */
  async getBaskets(criteria: SearchCriteria): Promise<Basket[]> {
    return (await this.getBasketsWithAvailability(criteria)).baskets;
  }

  getAvailableRoomVariants(criteria: SearchCriteria) {
    return this.availabilityService.getAvailableRoomVariants(criteria);
  }

  async getBasketsWithAvailability(criteria: SearchCriteria): Promise<{
    baskets: Basket[];
    maxAvailableRoomsAtOneBranch: number;
  }> {
    const cacheKey = [
      criteria.apartmentId || 'all',
      criteria.checkIn,
      criteria.checkOut,
      criteria.stayType,
      criteria.adults,
      criteria.children,
      criteria.rooms,
      criteria.autoRooms ? 'auto' : 'fixed',
      criteria.voucherCode || '',
      criteria.sort || 'default',
    ].join('_');

    const now = Date.now();
    const cached = this.cache.get(cacheKey);
    // Availability and feature fees are read live so an admin change cannot leave a stale paid quote.

    // 1. Lấy danh sách loại phòng còn trống từ AvailabilityService
    const availableTypes = await this.availabilityService.getAvailableRoomTypes(criteria);
    const roomsByBranch = new Map<number, number>();
    for (const type of availableTypes) {
      roomsByBranch.set(type.apartmentId, (roomsByBranch.get(type.apartmentId) ?? 0) + type.availableCount);
    }
    const maxAvailableRoomsAtOneBranch = Math.max(0, ...roomsByBranch.values());

    // 2. Tra cứu voucher nếu khách có nhập mã
    let voucherRule: VoucherRule | null = null;
    if (criteria.voucherCode && criteria.voucherCode.trim().length > 0) {
      voucherRule = await this.findVoucher(criteria.voucherCode.trim());
    }

    // 3. Sinh danh sách Giỏ phòng chuẩn (0 <= spare <= 3, mỗi phòng >= 1 người lớn)
    let baskets: Basket[];
    if (criteria.autoRooms) {
      const flexible: Basket[] = [];
      const maxRooms = Math.min(10, criteria.adults);
      for (let roomCount = 1; roomCount <= maxRooms; roomCount++) {
        flexible.push(...buildBaskets({ ...criteria, rooms: roomCount }, availableTypes, DEFAULT_BASKET_CONFIG, voucherRule));
      }
      if (flexible.length === 0) {
        const widerFit = { ...DEFAULT_BASKET_CONFIG, maxSpare: 6 };
        for (let roomCount = 1; roomCount <= maxRooms; roomCount++) {
          flexible.push(...buildBaskets({ ...criteria, rooms: roomCount }, availableTypes, widerFit, voucherRule));
        }
      }
      const unique = new Map<string, Basket>();
      for (const basket of flexible) {
        const key = `${basket.apartmentId || 0}|${basket.items.map(item => `${item.variantKey || item.roomTypeId}x${item.quantity}`).sort().join('|')}`;
        if (!unique.has(key)) unique.set(key, { ...basket, id: `basket_auto_${unique.size + 1}` });
      }
      baskets = [...unique.values()];
      baskets.sort((a, b) => {
        if (criteria.sort === 'price_asc') return a.totalPrice - b.totalPrice;
        if (criteria.sort === 'price_desc') return b.totalPrice - a.totalPrice;
        if (a.spare !== b.spare) return a.spare - b.spare;
        if (a.totalRooms !== b.totalRooms) return a.totalRooms - b.totalRooms;
        return a.totalPrice - b.totalPrice;
      });
      baskets = baskets.slice(0, DEFAULT_BASKET_CONFIG.maxBaskets);
    } else {
      baskets = buildBaskets(criteria, availableTypes, DEFAULT_BASKET_CONFIG, voucherRule);
    }

    // 4. Nếu không có giỏ nào phù hợp, áp dụng cấp độ nới lỏng (fallback)
    if (baskets.length === 0 && !criteria.autoRooms) {
      baskets = fallbackBaskets(criteria, availableTypes, DEFAULT_BASKET_CONFIG, voucherRule);
    }

    // Sắp xếp lại danh sách kết quả nếu khách chọn sort
    if (criteria.sort === 'price_asc') {
      baskets.sort((a, b) => a.totalPrice - b.totalPrice);
    } else if (criteria.sort === 'price_desc') {
      baskets.sort((a, b) => b.totalPrice - a.totalPrice);
    }

    // Lưu cache 30 giây


    return { baskets, maxAvailableRoomsAtOneBranch };
  }

  private async findVoucher(code: string): Promise<VoucherRule | null> {
    try {
      const rows = await this.dataSource.query(
        `SELECT code, discount_type, discount_value, max_discount_amount, min_order_value
         FROM vouchers
         WHERE UPPER(code) = UPPER(?) AND is_active = 1
           AND (valid_to IS NULL OR valid_to >= CURDATE())
         LIMIT 1`,
        [code]
      );
      if (rows && rows.length > 0) {
        return {
          code: rows[0].code,
          discount_type: rows[0].discount_type,
          discount_value: Number(rows[0].discount_value),
          max_discount_amount: rows[0].max_discount_amount ? Number(rows[0].max_discount_amount) : undefined,
          min_order_value: rows[0].min_order_value ? Number(rows[0].min_order_value) : undefined,
        };
      }
    } catch (err) {
      this.logger.warn(`Lỗi tra cứu voucher: ${err}`);
    }
    return null;
  }
}
