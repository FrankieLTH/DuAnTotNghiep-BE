import {PriceNotice} from '../components/PriceNotice';
import { formatDate } from '../utils/dateDisplay';
import { roomOptionPlan } from '../services/roomOptionPlan';
import { bookingParty, groupChildAges } from '@shared/guest-booking';
import { ChildGroupFields } from '../components/room-list/ChildGroupFields';
import { bookingDraftFromBasket } from '../services/basketDraft';
import { bangkokDateString } from '../utils/bangkokDate';
import { followingDate, onlineStay } from '../utils/onlineStay';
import { RelatedRooms } from '../components/room-detail/RelatedRooms';
import { OvernightOption } from '../components/room-detail/OvernightOption';
import React, { useState, useEffect, useMemo } from 'react';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import {
  getRoomById,
  getRoomTypeOptions,
  getRoomVariants,
  getVariantCalendar,
  RoomVariant,
  VariantCalendar,
  RoomTypeOption,
  getServices,
  getVouchers,
  RoomItem,
  BookingDraft,
  ServiceItem,
  VoucherItem,
  SearchParams,
} from '../services/dataService';
import type { Basket } from '@shared/index';

interface RoomDetailPageProps {
  roomId?: number;
  previewRoom?: RoomItem | null;
  searchParams?: SearchParams;
  sourceBasket?: Basket | null;
  basketSearch?: SearchParams;
  initialVariant?: number;
  onFiltersChange?: (filters: SearchParams, variant: string) => void;
  onGoBack: () => void;
  onSearchAlternatives?: (params: SearchParams) => void;
  onRelatedRoom: (id: number, filters: SearchParams) => void;
  onProceedToCheckout: (bookingDetails: BookingDraft) => void;
}

export const RoomDetailPage: React.FC<RoomDetailPageProps> = ({
  roomId = 1,
  previewRoom,
  searchParams,
  sourceBasket,
  basketSearch,
  initialVariant,
  onFiltersChange,
  onGoBack,
  onSearchAlternatives,
  onRelatedRoom,
  onProceedToCheckout,
}) => {
  const usablePreview = previewRoom && previewRoom.id === roomId ? previewRoom : null;
  const [room, setRoom] = useState<RoomItem | null>(usablePreview);
  const [variantRoom,setVariantRoom] = useState<RoomItem|null>(null);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [vouchers, setVouchers] = useState<VoucherItem[]>([]);
  const [loading, setLoading] = useState<boolean>(!usablePreview);
  const [availability, setAvailability] = useState<'checking' | 'available' | 'unavailable' | 'invalid' | 'error'>('checking');
  const [options, setOptions] = useState<RoomTypeOption[]>([]);
  const [variants,setVariants] = useState<RoomVariant[]>([]);
  const [calendar,setCalendar] = useState<VariantCalendar|null>(null);
  const [calendarMonth,setCalendarMonth] = useState(() => (searchParams?.checkIn || bangkokDateString()).slice(0,7));
  const [calendarNights,setCalendarNights] = useState(2);
  const [selectedOptionKey, setSelectedOptionKey] = useState(() => initialVariant ? String(initialVariant) : '');
  const [featureKey, setFeatureKey] = useState('');
  const [calendarOpen, setCalendarOpen] = useState(!searchParams?.checkIn);
  const [rangeAnchor, setRangeAnchor] = useState('');

  // Gallery active photo
  const [activePhotoIdx, setActivePhotoIdx] = useState<number>(0);

  // Booking parameters - Sử dụng thông tin từ searchParams nếu có
  const [checkInDate, setCheckInDate] = useState(searchParams?.checkIn || '');
  const [checkOutDate, setCheckOutDate] = useState(searchParams?.checkOut || '');
  const [adults, setAdults] = useState<number>(Math.max(1, searchParams?.adults || 2));
  const [children, setChildren] = useState<number>(Math.max(0, searchParams?.children || 0));
  const [manualRoomCount, setManualRoomCount] = useState<number | null>(searchParams?.autoRooms === false ? searchParams.rooms : null);
  const [childGroups, setChildGroups] = useState(() => searchParams?.childGroups ?? groupChildAges(searchParams?.childrenAges ?? []));
  const [stayType, setStayType] = useState(() => onlineStay(searchParams?.stayType));
  const overnight = stayType === 'overnight';
  const party = bookingParty(adults, children, childGroups);
  const guestCount = adults + children;

  useEffect(()=>{
    if(overnight){setCalendarNights(1);return;}
    if(!checkInDate||!checkOutDate)return;
    const days=Math.round((Date.parse(`${checkOutDate}T00:00:00Z`)-Date.parse(`${checkInDate}T00:00:00Z`))/86400000);
    if(days>=1&&days<=30)setCalendarNights(days);
  },[checkInDate,checkOutDate,overnight]);

  const [selectedServiceIds] = useState<Record<number, boolean>>({});
  const [appliedVoucherCode] = useState('');
  const [voucherInput] = useState('');
  const [voucherMsg] = useState<{text:string;isError:boolean}|null>(null);

  useEffect(() => {
    let active = true;
    const cached = previewRoom && previewRoom.id === roomId ? previewRoom : null;
    if (cached) {
      setRoom(cached);
      setLoading(false);
      setSelectedOptionKey(previous => previous || String(cached.room_type_id));
      setActivePhotoIdx(0);
      if (!searchParams) { setAdults(2); setChildren(0); }
      getRoomVariants(cached.room_type_id).then(rows => { if (active) setVariants(rows); }).catch(() => { if (active) setVariants([]); });
    } else {
      setLoading(true);
    }
    getRoomById(roomId).then(rData => {
      if (!active) return;
      setRoom(rData);
      setSelectedOptionKey(previous => previous || String(rData.room_type_id));
      getRoomVariants(rData.room_type_id).then(rows => { if (active) setVariants(rows); }).catch(() => { if (active) setVariants([]); });
      setActivePhotoIdx(0);
      if (!searchParams) { setAdults(2); setChildren(0); }
    }).catch(err => {
      console.error('Error fetching room detail:', err);
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [roomId, previewRoom, searchParams]);

  useEffect(() => {
    if (!room) return;
    const today = bangkokDateString();
    if (!checkInDate || !checkOutDate || checkInDate < today || checkOutDate <= checkInDate) {
      setOptions([]);
      setAvailability('invalid');
      return;
    }
    let active = true;
    setOptions([]);
    setAvailability('checking');
    getRoomTypeOptions(room.room_type_id, checkInDate, checkOutDate, adults, { stayType, children })
      .then(rows => {
        if (!active) return;
        setOptions(rows.flatMap(row => [
          { ...row, features: [] },
          ...(row.featureGroups ?? []).map(group => ({
            ...row, ...group, availableCount: group.roomIds.length,
            variantKey: row.roomTypeId + ':' + group.features.map(feature => feature.id).join('-'),
          })),
        ]));
        setAvailability(rows.length ? 'available' : 'unavailable');
      })
      .catch(() => { if (active) setAvailability('error'); });
    return () => { active = false; };
  }, [room, checkInDate, checkOutDate, stayType, adults, children]);

  useEffect(()=>{
    const selected=variants.find(v=>String(v.roomTypeId)===selectedOptionKey);
    if(!selected?.roomId){setVariantRoom(null);return;}
    let active=true;
    getRoomById(selected.roomId).then(value=>{if(active)setVariantRoom(value);}).catch(()=>{if(active)setVariantRoom(null);});
    return ()=>{active=false;};
  },[variants,selectedOptionKey]);

  const optionPlans = useMemo(() => {
    const guestParty = bookingParty(adults, children, childGroups);
    return new Map(options.map(option => [
      option.variantKey, roomOptionPlan(option, guestParty, manualRoomCount ?? undefined),
    ] as const));
  }, [options, adults, children, childGroups, manualRoomCount]);

  const hasSelectedStay = !!checkInDate && !!checkOutDate;
  const choices = options.filter(option => optionPlans.get(option.variantKey));
  const chosenOption = choices.find(option => option.variantKey === featureKey)
    ?? choices.find(option => String(option.roomTypeId) === selectedOptionKey)
    ?? choices[0];
  const chosenPlan = chosenOption && optionPlans.get(chosenOption.variantKey);
  const selectedVariant = variants.find(variant => variant.roomTypeId === chosenOption?.roomTypeId)
    ?? variants.find(variant => String(variant.roomTypeId) === selectedOptionKey);
  const suggestedRoomCount = chosenPlan?.assignments.length;
  const selectedRoomCount = manualRoomCount ?? suggestedRoomCount ?? 1;
  const calendarVariantId = chosenOption?.roomTypeId || selectedVariant?.roomTypeId || room?.room_type_id || 0;
  const calendarCapacity = chosenOption?.maxOccupancy ?? selectedVariant?.maxOccupancy ?? room?.max_occupancy ?? 1;
  const childCapacity = chosenOption?.childCapacity ?? selectedVariant?.childCapacity ?? room?.child_capacity ?? 0;
  const calendarRoomCount = manualRoomCount ?? Math.max(1,
    Math.ceil((party?.capacity ?? adults) / Math.max(1, calendarCapacity)),
    Math.ceil(children / Math.max(1, childCapacity)));
  useEffect(() => {
    if (!calendarVariantId || calendarRoomCount > adults) { setCalendar(null); return; }
    let active = true;
    setCalendar(null);
    getVariantCalendar(calendarVariantId, calendarMonth, calendarNights, calendarRoomCount, stayType)
      .then(value => { if (active) setCalendar(value); })
      .catch(() => { if (active) setCalendar(null); });
    return () => { active = false; };
  }, [calendarVariantId, calendarMonth, calendarNights, calendarRoomCount, adults, stayType]);

  const displayRoom = variantRoom?.room_type_id === selectedVariant?.roomTypeId ? variantRoom : room;
  const listedPricePerNight = selectedVariant?.basePrice ?? Number(room?.base_type_price ?? room?.base_price ?? 0);
  const params = useMemo<SearchParams>(() => ({
    branchId: room?.apartment_id ?? searchParams?.branchId ?? 0, checkIn: checkInDate, checkOut: checkOutDate, stayType,
    adults, children, childGroups, childrenAges: [], rooms: selectedRoomCount, autoRooms: manualRoomCount === null,
  }), [room?.apartment_id, searchParams?.branchId, checkInDate, checkOutDate, stayType, adults, children, childGroups, selectedRoomCount, manualRoomCount]);
  useEffect(() => {
    if (room) onFiltersChange?.(params, selectedOptionKey);
  }, [room, params, selectedOptionKey, onFiltersChange]);
  const sourceGroups = basketSearch?.childGroups ?? groupChildAges(basketSearch?.childrenAges ?? []);
  const sourceMatches = !!basketSearch && checkInDate === basketSearch.checkIn && checkOutDate === basketSearch.checkOut
    && stayType === onlineStay(basketSearch.stayType) && adults === basketSearch.adults && children === basketSearch.children
    && (basketSearch.autoRooms !== false ? manualRoomCount === null : manualRoomCount === basketSearch.rooms)
    && childGroups.children0To6 === sourceGroups.children0To6 && childGroups.children7To12 === sourceGroups.children7To12;
  const proceedWithBasket = (basket: Basket) => {
    if (!room) return;
    const draft = bookingDraftFromBasket(basket, params, { id: room.apartment_id, name: room.apartment_name, address: room.address });
    if (draft) onProceedToCheckout(draft);
  };
  const handleProceedSingleRoom = (option?: RoomTypeOption) => {
    if (!room || !option) return;
    const plan = optionPlans.get(option.variantKey);
    if (!plan) return;
    proceedWithBasket({
      id: option.variantKey, apartmentId: room.apartment_id, apartmentName: room.apartment_name,
      items: [{
        roomTypeId: option.roomTypeId, roomTypeName: option.name,
        quantity: plan.assignments.length, maxOccupancy: option.maxOccupancy, basePrice: option.basePricePerNight,
        unitPrice: option.totalPrice, nightlyPrices: option.nightlyPrices, image: displayRoom?.images[0], features: option.features,
        featurePricePerNight: option.featurePricePerNight, guests: plan.assignments,
      }],
      totalRooms: plan.assignments.length, totalCapacity: plan.capacity, spare: plan.capacity - (party?.capacity ?? adults),
      nightlyPrice: Math.round(plan.total / option.nights), totalPrice: plan.total, roomSubtotal: plan.roomTotal,
      childSurchargeTotal: plan.childSurcharge, tags: [], reasons: [],
    });
  };

  if (loading) {
    return (
      <div className="bg-[#FAF7F2] min-h-screen py-24 flex items-center justify-center font-sans">
        <div className="text-center space-y-4">
          <div className="w-12 h-12 border-4 border-[#C85A32] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-[#3E2C23] font-semibold text-sm">Đang tải dữ liệu chi tiết phòng từ hệ thống...</p>
        </div>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="bg-[#FAF7F2] min-h-screen py-24 text-center">
        <p className="text-lg font-bold text-[#3E2C23]">Không tìm thấy thông tin phòng yêu cầu.</p>
        <Button variant="primary" className="mt-4" onClick={onGoBack}>
          Quay lại danh sách phòng
        </Button>
      </div>
    );
  }

  const roomTitle = room.room_type_parent_name || room.room_type_name;
  const galleryPhotos = (displayRoom?.images||room.images).length > 0 ? (displayRoom?.images||room.images) : [
    'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=800&q=80',
  ];

  const statusBadgeVariant = availability === 'available' ? 'feature-green' : 'warning';
  const statusLabel = availability === 'available' ? 'Có phương án còn trống theo ngày đã chọn' : availability === 'invalid' ? 'Khoảng ngày hoặc số khách không hợp lệ (ngày nhận phải từ hôm nay). Chọn ngày xanh trên lịch.' : availability === 'unavailable' ? 'Hết phòng cho lựa chọn hiện tại.' : availability === 'checking' ? 'Đang kiểm tra số phòng trống…' : availability === 'error' ? 'Chưa tải được tình trạng phòng. Vui lòng thử lại.' : 'Chọn ngày để xem phòng trống';

  return (
    <div className="bg-[#FAF7F2] min-h-screen pb-16 font-sans">
      {/* Header / Breadcrumb */}
      <div className="bg-[#FAF7F2] border-b border-[#E8DFD1]/70 pt-6 pb-6">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <nav className="flex items-center text-xs font-sans text-[#3E2C23]/60 space-x-2 mb-4">
            <button onClick={onGoBack} className="hover:text-[#C85A32] transition-colors">
              Trang chủ
            </button>
            <span>/</span>
            <button onClick={onGoBack} className="hover:text-[#C85A32] transition-colors">
              Danh sách phòng
            </button>
            <span>/</span>
            <span className="text-[#3E2C23] font-semibold">{roomTitle}</span>
          </nav>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <Badge variant="signature">📍 {room.apartment_name}</Badge>
                <Badge variant={statusBadgeVariant}>● {statusLabel}</Badge>

              </div>
              <h1 className="text-3xl lg:text-4xl font-serif font-bold text-[#3E2C23]">
                {roomTitle}
              </h1>
              <p className="text-xs lg:text-sm font-sans text-[#7A6B63] mt-1">
                📍 {room.address} • ({room.city})
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={onGoBack}>
              ← Quay lại danh sách
            </Button>
          </div>
        </div>
      </div>

      {/* Main Container */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8">
        {/* Photo Gallery Grid */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 rounded-3xl overflow-hidden shadow-md border border-[#E8DFD1] mb-10 bg-white p-3">
          {/* Main Large Photo */}
          <div className="md:col-span-8 relative h-[360px] md:h-[480px] rounded-2xl overflow-hidden">
            <img
              src={galleryPhotos[activePhotoIdx] || galleryPhotos[0]}
              alt={roomTitle}
              className="w-full h-full object-cover transition-all duration-500"
            />
            <span className="absolute bottom-4 left-4 bg-black/60 backdrop-blur-md text-white text-xs px-3 py-1.5 rounded-lg font-medium">
              📷 {roomTitle} ({activePhotoIdx + 1}/{galleryPhotos.length})
            </span>
          </div>

          {/* Side Photo List / Thumbnails */}
          <div className="md:col-span-4 flex flex-col gap-3 h-[360px] md:h-[480px]">
            {galleryPhotos.map((photo, idx) => (
              <div
                key={idx}
                onClick={() => setActivePhotoIdx(idx)}
                className={`relative flex-1 rounded-2xl overflow-hidden cursor-pointer border-2 transition-all duration-200 ${
                  activePhotoIdx === idx ? 'border-[#C85A32] shadow-md scale-[1.01]' : 'border-transparent opacity-85 hover:opacity-100'
                }`}
              >
                <img
                  src={photo}
                  alt={`Thumbnail ${idx + 1}`}
                  className="w-full h-full object-cover"
                />
              </div>
            ))}
          </div>
        </div>

        {/* Content Layout Grid (Left: Details, Right: Sticky Booking Form) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          {/* Left Column - Details */}
          <div className="lg:col-span-7 space-y-8">
            {/* 1. Tổng Quan Không Gian */}
            <section className="bg-white p-6 sm:p-7 rounded-3xl border border-[#E8DFD1] space-y-4 shadow-sm">
              <h2 className="text-xl font-serif font-bold text-[#3E2C23] flex items-center gap-2">
                🏡 Tổng Quan Loại Phòng
              </h2>
              <p className="text-sm font-sans text-[#7A6B63] leading-relaxed">
                {displayRoom?.description||room.description}
              </p>

              {/* 4 Box thông số */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-[#F2ECE1] text-center">
                <div className="bg-[#FAF7F2] p-3 rounded-2xl border border-[#E8DFD1]">
                  <span className="text-[11px] text-[#8C7A70] block uppercase font-bold">Diện tích</span>
                  <span className="text-sm font-bold text-[#3E2C23]">{displayRoom?.area||room.area}</span>
                </div>
                <div className="bg-[#FAF7F2] p-3 rounded-2xl border border-[#E8DFD1]">
                  <span className="text-[11px] text-[#8C7A70] block uppercase font-bold">Sức chứa</span>
                  <span className="text-sm font-bold text-[#3E2C23]">{selectedVariant?.maxOccupancy||room.max_occupancy} Khách</span>
                </div>
                <div className="bg-[#FAF7F2] p-3 rounded-2xl border border-[#E8DFD1]">
                  <span className="text-[11px] text-[#8C7A70] block uppercase font-bold">Giường ngủ</span>
                  <span className="text-xs font-bold text-[#3E2C23] truncate block">{displayRoom?.bed_type||room.bed_type}</span>
                </div>
                <div className="bg-[#FAF7F2] p-3 rounded-2xl border border-[#E8DFD1]">
                  <span className="text-[11px] text-[#8C7A70] block uppercase font-bold">Khóa cửa</span>
                  <span className="text-xs font-bold text-[#C85A32] block">TTLock Smart PIN</span>
                </div>
              </div>
            </section>

            {/* 2. Tiện Nghi Thực Tế (Tải từ DB Seed Data: amenities & room_amenities) */}
            <section className="bg-white p-6 sm:p-7 rounded-3xl border border-[#E8DFD1] space-y-4 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-serif font-bold text-[#3E2C23]">
                  ✨ Tiện Nghi Có Sẵn Trong Phòng
                </h2>
                <span className="text-xs text-[#C85A32] font-semibold bg-[#C85A32]/10 px-3 py-1 rounded-full">
                  {(displayRoom?.amenities||room.amenities).length} Tiện ích đã gồm
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2">
                {(displayRoom?.amenities||room.amenities).map((amenity) => (
                  <div
                    key={amenity.id}
                    className="flex items-start gap-3 p-3.5 rounded-2xl bg-[#FAF7F2] border border-[#E8DFD1]/80 hover:border-[#C85A32]/50 transition-colors"
                  >
                    <span className="text-xl shrink-0">{amenity.icon || '✓'}</span>
                    <div>
                      <h4 className="text-xs font-bold text-[#3E2C23]">{amenity.name}</h4>
                      <p className="text-[11px] text-[#8C7A70]">
                        Phân loại: {amenity.category || 'Tiện ích nghỉ dưỡng'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
              {!(displayRoom?.amenities||room.amenities).length && <p className="text-sm text-[#7A6B63]">Loại phòng này chưa được gán tiện ích trong quản trị. Vui lòng liên hệ homestay để xác nhận trước khi đặt.</p>}
            </section>

            <section className="bg-[#2D1D16] text-white p-6 rounded-3xl">
              <h2 className="font-serif text-xl">Nhận phòng tự động</h2>
              <p className="text-sm mt-2 text-white/80">Số phòng và mã vào cửa được thông báo khi đơn đã thanh toán, xác nhận phân phòng và đến thời gian nhận phòng.</p>
            </section>
          </div>

          {/* Right Column - Booking Sidebar */}
          <div className="lg:col-span-5">
            <div className="bg-white p-6 sm:p-7 rounded-3xl border border-[#E8DFD1] shadow-xl sticky top-24 space-y-6">
              {/* Header Price */}
              <div className="flex items-baseline justify-between border-b border-[#F2ECE1] pb-4">
                <div>
                  <span className="text-xs text-[#8C7A70] uppercase font-bold tracking-wider block">
                    Giá niêm yết
                  </span>
                  <div className="flex items-baseline gap-1">
                    <span className="text-3xl font-bold font-serif text-[#C85A32]">
                      {listedPricePerNight.toLocaleString('vi-VN')}đ
                    </span>
                    <span className="text-xs font-sans text-[#7A6B63]">/ đêm</span>
                  </div>
                </div>
                <Badge variant="signature">Loại phòng</Badge>
              </div>

                            <PriceNotice start={checkInDate} end={checkOutDate} branch={room.apartment_id} type={calendarVariantId}/>
              {/* Date-range bar (Booking.com style): pick check-in then check-out on a range calendar */}
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => { setRangeAnchor(''); setCalendarOpen(true); }} className={`text-left bg-[#FAF7F2] border rounded-xl px-3 py-2.5 ${!checkInDate ? 'border-[#C85A32] ring-1 ring-[#C85A32]' : 'border-[#E8DFD1]'}`}>
                    <span className="block text-[10px] uppercase font-bold text-[#8C7A70]">Nhận phòng</span>
                    <span className="block text-sm font-semibold text-[#3E2C23]">{checkInDate ? formatDate(checkInDate) : 'Chọn ngày'}</span>
                  </button>
                  <button type="button" disabled={overnight} onClick={() => { setRangeAnchor(checkInDate); setCalendarOpen(true); }} className={`text-left bg-[#FAF7F2] border rounded-xl px-3 py-2.5 ${checkInDate && !checkOutDate ? 'border-[#C85A32] ring-1 ring-[#C85A32]' : 'border-[#E8DFD1]'}`}>
                    <span className="block text-[10px] uppercase font-bold text-[#8C7A70]">Trả phòng</span>
                    <span className="block text-sm font-semibold text-[#3E2C23]">{checkOutDate ? formatDate(checkOutDate) : 'Chọn ngày'}</span>
                  </button>
                </div>
                {/* Chọn khách: Người lớn, Trẻ em & Tuổi từng bé */}
                <div className="space-y-2.5 bg-[#FAF7F2] border border-[#E8DFD1] rounded-xl p-3">
                  <div className="flex items-center justify-between text-xs">
                    <div>
                      <span className="font-semibold text-[#3E2C23] block">Người lớn</span>
                      <span className="text-[10px] text-[#8C7A70]">Từ 13 tuổi trở lên</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => { setAdults(a => Math.max(1, a - 1)); setManualRoomCount(null); }} className="w-7 h-7 rounded-lg border border-[#E8DFD1] bg-white font-bold text-[#3E2C23] hover:bg-[#F2ECE1]">-</button>
                      <span className="w-6 text-center font-bold">{adults}</span>
                      <button type="button" onClick={() => { setAdults(a => Math.min(30, a + 1)); setManualRoomCount(null); }} className="w-7 h-7 rounded-lg border border-[#E8DFD1] bg-white font-bold text-[#3E2C23] hover:bg-[#F2ECE1]">+</button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs border-t border-[#E8DFD1] pt-2">
                    <div>
                      <span className="font-semibold text-[#3E2C23] block">Trẻ em</span>
                      <span className="text-[10px] text-[#8C7A70]">Từ 0 đến 12 tuổi</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => { setChildren(c => Math.max(0, c - 1)); if (children === 1) setChildGroups({ children0To6: 0, children7To12: 0 }); setManualRoomCount(null); }} className="w-7 h-7 rounded-lg border border-[#E8DFD1] bg-white font-bold text-[#3E2C23] hover:bg-[#F2ECE1]">-</button>
                      <span className="w-6 text-center font-bold">{children}</span>
                      <button type="button" onClick={() => { setChildren(c => Math.min(30, c + 1)); setManualRoomCount(null); }} className="w-7 h-7 rounded-lg border border-[#E8DFD1] bg-white font-bold text-[#3E2C23] hover:bg-[#F2ECE1]">+</button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs border-t border-[#E8DFD1] pt-2">
                    <div>
                      <span className="font-semibold text-[#3E2C23] block">Số phòng</span>
                      <span className="text-[10px] text-[#8C7A70]">{manualRoomCount === null ? (suggestedRoomCount ? `Đề xuất ${suggestedRoomCount} phòng` : "Tự đề xuất theo giá và tồn phòng") : "Đang chọn thủ công"}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => setManualRoomCount(Math.max(1, selectedRoomCount - 1))} className="w-7 h-7 rounded-lg border border-[#E8DFD1] bg-white font-bold text-[#3E2C23] hover:bg-[#F2ECE1]">-</button>
                      <span className="w-6 text-center font-bold">{selectedRoomCount}</span>
                      <button type="button" onClick={() => setManualRoomCount(Math.min(adults, selectedRoomCount + 1))} className="w-7 h-7 rounded-lg border border-[#E8DFD1] bg-white font-bold text-[#3E2C23] hover:bg-[#F2ECE1]">+</button>
                    </div>
                  </div>
                  {manualRoomCount !== null && <button type="button" onClick={() => setManualRoomCount(null)} className="text-xs font-semibold text-[#9E472A] underline">Dùng đề xuất tự động</button>}
                  {children > 0 && <ChildGroupFields groups={childGroups} total={children} onChange={setChildGroups} />}
                  {!party && <p role="alert" className="text-xs text-red-600">Tổng hai nhóm tuổi phải bằng số trẻ em đã nhập.</p>}
                  <p className="text-[10px] text-[#8C7A70]">Giấy tờ tùy thân không bắt buộc lúc đặt (có thể bổ sung khi check-in).</p>
                </div>
                {(!checkInDate || !checkOutDate) && <p className="text-xs bg-[#FFF4E8] border border-[#E8C9A8] text-[#8A5A2B] rounded-lg px-3 py-2">Chọn ngày nhận rồi ngày trả trên lịch để xem giá trọn kỳ và phòng trống.</p>}
                {calendarOpen && (
                  <div className="border border-[#E8DFD1] rounded-xl p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <button type="button" onClick={() => setCalendarMonth(m => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 2, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; })} className="px-2 py-1 text-xs border rounded">‹</button>
                      <span className="text-xs font-semibold">{calendarMonth.slice(5)}/{calendarMonth.slice(0, 4)}</span>
                      <button type="button" onClick={() => setCalendarMonth(m => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; })} className="px-2 py-1 text-xs border rounded">›</button>
                    </div>
                    <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-[#8C7A70]">{['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map(d => <span key={d}>{d}</span>)}</div>
                    <div className="grid grid-cols-7 gap-1">
                      {(() => {
                        if (!calendar?.days?.length) return null;
                        const firstDateStr = calendar.days[0].date;
                        const [y, m, d] = firstDateStr.split('-').map(Number);
                        const firstDayObj = new Date(y, m - 1, d);
                        const offset = (firstDayObj.getDay() + 6) % 7;
                        const todayStr = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' });

                        return (
                          <>
                            {Array.from({ length: offset }).map((_, i) => (
                              <span key={`empty-${i}`} className="p-1" />
                            ))}
                            {calendar.days.map(day => {
                              const isPast = day.date < todayStr;
                              const inRange = checkInDate && checkOutDate && day.date >= checkInDate && day.date <= checkOutDate;
                              const isEdge = day.date === checkInDate || day.date === checkOutDate;
                              const choosingCheckout = !!rangeAnchor && day.date > rangeAnchor;
                              const disabled = isPast || (!choosingCheckout && day.status !== 'available');
                              const title = isPast ? 'Ngày đã qua' : disabled ? 'Không đủ phòng trong kỳ lưu trú' : `Còn ${day.availableCount} phòng`;

                              return (
                                <button
                                  key={day.date}
                                  type="button"
                                  disabled={disabled}
                                  title={formatDate(day.date) + ' · ' + title}
                                  aria-label={formatDate(day.date) + ' · ' + title}
                                  onClick={() => {
                                    if (disabled) return;
                                    if (overnight) {
                                      setCheckInDate(day.date);
                                      setCheckOutDate(followingDate(day.date));
                                      setRangeAnchor('');
                                      setCalendarOpen(false);
                                    } else if (!rangeAnchor || day.date <= rangeAnchor) {
                                      setRangeAnchor(day.date);
                                      setCheckInDate(day.date);
                                      setCheckOutDate('');
                                    } else {
                                      setCheckOutDate(day.date);
                                      setRangeAnchor('');
                                      setCalendarOpen(false);
                                    }
                                  }}
                                  className={`rounded p-1 text-xs transition-colors ${
                                    disabled
                                      ? 'bg-stone-100 text-stone-300 cursor-not-allowed line-through'
                                      : isEdge
                                      ? 'bg-[#C85A32] text-white font-bold'
                                      : inRange
                                      ? 'bg-[#F3D9C4] text-[#7A4A22]'
                                      : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-200'
                                  }`}
                                >
                                  {Number(day.date.slice(-2))}
                                </button>
                              );
                            })}
                          </>
                        );
                      })()}
                    </div>
                    <p className="text-[11px] text-[#795341]">{overnight ? 'Chọn ngày nhận phòng.' : 'Chọn ngày nhận rồi chọn ngày trả.'}</p>
                  </div>
                )}
                <OvernightOption checked={overnight} onChange={checked => {
                  setStayType(checked ? 'overnight' : 'fullday');
                  if (checked) setCheckOutDate(followingDate(checkInDate));
                  setRangeAnchor('');
                }} />
              </div>

              <fieldset className="space-y-3 border-t pt-4">
                <legend className="float-left w-full font-serif text-lg font-semibold">Chọn đặc điểm phòng</legend>
                {!hasSelectedStay ? <p className="clear-both text-sm text-[#795341]">Chọn ngày nhận và trả phòng để xem các đặc điểm còn đặt được.</p>
                  : availability === 'checking' ? <p role="status" className="clear-both text-sm">Đang kiểm tra phòng trống…</p>
                  : availability === 'error' ? <p role="alert" className="clear-both text-sm text-amber-800">Chưa tải được phòng trống. Vui lòng chọn lại ngày.</p>
                  : !party ? <p className="clear-both text-sm">Vui lòng nhập đủ độ tuổi của trẻ em.</p>
                  : !choices.length ? <div className="clear-both text-sm text-red-700">
                    Không còn đủ phòng phù hợp cho {guestCount} khách trong kỳ lưu trú này.
                    {onSearchAlternatives && <button type="button" onClick={() => onSearchAlternatives({ ...params, autoRooms: true })} className="mt-2 block min-h-11 font-semibold underline">Tìm tổ hợp phòng khác</button>}
                  </div> : <>
                    <p className="clear-both text-xs leading-relaxed text-[#795341]">Hệ thống tự xếp phòng cùng loại có đủ các đặc điểm bạn chọn.</p>
                    {featureKey && chosenOption?.variantKey !== featureKey && <p role="status" className="text-xs text-amber-800">Nhóm đã chọn không còn đủ phòng. Vui lòng kiểm tra lựa chọn mới.</p>}
                    {choices.map(option => {
                      const checked = option.variantKey === chosenOption?.variantKey;
                      return <label key={option.variantKey} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${checked ? 'border-[#B34A24] bg-[#fff8f2] ring-1 ring-[#B34A24]' : 'border-[#ded4c6] hover:border-[#B34A24]'}`}>
                        <input type="radio" name="room-features" className="mt-1 h-4 w-4 shrink-0 accent-[#aa4725]" checked={checked}
                          onChange={() => { setFeatureKey(option.variantKey); setSelectedOptionKey(String(option.roomTypeId)); }} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold leading-relaxed text-[#3E2C23]">
                            {option.features.length ? option.features.map(f => f.name).join(' · ') : 'Không yêu cầu đặc điểm'}
                          </span>
                          <span className="mt-1 flex flex-wrap justify-between gap-1 text-xs text-[#795341]">
                            <span>{option.name} · Còn {option.availableCount} phòng</span>
                            <span>{option.totalPrice.toLocaleString('vi-VN')}đ/kỳ ở</span>
                          </span>
                        </span>
                      </label>;
                    })}
                  </>}
              </fieldset>

              {chosenOption && chosenPlan && (
                <div className="space-y-3 rounded-xl border border-[#E8DFD1] bg-[#FAF7F2] p-4 text-sm">
                  <div className="flex justify-between"><span>Tiền phòng</span><span>{chosenPlan.roomTotal.toLocaleString('vi-VN')}đ</span></div>
                  {chosenOption.nightlyPrices?.length ? <details><summary className="cursor-pointer text-[#9E472A]">Xem giá từng đêm mỗi phòng</summary>{chosenOption.nightlyPrices.map(n=><div key={n.date} className="flex justify-between py-1 text-xs"><span>{n.date.split('-').reverse().join('/')} · {n.label}</span><b>{n.price.toLocaleString('vi-VN')}đ</b></div>)}</details>:null}
                  <div className="flex justify-between"><span>Phụ thu trẻ em</span><span>{chosenPlan.childSurcharge.toLocaleString('vi-VN')}đ</span></div>
                  <div className="flex justify-between font-bold"><span>Tổng · {chosenPlan.assignments.length} phòng · {chosenOption.nights} đêm</span><span>{chosenPlan.total.toLocaleString('vi-VN')}đ</span></div>
                  <p className="text-xs leading-relaxed text-emerald-800">Khách hủy · hoàn 50% khi duyệt. Cơ sở hủy do bảo trì hoặc tạm đóng · hoàn 100% vào ví.</p>
                  <Button variant="primary" size="lg" className="w-full" data-booking-action onClick={() => handleProceedSingleRoom(chosenOption)}>
                    Đặt {chosenPlan.assignments.length} phòng
                  </Button>
                </div>
              )}
              {sourceBasket && !chosenOption?.features.length && sourceMatches && (
                <Button variant="primary" size="lg" className="w-full font-bold" data-booking-action onClick={() => proceedWithBasket(sourceBasket)}>
                  Tiếp tục với giỏ từ kết quả tìm kiếm ({sourceBasket.totalRooms} phòng)
                </Button>
              )}
              <div className="text-[11px] text-center text-[#8C7A70] space-y-1">
                <p>⚡ Nhận phòng tự động 24/7 với Smart Lock TTLock</p>
                <p>📞 Hotline quản gia 24/7: <strong>0901.234.567</strong></p>
              </div>
            </div>
          </div>
        </div>
        <RelatedRooms room={room} filters={params} onSelect={onRelatedRoom} />
      </div>
    </div>
  );
};
