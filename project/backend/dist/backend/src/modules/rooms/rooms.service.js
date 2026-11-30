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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RoomsService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const room_entity_1 = require("../../entities/room.entity");
let RoomsService = class RoomsService {
    constructor(apartmentRepository, roomRepository, serviceRepository) {
        this.apartmentRepository = apartmentRepository;
        this.roomRepository = roomRepository;
        this.serviceRepository = serviceRepository;
    }
    async getApartments() {
        return this.apartmentRepository.find({ where: { status: 'active' } });
    }
    async getRooms(query) {
        const qb = this.roomRepository
            .createQueryBuilder('room')
            .leftJoinAndSelect('room.apartment', 'apartment')
            .leftJoinAndSelect('room.room_type', 'room_type')
            .leftJoinAndSelect('room_type.parent', 'room_type_parent')
            .leftJoinAndSelect('room.images', 'images')
            .leftJoinAndSelect('room.amenities', 'amenities').andWhere('room.is_hidden=0 AND room.deleted_at IS NULL');
        if (query.apartment_id) {
            qb.andWhere('room.apartment_id = :apartment_id', { apartment_id: query.apartment_id });
        }
        if (query.status) {
            qb.andWhere('room.status = :status', { status: query.status });
        }
        const rooms = await qb.getMany();
        const typeAmenities = await this.amenitiesByType(rooms.map(r => r.room_type_id));
        const typeImages = await this.imagesByType(rooms.map(r => r.room_type_id));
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
            images: [...new Set([...(r.images ? r.images.map((img) => img.image_url) : []), ...(typeImages.get(r.room_type_id) || [])])],
            amenities: this.mergedAmenities(r, typeAmenities.get(r.room_type_id) || []),
        }));
    }
    async getRoomById(id) {
        const room = await this.roomRepository.findOne({
            where: { id },
            relations: ['apartment', 'room_type', 'room_type.parent', 'images', 'amenities'],
        });
        if (!room || room.is_hidden || room.deleted_at) {
            throw new common_1.NotFoundException('Không tìm thấy thông tin phòng');
        }
        const typeAmenities = await this.amenitiesByType([room.room_type_id]);
        const typeImages = await this.imagesByType([room.room_type_id]);
        return {
            ...this.roomPrices(room),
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
            images: [...new Set([...(room.images ? room.images.map((img) => img.image_url) : []), ...(typeImages.get(room.room_type_id) || [])])],
            amenities: this.mergedAmenities(room, typeAmenities.get(room.room_type_id) || []),
        };
    }
    async getServices() {
        return this.serviceRepository.find({ where: { is_active: true } });
    }
    async getAmenities() { return this.roomRepository.manager.query('SELECT id,name,category FROM amenities ORDER BY category,name'); }
    async parentOf(typeIds) {
        const ids = [...new Set(typeIds)];
        const map = new Map();
        if (!ids.length)
            return map;
        const rows = await this.roomRepository.manager.query(`SELECT id,parent_id FROM room_types WHERE id IN (${ids.map(() => '?').join(',')})`, ids);
        for (const r of rows) {
            map.set(Number(r.id), r.parent_id ? Number(r.parent_id) : Number(r.id));
        }
        return map;
    }
    async amenitiesByType(typeIds) {
        const result = new Map();
        const ids = [...new Set(typeIds)];
        if (!ids.length)
            return result;
        const parentOf = await this.parentOf(ids);
        const parentIds = [...new Set([...parentOf.values()])];
        const rows = await this.roomRepository.manager.query(`SELECT ra.room_types_id AS typeId,a.id,a.name,a.category FROM room_amenities ra JOIN amenities a ON a.id=ra.amenity_id WHERE ra.room_types_id IN (${parentIds.map(() => '?').join(',')})`, parentIds);
        const byParent = new Map();
        for (const row of rows) {
            const list = byParent.get(Number(row.typeId)) || [];
            list.push({ id: Number(row.id), name: row.name, category: row.category });
            byParent.set(Number(row.typeId), list);
        }
        for (const id of ids) {
            result.set(id, byParent.get(parentOf.get(id)) || []);
        }
        return result;
    }
    async imagesByType(typeIds) {
        const result = new Map();
        const ids = [...new Set(typeIds)];
        if (!ids.length)
            return result;
        const parentOf = await this.parentOf(ids);
        const parentIds = [...new Set([...parentOf.values()])];
        const rows = await this.roomRepository.manager.query(`SELECT room_types_id AS typeId,image_url FROM ROOM_IMAGES WHERE room_id IS NULL AND room_types_id IN (${parentIds.map(() => '?').join(',')}) ORDER BY id`, parentIds);
        const byParent = new Map();
        for (const row of rows) {
            const list = byParent.get(Number(row.typeId)) || [];
            list.push(row.image_url);
            byParent.set(Number(row.typeId), list);
        }
        for (const id of ids) {
            result.set(id, byParent.get(parentOf.get(id)) || []);
        }
        return result;
    }
    mergedAmenities(room, typeAmenities) {
        return [...new Map([...typeAmenities, ...(room.amenities || []).map(a => ({ id: a.id, name: a.name, category: a.category }))].map(a => [a.id, a])).values()];
    }
    roomPrices(room) { const price = Number(room.room_type?.base_price || 0); return { features: [], feature_surcharge_per_night: 0, base_type_price: price, effective_price_per_night: price }; }
};
exports.RoomsService = RoomsService;
exports.RoomsService = RoomsService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(room_entity_1.Apartment)),
    __param(1, (0, typeorm_1.InjectRepository)(room_entity_1.Room)),
    __param(2, (0, typeorm_1.InjectRepository)(room_entity_1.Service)),
    __metadata("design:paramtypes", [typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository])
], RoomsService);
//# sourceMappingURL=rooms.service.js.map