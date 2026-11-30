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
Object.defineProperty(exports, "__esModule", { value: true });
exports.StayTypeConfig = exports.Service = exports.RoomImage = exports.Amenity = exports.Room = exports.RoomBlock = exports.RoomFeature = exports.RoomGroup = exports.RoomType = exports.Apartment = void 0;
const typeorm_1 = require("typeorm");
let Apartment = class Apartment {
};
exports.Apartment = Apartment;
__decorate([
    (0, typeorm_1.PrimaryGeneratedColumn)(),
    __metadata("design:type", Number)
], Apartment.prototype, "id", void 0);
__decorate([
    (0, typeorm_1.Column)(),
    __metadata("design:type", String)
], Apartment.prototype, "name", void 0);
__decorate([
    (0, typeorm_1.Column)(),
    __metadata("design:type", String)
], Apartment.prototype, "address", void 0);
__decorate([
    (0, typeorm_1.Column)({ nullable: true }),
    __metadata("design:type", String)
], Apartment.prototype, "hotline", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'enum', enum: ['active', 'hidden', 'inactive', 'under_construction'], default: 'active' }),
    __metadata("design:type", String)
], Apartment.prototype, "status", void 0);
__decorate([
    (0, typeorm_1.CreateDateColumn)(),
    __metadata("design:type", Date)
], Apartment.prototype, "created_at", void 0);
__decorate([
    (0, typeorm_1.UpdateDateColumn)(),
    __metadata("design:type", Date)
], Apartment.prototype, "updated_at", void 0);
exports.Apartment = Apartment = __decorate([
    (0, typeorm_1.Entity)('apartments')
], Apartment);
let RoomType = class RoomType {
};
exports.RoomType = RoomType;
__decorate([
    (0, typeorm_1.PrimaryGeneratedColumn)(),
    __metadata("design:type", Number)
], RoomType.prototype, "id", void 0);
__decorate([
    (0, typeorm_1.Column)(),
    __metadata("design:type", String)
], RoomType.prototype, "name", void 0);
__decorate([
    (0, typeorm_1.Column)(),
    __metadata("design:type", Number)
], RoomType.prototype, "apartment_id", void 0);
__decorate([
    (0, typeorm_1.ManyToOne)(() => Apartment),
    (0, typeorm_1.JoinColumn)({ name: 'apartment_id' }),
    __metadata("design:type", Apartment)
], RoomType.prototype, "apartment", void 0);
__decorate([
    (0, typeorm_1.Column)('decimal', { precision: 12, scale: 2 }),
    __metadata("design:type", Number)
], RoomType.prototype, "base_price", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'int', nullable: true }),
    __metadata("design:type", Number)
], RoomType.prototype, "parent_id", void 0);
__decorate([
    (0, typeorm_1.ManyToOne)(() => RoomType, { nullable: true }),
    (0, typeorm_1.JoinColumn)({ name: 'parent_id' }),
    __metadata("design:type", RoomType)
], RoomType.prototype, "parent", void 0);
__decorate([
    (0, typeorm_1.Column)(),
    __metadata("design:type", Number)
], RoomType.prototype, "max_occupancy", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'text', nullable: true }),
    __metadata("design:type", String)
], RoomType.prototype, "description", void 0);
__decorate([
    (0, typeorm_1.Column)({ default: '1 giường đôi' }),
    __metadata("design:type", String)
], RoomType.prototype, "bed_config", void 0);
__decorate([
    (0, typeorm_1.Column)({ default: 28 }),
    __metadata("design:type", Number)
], RoomType.prototype, "area", void 0);
__decorate([
    (0, typeorm_1.Column)({ default: true }),
    __metadata("design:type", Boolean)
], RoomType.prototype, "is_active", void 0);
__decorate([
    (0, typeorm_1.CreateDateColumn)(),
    __metadata("design:type", Date)
], RoomType.prototype, "created_at", void 0);
exports.RoomType = RoomType = __decorate([
    (0, typeorm_1.Entity)('room_types')
], RoomType);
let RoomGroup = class RoomGroup {
};
exports.RoomGroup = RoomGroup;
__decorate([
    (0, typeorm_1.PrimaryGeneratedColumn)(),
    __metadata("design:type", Number)
], RoomGroup.prototype, "id", void 0);
__decorate([
    (0, typeorm_1.Column)({ unique: true }),
    __metadata("design:type", String)
], RoomGroup.prototype, "name", void 0);
__decorate([
    (0, typeorm_1.Column)({ default: true }),
    __metadata("design:type", Boolean)
], RoomGroup.prototype, "is_active", void 0);
__decorate([
    (0, typeorm_1.CreateDateColumn)(),
    __metadata("design:type", Date)
], RoomGroup.prototype, "created_at", void 0);
exports.RoomGroup = RoomGroup = __decorate([
    (0, typeorm_1.Entity)('room_groups')
], RoomGroup);
let RoomFeature = class RoomFeature {
};
exports.RoomFeature = RoomFeature;
__decorate([
    (0, typeorm_1.PrimaryGeneratedColumn)(),
    __metadata("design:type", Number)
], RoomFeature.prototype, "id", void 0);
__decorate([
    (0, typeorm_1.Column)({ unique: true }),
    __metadata("design:type", String)
], RoomFeature.prototype, "name", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'enum', enum: ['view', 'sunlight', 'comfort', 'amenity'] }),
    __metadata("design:type", String)
], RoomFeature.prototype, "category", void 0);
__decorate([
    (0, typeorm_1.Column)({ default: true }),
    __metadata("design:type", Boolean)
], RoomFeature.prototype, "is_active", void 0);
__decorate([
    (0, typeorm_1.CreateDateColumn)(),
    __metadata("design:type", Date)
], RoomFeature.prototype, "created_at", void 0);
exports.RoomFeature = RoomFeature = __decorate([
    (0, typeorm_1.Entity)('room_features')
], RoomFeature);
let RoomBlock = class RoomBlock {
};
exports.RoomBlock = RoomBlock;
__decorate([
    (0, typeorm_1.PrimaryGeneratedColumn)(),
    __metadata("design:type", Number)
], RoomBlock.prototype, "id", void 0);
__decorate([
    (0, typeorm_1.Column)(),
    __metadata("design:type", Number)
], RoomBlock.prototype, "room_id", void 0);
__decorate([
    (0, typeorm_1.ManyToOne)('Room', 'room_blocks', { onDelete: 'CASCADE' }),
    (0, typeorm_1.JoinColumn)({ name: 'room_id' }),
    __metadata("design:type", Object)
], RoomBlock.prototype, "room", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'datetime' }),
    __metadata("design:type", Date)
], RoomBlock.prototype, "from_at", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'datetime', nullable: true }),
    __metadata("design:type", Date)
], RoomBlock.prototype, "to_at", void 0);
__decorate([
    (0, typeorm_1.Column)({ length: 500 }),
    __metadata("design:type", String)
], RoomBlock.prototype, "reason", void 0);
__decorate([
    (0, typeorm_1.Column)({ nullable: true, length: 100 }),
    __metadata("design:type", String)
], RoomBlock.prototype, "created_by", void 0);
__decorate([
    (0, typeorm_1.CreateDateColumn)(),
    __metadata("design:type", Date)
], RoomBlock.prototype, "created_at", void 0);
exports.RoomBlock = RoomBlock = __decorate([
    (0, typeorm_1.Entity)('room_blocks')
], RoomBlock);
let Room = class Room {
    get room_id() { return this.id; }
    set room_id(value) { this.id = value; }
    get room_group_name() {
        return this.room_group?.name;
    }
    get blocked_periods() {
        return this.room_blocks || [];
    }
};
exports.Room = Room;
__decorate([
    (0, typeorm_1.PrimaryGeneratedColumn)({ name: 'room_id' }),
    __metadata("design:type", Number)
], Room.prototype, "id", void 0);
__decorate([
    (0, typeorm_1.Column)(),
    __metadata("design:type", Number)
], Room.prototype, "apartment_id", void 0);
__decorate([
    (0, typeorm_1.ManyToOne)(() => Apartment),
    (0, typeorm_1.JoinColumn)({ name: 'apartment_id' }),
    __metadata("design:type", Apartment)
], Room.prototype, "apartment", void 0);
__decorate([
    (0, typeorm_1.Column)(),
    __metadata("design:type", Number)
], Room.prototype, "room_type_id", void 0);
__decorate([
    (0, typeorm_1.ManyToOne)(() => RoomType),
    (0, typeorm_1.JoinColumn)({ name: 'room_type_id' }),
    __metadata("design:type", RoomType)
], Room.prototype, "room_type", void 0);
__decorate([
    (0, typeorm_1.Column)(),
    __metadata("design:type", String)
], Room.prototype, "room_number", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'int', default: 1 }),
    __metadata("design:type", Number)
], Room.prototype, "floor", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'int', nullable: true }),
    __metadata("design:type", Number)
], Room.prototype, "room_group_id", void 0);
__decorate([
    (0, typeorm_1.ManyToOne)(() => RoomGroup, { nullable: true, onDelete: 'SET NULL' }),
    (0, typeorm_1.JoinColumn)({ name: 'room_group_id' }),
    __metadata("design:type", RoomGroup)
], Room.prototype, "room_group", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'text', nullable: true }),
    __metadata("design:type", String)
], Room.prototype, "note", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'enum', enum: ['clean', 'dirty'], default: 'clean' }),
    __metadata("design:type", String)
], Room.prototype, "housekeeping", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'datetime', nullable: true }),
    __metadata("design:type", Date)
], Room.prototype, "deleted_at", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'enum', enum: ['available', 'occupied', 'cleaning', 'maintenance', 'inactive'], default: 'available' }),
    __metadata("design:type", String)
], Room.prototype, "status", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'varchar', length: 500, nullable: true, comment: 'Mô tả đặc điểm đặc biệt của phòng (nhập tay, không ảnh hưởng giá)' }),
    __metadata("design:type", String)
], Room.prototype, "special_features", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'date', nullable: true }),
    __metadata("design:type", String)
], Room.prototype, "last_maintenance_date", void 0);
__decorate([
    (0, typeorm_1.Column)({ default: false }),
    __metadata("design:type", Boolean)
], Room.prototype, "is_hidden", void 0);
__decorate([
    (0, typeorm_1.CreateDateColumn)(),
    __metadata("design:type", Date)
], Room.prototype, "created_at", void 0);
__decorate([
    (0, typeorm_1.UpdateDateColumn)(),
    __metadata("design:type", Date)
], Room.prototype, "updated_at", void 0);
__decorate([
    (0, typeorm_1.OneToMany)(() => RoomImage, (image) => image.room),
    __metadata("design:type", Array)
], Room.prototype, "images", void 0);
__decorate([
    (0, typeorm_1.ManyToMany)(() => Amenity),
    (0, typeorm_1.JoinTable)({
        name: 'room_amenities',
        joinColumn: { name: 'room_id', referencedColumnName: 'id' },
        inverseJoinColumn: { name: 'amenity_id', referencedColumnName: 'id' },
    }),
    __metadata("design:type", Array)
], Room.prototype, "amenities", void 0);
__decorate([
    (0, typeorm_1.ManyToMany)(() => RoomFeature),
    (0, typeorm_1.JoinTable)({
        name: 'room_feature_map',
        joinColumn: { name: 'room_id', referencedColumnName: 'id' },
        inverseJoinColumn: { name: 'feature_id', referencedColumnName: 'id' },
    }),
    __metadata("design:type", Array)
], Room.prototype, "features", void 0);
__decorate([
    (0, typeorm_1.OneToMany)(() => RoomBlock, (block) => block.room),
    __metadata("design:type", Array)
], Room.prototype, "room_blocks", void 0);
exports.Room = Room = __decorate([
    (0, typeorm_1.Entity)('rooms'),
    (0, typeorm_1.Unique)(['apartment_id', 'room_number'])
], Room);
let Amenity = class Amenity {
};
exports.Amenity = Amenity;
__decorate([
    (0, typeorm_1.PrimaryGeneratedColumn)(),
    __metadata("design:type", Number)
], Amenity.prototype, "id", void 0);
__decorate([
    (0, typeorm_1.Column)(),
    __metadata("design:type", String)
], Amenity.prototype, "name", void 0);
__decorate([
    (0, typeorm_1.Column)({ nullable: true }),
    __metadata("design:type", String)
], Amenity.prototype, "category", void 0);
exports.Amenity = Amenity = __decorate([
    (0, typeorm_1.Entity)('amenities')
], Amenity);
let RoomImage = class RoomImage {
};
exports.RoomImage = RoomImage;
__decorate([
    (0, typeorm_1.PrimaryGeneratedColumn)(),
    __metadata("design:type", Number)
], RoomImage.prototype, "id", void 0);
__decorate([
    (0, typeorm_1.Column)({ nullable: true }),
    __metadata("design:type", Number)
], RoomImage.prototype, "room_id", void 0);
__decorate([
    (0, typeorm_1.ManyToOne)('Room', 'images', { onDelete: 'CASCADE', nullable: true }),
    (0, typeorm_1.JoinColumn)({ name: 'room_id' }),
    __metadata("design:type", Object)
], RoomImage.prototype, "room", void 0);
__decorate([
    (0, typeorm_1.Column)({ nullable: true }),
    __metadata("design:type", Number)
], RoomImage.prototype, "room_types_id", void 0);
__decorate([
    (0, typeorm_1.Column)(),
    __metadata("design:type", String)
], RoomImage.prototype, "image_url", void 0);
__decorate([
    (0, typeorm_1.CreateDateColumn)(),
    __metadata("design:type", Date)
], RoomImage.prototype, "created_at", void 0);
exports.RoomImage = RoomImage = __decorate([
    (0, typeorm_1.Entity)('room_images')
], RoomImage);
let Service = class Service {
};
exports.Service = Service;
__decorate([
    (0, typeorm_1.PrimaryGeneratedColumn)(),
    __metadata("design:type", Number)
], Service.prototype, "id", void 0);
__decorate([
    (0, typeorm_1.Column)(),
    __metadata("design:type", String)
], Service.prototype, "name", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'text', nullable: true }),
    __metadata("design:type", String)
], Service.prototype, "description", void 0);
__decorate([
    (0, typeorm_1.Column)('decimal', { precision: 12, scale: 2 }),
    __metadata("design:type", Number)
], Service.prototype, "price", void 0);
__decorate([
    (0, typeorm_1.Column)({ default: false }),
    __metadata("design:type", Boolean)
], Service.prototype, "is_compensation", void 0);
__decorate([
    (0, typeorm_1.Column)({ default: true }),
    __metadata("design:type", Boolean)
], Service.prototype, "is_active", void 0);
exports.Service = Service = __decorate([
    (0, typeorm_1.Entity)('services')
], Service);
let StayTypeConfig = class StayTypeConfig {
};
exports.StayTypeConfig = StayTypeConfig;
__decorate([
    (0, typeorm_1.Column)({ primary: true, length: 20 }),
    __metadata("design:type", String)
], StayTypeConfig.prototype, "stay_type", void 0);
__decorate([
    (0, typeorm_1.Column)({ length: 50 }),
    __metadata("design:type", String)
], StayTypeConfig.prototype, "name", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'time' }),
    __metadata("design:type", String)
], StayTypeConfig.prototype, "start_time", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'time' }),
    __metadata("design:type", String)
], StayTypeConfig.prototype, "end_time", void 0);
__decorate([
    (0, typeorm_1.Column)('decimal', { precision: 3, scale: 2 }),
    __metadata("design:type", Number)
], StayTypeConfig.prototype, "price_factor", void 0);
exports.StayTypeConfig = StayTypeConfig = __decorate([
    (0, typeorm_1.Entity)('stay_type_config')
], StayTypeConfig);
//# sourceMappingURL=room.entity.js.map