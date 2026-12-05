import { computeStayWindow, distributeGuests } from '@shared/recommendation';
import {
  calculateExtraBedsNeeded,
  calculateFullStayPricing,
  getSuggestedCapacityDefaults,
  validateChildrenPerAdult,
} from '@shared/index';
import React, { useState, useEffect } from 'react';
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
  ServiceItem,
  VoucherItem,
  SearchParams,
  BookingDraft,
  BookingGuestSlot,
} from '../services/dataService';
import type { Basket } from '@shared/index';

interface RoomDetailPageProps {
  roomId?: number;
  previewRoom?: RoomItem | null;
  searchParams?: SearchParams;
  sourceBasket?: Basket | null;
  onGoBack: () => void;
  onSearchAlternatives?: (params: SearchParams) => void;
  onProceedToCheckout: (bookingDetails: any) => void;
}

export const RoomDetailPage: React.FC<RoomDetailPageProps> = ({
  roomId = 1,
  previewRoom,
  searchParams,
  sourceBasket,
  onGoBack,
  onSearchAlternatives,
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
  const [calendarMonth,setCalendarMonth] = useState(new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Bangkok'}).slice(0,7));
  const [calendarNights,setCalendarNights] = useState(2);
  const [selectedOptionKey, setSelectedOptionKey] = useState('');
  const [calendarOpen, setCalendarOpen] = useState(!searchParams?.checkIn);
  const [rangeAnchor, setRangeAnchor] = useState('');

  // Gallery active photo
  const [activePhotoIdx, setActivePhotoIdx] = useState<number>(0);

  // Booking parameters - Sử dụng thông tin từ searchParams nếu có
  const [checkInDate, setCheckInDate] = useState(searchParams?.checkIn || '');
  const [checkOutDate, setCheckOutDate] = useState(searchParams?.checkOut || '');
  const [adults, setAdults] = useState<number>(Math.max(1, searchParams?.adults || 2));
  const [children, setChildren] = useState<number>(Math.max(0, searchParams?.children || 0));
  const [manualRoomCount, setManualRoomCount] = useState<number | null>(searchParams?.rooms || null);
  const [childAges, setChildAges] = useState<number[]>(() => {
    const count = Math.max(0, searchParams?.children || 0);
    const provided = searchParams?.childrenAges || [];
    return Array.from({ length: count }, (_, i) => (provided[i] !== undefined ? provided[i] : 8));
  });
  const guestCount = adults + children;

  useEffect(() => {
    setChildAges((prev) => {
      if (prev.length === children) return prev;
      if (prev.length > children) return prev.slice(0, children);
      return [...prev, ...Array.from({ length: children - prev.length }, () => 8)];
    });
  }, [children]);

  useEffect(()=>{
    if(!checkInDate||!checkOutDate)return;
    if(searchParams?.stayType==='daytime'){setCalendarNights(1);return;}
    const days=Math.round((Date.parse(`${checkOutDate}T00:00:00Z`)-Date.parse(`${checkInDate}T00:00:00Z`))/86400000);
    if(days>=1&&days<=30)setCalendarNights(days);
  },[checkInDate,checkOutDate,searchParams?.stayType]);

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
      setSelectedOptionKey(String(cached.room_type_id));
      setActivePhotoIdx(0);
      if (!searchParams) { setAdults(2); setChildren(0); }
      getRoomVariants(cached.room_type_id).then(rows => { if (active) setVariants(rows); }).catch(() => { if (active) setVariants([]); });
    } else {
      setLoading(true);
    }
    getRoomById(roomId).then(rData => {
      if (!active) return;
      setRoom(rData);
      setSelectedOptionKey(String(rData.room_type_id));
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
    const todayLocal = new Date();
    const todayText = `${todayLocal.getFullYear()}-${String(todayLocal.getMonth() + 1).padStart(2, '0')}-${String(todayLocal.getDate()).padStart(2, '0')}`;
    if (!checkInDate || !checkOutDate || checkInDate < todayText || checkOutDate <= checkInDate || guestCount < 1 || guestCount > 30) {
      setOptions([]);
      setAvailability('invalid'); return;
    }
    let active = true;
    setOptions([]);
    setAvailability('checking');
    getRoomTypeOptions(room.room_type_id, checkInDate, checkOutDate, guestCount, { stayType: searchParams?.stayType, children: 0, rooms: 1 })
      .then(rows => {
        if (active) {
          setOptions(rows);
          const hasReservableVariant = rows.some(row => {
            const needed = Math.max(1, Math.ceil(guestCount / Math.max(1, row.maxOccupancy || 1)));
            return needed <= 10 && row.availableCount >= needed;
          });
          if (rows.length > 0) {
            const hasMatch = rows.some(row => row.variantKey === selectedOptionKey);
            if (!hasMatch) {
              setSelectedOptionKey(rows[0].variantKey);
            }
            setAvailability(hasReservableVariant ? 'available' : 'unavailable');
          } else {
            setAvailability('unavailable');
          }
        }
      })
      .catch(() => { if (active) setAvailability('error'); });
    return () => { active = false; };
  }, [room, checkInDate, checkOutDate, guestCount, searchParams?.stayType, searchParams?.children, searchParams?.rooms, selectedOptionKey, variants]);

  useEffect(()=>{
    const selected=variants.find(v=>String(v.roomTypeId)===selectedOptionKey);
    if(!selected?.roomId){setVariantRoom(null);return;}
    let active=true;
    getRoomById(selected.roomId).then(value=>{if(active)setVariantRoom(value);}).catch(()=>{if(active)setVariantRoom(null);});
    return ()=>{active=false;};
  },[variants,selectedOptionKey]);

  // Calculate nights
  const dIn = new Date(checkInDate);
  const dOut = new Date(checkOutDate);
  const diffTime = dOut.getTime() - dIn.getTime();
  const stayWindow = computeStayWindow(checkInDate,checkOutDate,searchParams?.stayType||'fullday');
  const nights = stayWindow.nightsOrDays;

  const rawChosenOption = options.find(option => option.variantKey === selectedOptionKey) || options[0];
  const requiredRoomCount = (
    capacity: number,
    childCap?: number,
    maxExtra?: number,
    variantName?: string
  ) => {
    const def = getSuggestedCapacityDefaults(variantName || room?.room_type_name || '');
    const aCap = Math.max(1, capacity || def.adult_capacity);
    const cCap = childCap ?? def.child_capacity;
    const mExtra = maxExtra ?? def.max_extra_beds;
    const maxRoomsByAdults = Math.min(10, Math.max(1, adults));
    for (let n = 1; n <= maxRoomsByAdults; n++) {
      const slots = distributeGuests(adults, children, n);
      const allOk = slots.every((s) =>
        calculateExtraBedsNeeded({
          adults: s.adults,
          children: s.children,
          adultCapacity: aCap,
          childCapacity: cCap,
          maxExtraBeds: mExtra,
        }).valid
      );
      if (allOk) return n;
    }
    return maxRoomsByAdults;
  };
  const hasFeasibleVariant = variants.some(variant => {
    const offer = options.find(option => option.roomTypeId === variant.roomTypeId);
    const needed = requiredRoomCount(variant.maxOccupancy);
    return needed <= 10 && (offer?.availableCount || 0) >= needed;
  });
  const bookableVariants = variants.filter(variant => {
    const offer = options.find(option => option.roomTypeId === variant.roomTypeId);
    const needed = requiredRoomCount(variant.maxOccupancy);
    return availability === 'available'
      && needed <= 10
      && !!offer
      && offer.availableCount >= needed
      && (offer.roomIds || []).length >= needed;
  });
  const hasSelectedStay = !!checkInDate && !!checkOutDate;
  const displayedVariants = hasSelectedStay ? bookableVariants : [];
  const chosenOption = (() => {
    const selected = displayedVariants.find(variant => String(variant.roomTypeId) === selectedOptionKey) || displayedVariants[0];
    return selected ? options.find(option => option.roomTypeId === selected.roomTypeId) : rawChosenOption;
  })();
  const selectedVariant = variants.find(v=>v.roomTypeId===chosenOption?.roomTypeId) || variants.find(v=>String(v.roomTypeId)===selectedOptionKey);
  const exceedsRoomLimitForAllVariants = variants.length > 0 && variants.every(variant => requiredRoomCount(variant.maxOccupancy) > 10);
  const calendarVariantId = chosenOption?.roomTypeId || selectedVariant?.roomTypeId || room?.room_type_id || 0;
  const calendarCapacity = variants.find(v => v.roomTypeId === calendarVariantId)?.maxOccupancy || room?.max_occupancy || 1;
  useEffect(()=>{
    if(!room)return;
    let active=true;
    setCalendar(null);
    getVariantCalendar(calendarVariantId,calendarMonth,calendarNights,requiredRoomCount(calendarCapacity),searchParams?.stayType||'fullday').then(value=>{if(active)setCalendar(value);}).catch(()=>{if(active)setCalendar(null);});
    return ()=>{active=false;};
  },[room,calendarVariantId,calendarMonth,calendarNights,guestCount,calendarCapacity,searchParams?.stayType]);
  const displayRoom=variantRoom?.room_type_id===selectedVariant?.roomTypeId?variantRoom:room;
  const listedPricePerNight = selectedVariant?.basePrice ?? Number(room?.base_type_price ?? room?.base_price ?? 0);
  const basePricePerNight = chosenOption ? chosenOption.basePricePerNight : 0;
  const roomPriceTotal = chosenOption?.totalPrice || 0;

  const suggestedRoomCount = requiredRoomCount(
    selectedVariant?.maxOccupancy || room?.max_occupancy || 1,
    (selectedVariant as any)?.childCapacity ?? room?.child_capacity,
    (selectedVariant as any)?.maxExtraBeds ?? room?.max_extra_beds,
    selectedVariant?.name || room?.room_type_name
  );
  const selectedRoomCount = Math.max(1, Math.min(10, manualRoomCount ?? suggestedRoomCount));
  const activeCapDefaults = getSuggestedCapacityDefaults(selectedVariant?.name || room?.room_type_name || '');
  const activeAdultCap = Number(selectedVariant?.maxOccupancy || room?.max_occupancy || activeCapDefaults.adult_capacity);
  const activeChildCap = Number((selectedVariant as any)?.childCapacity ?? room?.child_capacity ?? activeCapDefaults.child_capacity);
  const activeMaxExtraBeds = Number((selectedVariant as any)?.maxExtraBeds ?? room?.max_extra_beds ?? activeCapDefaults.max_extra_beds);
  const activeExtraBedPrice = Number((selectedVariant as any)?.extraBedPrice ?? room?.extra_bed_price ?? activeCapDefaults.extra_bed_price);
  const activeChildSurcharge = Number((selectedVariant as any)?.childSurcharge ?? room?.child_surcharge ?? activeCapDefaults.child_surcharge);

  const ratioValidation = validateChildrenPerAdult(adults, children);
  const perSlotChecks = distributeGuests(adults, children, selectedRoomCount).map((slot) =>
    calculateExtraBedsNeeded({
      adults: slot.adults,
      children: slot.children,
      adultCapacity: activeAdultCap,
      childCapacity: activeChildCap,
      maxExtraBeds: activeMaxExtraBeds,
    })
  );
  const totalExtraBedsAcrossRooms = perSlotChecks.reduce((s, c) => s + c.extraBedsNeeded, 0);
  const roomCountCapacityError =
    selectedRoomCount > adults
      ? `Mỗi phòng cần tối thiểu 1 người lớn (tối đa ${adults} phòng).`
      : perSlotChecks.some((c) => !c.valid)
      ? `Số người (${adults} NL, ${children} trẻ) vượt quá sức chứa của ${selectedRoomCount} phòng. Vui lòng tăng số phòng hoặc giảm số khách.`
      : null;
  const extraBedCheck = {
    extraBedsNeeded: totalExtraBedsAcrossRooms,
    valid: !roomCountCapacityError && ratioValidation.valid,
    error: roomCountCapacityError || undefined,
  };

  const stayPricing = calculateFullStayPricing({
    roomPricePerNight: basePricePerNight * selectedRoomCount || (roomPriceTotal * selectedRoomCount) / Math.max(1, nights),
    nights,
    adults,
    childAges,
    adultCapacity: activeAdultCap * selectedRoomCount,
    childCapacity: activeChildCap * selectedRoomCount,
    maxExtraBeds: activeMaxExtraBeds * selectedRoomCount,
    extraBedPrice: activeExtraBedPrice,
    childSurcharge: activeChildSurcharge,
    discountAmount: 0,
  });
  const servicesTotal = stayPricing.extraBedTotal + stayPricing.childSurchargeTotal;
  const discountAmount = 0;
  const totalPrice = stayPricing.finalTotal;

  const handleProceedWithBasket = () => {
    if (!sourceBasket || !room) return;

    const selectedBookingRooms = sourceBasket.items.map((it) => ({
      room_type_id: it.roomTypeId,
      room_ids:it.roomIds,features:it.features||[],feature_price_per_night:it.featurePricePerNight||0,
      room_type_name: it.roomTypeName,
      room_type_image: it.image || room.images[0] || 'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=800&q=80',
      count: it.quantity,
      price: Math.round(it.unitPrice / nights),
      max_occupancy: it.maxOccupancy || 2,
      has_extra_bed: it.hasExtraMattress,
    }));

    const numAdults = searchParams?.adults || 2;
    const numChildren = searchParams?.children || 0;
    const slots: BookingGuestSlot[] = [];
    let slotIdx = 1;
    for (let i = 0; i < numAdults; i++) {
      slots.push({
        id: `slot-${slotIdx}`,
        slot_index: slotIdx,
        guest_type: 'adult',
        is_booker: slotIdx === 1,
        is_foreigner: false,
        full_name: '',
        date_of_birth: '',
        id_type: 'cccd',
        id_number: '',
        slot_status: 'empty',
        retry_count: 0,
      });
      slotIdx++;
    }
    for (let i = 0; i < numChildren; i++) {
      slots.push({
        id: `slot-${slotIdx}`,
        slot_index: slotIdx,
        guest_type: 'child',
        is_booker: false,
        is_foreigner: false,
        full_name: '',
        date_of_birth: '',
        id_type: 'cccd',
        id_number: '',
        slot_status: 'empty',
        retry_count: 0,
      });
      slotIdx++;
    }

    const extraBedFee = Number(sourceBasket.extraMattressTotal || sourceBasket.items.reduce((s, it) => s + Number(it.extraMattressFee || 0), 0));
    const basketChildAges = Array.from({ length: numChildren }, (_, i) =>
      searchParams?.childrenAges?.[i] !== undefined ? searchParams.childrenAges[i] : (childAges[i] ?? 8)
    );
    const basketChildSurcharge = calculateFullStayPricing({
      roomPricePerNight: 0,
      nights,
      adults: numAdults,
      childAges: basketChildAges,
      adultCapacity: 99,
      childCapacity: 99,
      maxExtraBeds: 0,
      extraBedPrice: 0,
      childSurcharge: activeChildSurcharge,
      discountAmount: 0,
    }).childSurchargeTotal;
    const basketRoomSubtotal = Math.max(0, sourceBasket.totalPrice - extraBedFee);
    const basketTotalPrice = basketRoomSubtotal + extraBedFee + basketChildSurcharge;

    const draft: BookingDraft = {
      id: `draft_${Date.now()}`,
      booking_code: `BK-2026-${Math.floor(1000 + Math.random() * 9000)}`,
      apartment_id: room.apartment_id,
      apartment_name: room.apartment_name,
      apartment_address: room.address,
      room_type_id: room.room_type_id || room.id,
      room_type_name: room.room_type_name,
      room_type_image: room.images[0] || '',
      num_rooms: sourceBasket.totalRooms,
      booking_rooms: selectedBookingRooms,
      total_capacity: sourceBasket.totalCapacity + (extraBedFee > 0 ? 1 : 0),
      has_extra_bed: extraBedFee > 0,
      extra_bed_fee: extraBedFee,
      stay_type: (searchParams?.stayType || 'fullday') as BookingDraft['stay_type'],
      check_in_date: checkInDate,
      check_out_date: checkOutDate,
      nights,
      num_adults: numAdults,
      num_children: numChildren,
      children_ages: basketChildAges,
      price_breakdown: [
        {
          date: checkInDate,
          dayOfWeek: 'Ngày nhận phòng',
          basePrice: room.base_price,
          extraFeePercent: 0,
          extraFeeAmount: 0,
          finalPricePerRoom: room.base_price,
        },
      ],
      room_subtotal: basketRoomSubtotal,
      extra_fee_total: extraBedFee + basketChildSurcharge,
      service_total: 0,
      discount_amount: sourceBasket.discountAmount || 0,
      total_price: basketTotalPrice,
      hold_expires_at: Date.now() + 30 * 60 * 1000,
      status: 'pending_info',
      booker: {
        full_name: '',
        email: '',
        phone: '',
        is_staying: true,
        email_verified: false,
        consent_data_protection: false,
      },
      guests: slots,
    };

    onProceedToCheckout(draft);
  };

  const handleProceedSingleRoom = (optionOverride?: RoomTypeOption) => {
    const option = optionOverride || chosenOption;
    const variant = optionOverride ? variants.find(v => v.roomTypeId === optionOverride.roomTypeId) : selectedVariant;
    if (!room || !option) return;
    const capacity = variant?.maxOccupancy || room.max_occupancy;
    const roomCount = requiredRoomCount(capacity);
    if ((option.availableCount || 0) < roomCount || (option.roomIds || []).length < roomCount) return;
    const effectiveRoomIds = (option.roomIds || []).slice(0, roomCount);
    const nightly = option.basePricePerNight;
    const roomTotal = option.totalPrice;
    const stayNights = option.nights;
    const hasExtraMattress = stayPricing.extraBedsNeeded > 0;
    const extraMattressFee = stayPricing.extraBedTotal;
    const finalRoomPrice = roomTotal * roomCount + stayPricing.extraBedTotal + stayPricing.childSurchargeTotal;

    const draft: BookingDraft = {
      id: `draft_${Date.now()}`,
      booking_code: `BK-2026-${Math.floor(1000 + Math.random() * 9000)}`,
      apartment_id: room.apartment_id,
      apartment_name: room.apartment_name,
      apartment_address: room.address,
      room_type_id: option.roomTypeId,
      room_type_name: option.name,
      room_type_image: displayRoom?.images[0] || room.images[0] || '',
      num_rooms: roomCount,
      booking_rooms: [
        {
          room_type_id: option.roomTypeId,
          room_ids:effectiveRoomIds,features:[],feature_price_per_night:0,
          room_type_name: option.name,
          room_type_image: displayRoom?.images[0] || room.images[0] || '',
          count: roomCount,
          price: nightly,
          max_occupancy: capacity + (hasExtraMattress ? 1 : 0),
          has_extra_bed: hasExtraMattress,
          extra_beds: stayPricing.extraBedsNeeded,
        },
      ],
      total_capacity: (capacity + (hasExtraMattress ? 1 : 0)) * roomCount,
      has_extra_bed: hasExtraMattress,
      extra_bed_fee: extraMattressFee,
      stay_type: (searchParams?.stayType || 'fullday') as BookingDraft['stay_type'],
      check_in_date: checkInDate,
      check_out_date: checkOutDate,
      nights: stayNights,
      num_adults: adults,
      num_children: children,
      children_ages: childAges,
      price_breakdown: [
        {
          date: checkInDate,
          dayOfWeek: 'Ngày nhận phòng',
          basePrice: nightly,
          extraFeePercent: 0,
          extraFeeAmount: 0,
          finalPricePerRoom: nightly,
        },
      ],
      room_subtotal: roomTotal * roomCount,
      extra_fee_total: extraMattressFee + stayPricing.childSurchargeTotal,
      service_total: 0,
      discount_amount: discountAmount,
      total_price: finalRoomPrice,
      hold_expires_at: Date.now() + 30 * 60 * 1000,
      status: 'pending_info',
      booker: {
        full_name: '',
        email: '',
        phone: '',
        is_staying: true,
        email_verified: false,
        consent_data_protection: false,
      },
      guests: [
        ...Array.from({ length: adults }, (_, index) => ({
          id: `slot-${index + 1}`,
          slot_index: index + 1,
          guest_type: 'adult' as const,
          is_booker: index === 0,
          is_foreigner: false,
          full_name: '',
          date_of_birth: '',
          id_type: 'cccd' as const,
          id_number: '',
          slot_status: 'empty' as const,
          retry_count: 0,
        })),
        ...Array.from({ length: children }, (_, cIdx) => ({
          id: `slot-${adults + cIdx + 1}`,
          slot_index: adults + cIdx + 1,
          guest_type: 'child' as const,
          is_booker: false,
          is_foreigner: false,
          full_name: '',
          date_of_birth: '',
          age: childAges[cIdx] ?? 8,
          id_type: 'cccd' as const,
          id_number: '',
          slot_status: 'empty' as const,
          retry_count: 0,
        })),
      ],
    };

    onProceedToCheckout(draft);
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

                            {/* Date-range bar (Booking.com style): pick check-in then check-out on a range calendar */}
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setCalendarOpen(o => !o)} className={`text-left bg-[#FAF7F2] border rounded-xl px-3 py-2.5 ${!checkInDate ? 'border-[#C85A32] ring-1 ring-[#C85A32]' : 'border-[#E8DFD1]'}`}>
                    <span className="block text-[10px] uppercase font-bold text-[#8C7A70]">Nhận phòng</span>
                    <span className="block text-sm font-semibold text-[#3E2C23]">{checkInDate ? checkInDate.split('-').reverse().join('/') : 'Chọn ngày'}</span>
                  </button>
                  <button type="button" onClick={() => setCalendarOpen(o => !o)} className={`text-left bg-[#FAF7F2] border rounded-xl px-3 py-2.5 ${checkInDate && !checkOutDate ? 'border-[#C85A32] ring-1 ring-[#C85A32]' : 'border-[#E8DFD1]'}`}>
                    <span className="block text-[10px] uppercase font-bold text-[#8C7A70]">Trả phòng</span>
                    <span className="block text-sm font-semibold text-[#3E2C23]">{checkOutDate ? checkOutDate.split('-').reverse().join('/') : 'Chọn ngày'}</span>
                  </button>
                </div>
                {/* Chọn khách: Người lớn, Trẻ em & Tuổi từng bé */}
                <div className="space-y-2.5 bg-[#FAF7F2] border border-[#E8DFD1] rounded-xl p-3">
                  <div className="flex items-center justify-between text-xs">
                    <div>
                      <span className="font-semibold text-[#3E2C23] block">Người lớn</span>
                      <span className="text-[10px] text-[#8C7A70]">Từ 15 tuổi trở lên</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => { setAdults(a => Math.max(1, a - 1)); setManualRoomCount(null); }} className="w-7 h-7 rounded-lg border border-[#E8DFD1] bg-white font-bold text-[#3E2C23] hover:bg-[#F2ECE1]">-</button>
                      <span className="w-6 text-center font-bold">{adults}</span>
                      <button type="button" onClick={() => { setAdults(a => Math.min(20, a + 1)); setManualRoomCount(null); }} className="w-7 h-7 rounded-lg border border-[#E8DFD1] bg-white font-bold text-[#3E2C23] hover:bg-[#F2ECE1]">+</button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs border-t border-[#E8DFD1] pt-2">
                    <div>
                      <span className="font-semibold text-[#3E2C23] block">Trẻ em</span>
                      <span className="text-[10px] text-[#8C7A70]">Dưới 15 tuổi (tối đa {adults * 2} bé)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => { setChildren(c => Math.max(0, c - 1)); setManualRoomCount(null); }} className="w-7 h-7 rounded-lg border border-[#E8DFD1] bg-white font-bold text-[#3E2C23] hover:bg-[#F2ECE1]">-</button>
                      <span className="w-6 text-center font-bold">{children}</span>
                      <button type="button" onClick={() => { setChildren(c => Math.min(20, c + 1)); setManualRoomCount(null); }} className="w-7 h-7 rounded-lg border border-[#E8DFD1] bg-white font-bold text-[#3E2C23] hover:bg-[#F2ECE1]">+</button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs border-t border-[#E8DFD1] pt-2">
                    <div>
                      <span className="font-semibold text-[#3E2C23] block">Số phòng</span>
                      <span className="text-[10px] text-[#8C7A70]">Hệ thống đề xuất: {suggestedRoomCount} phòng (có thể chỉnh)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => setManualRoomCount(Math.max(1, selectedRoomCount - 1))} className="w-7 h-7 rounded-lg border border-[#E8DFD1] bg-white font-bold text-[#3E2C23] hover:bg-[#F2ECE1]">-</button>
                      <span className="w-6 text-center font-bold">{selectedRoomCount}</span>
                      <button type="button" onClick={() => setManualRoomCount(Math.min(10, selectedRoomCount + 1))} className="w-7 h-7 rounded-lg border border-[#E8DFD1] bg-white font-bold text-[#3E2C23] hover:bg-[#F2ECE1]">+</button>
                    </div>
                  </div>
                  {children > 0 && (
                    <div className="border-t border-[#E8DFD1] pt-2 space-y-1.5">
                      <span className="text-[11px] font-semibold text-[#5C534B] block">Tuổi từng bé tại ngày check-in:</span>
                      <div className="grid grid-cols-2 gap-2">
                        {childAges.map((age, cIdx) => (
                          <div key={cIdx} className="flex items-center justify-between bg-white border border-[#E8DFD1] rounded-lg px-2 py-1 text-xs">
                            <span className="text-[#5C534B]">Bé {cIdx + 1}</span>
                            <select
                              value={age}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                setChildAges(prev => prev.map((a, idx) => idx === cIdx ? val : a));
                              }}
                              className="font-semibold text-[#3E2C23] bg-transparent focus:outline-none"
                            >
                              {Array.from({ length: 15 }, (_, y) => (
                                <option key={y} value={y}>{y} tuổi</option>
                              ))}
                            </select>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {!ratioValidation.valid && (
                    <p className="text-xs text-red-600 font-semibold">⚠️ {ratioValidation.error}</p>
                  )}
                  {ratioValidation.valid && !extraBedCheck.valid && extraBedCheck.error && (
                    <p className="text-xs text-red-600 font-semibold">⚠️ {extraBedCheck.error}</p>
                  )}
                  <p className="text-[10px] text-[#8C7A70]">Giấy tờ tùy thân không bắt buộc lúc đặt (có thể bổ sung khi check-in).</p>
                </div>
                {(!checkInDate || !checkOutDate) && <p className="text-xs bg-[#FFF4E8] border border-[#E8C9A8] text-[#8A5A2B] rounded-lg px-3 py-2">Chọn ngày nhận rồi ngày trả trên lịch để xem giá trọn kỳ và phòng trống.</p>}
                {calendarOpen && (
                  <div className="border border-[#E8DFD1] rounded-xl p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <button type="button" onClick={() => setCalendarMonth(m => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 2, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; })} className="px-2 py-1 text-xs border rounded">‹</button>
                      <span className="text-xs font-semibold">{calendarMonth}</span>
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
                              const roomsNeededForCalendar = requiredRoomCount(calendarCapacity);
                              const exceedsOrderRoomLimit = roomsNeededForCalendar > 10;
                              const disabled = isPast || exceedsOrderRoomLimit || (!choosingCheckout && day.status !== 'available');
                              const title = isPast ? 'Ngày đã qua' : exceedsOrderRoomLimit ? `Cần ${roomsNeededForCalendar} phòng, vượt giới hạn 10 phòng/đơn` : disabled ? `Không đủ ${roomsNeededForCalendar} phòng trong ${calendarNights} đêm` : `Còn ${day.availableCount} phòng`;

                              return (
                                <button
                                  key={day.date}
                                  type="button"
                                  disabled={disabled}
                                  title={title}
                                  onClick={() => {
                                    if (disabled) return;
                                    if (!rangeAnchor || day.date <= rangeAnchor) {
                                      setRangeAnchor(day.date);
                                      setCheckInDate(day.date);
                                      setCheckOutDate('');
                                    } else {
                                      setCheckOutDate(day.date);
                                      setRangeAnchor('');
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
                    <p className="text-[11px] text-[#795341]">Bấm ngày nhận, rồi bấm ngày trả. Ngày xám = hết phòng.</p>
                  </div>
                )}
              </div>

              {/* Offer rows: whole-stay price + conditions + scarcity + per-row Reserve (Booking.com room table) */}
              <div className="space-y-3 border-t pt-4">
                <h3 className="font-semibold text-sm">Chọn hạng phòng &amp; giá trọn kỳ</h3>
                {availability === 'error' && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-800">Không tải được tình trạng phòng trống. Hãy thử tải lại hoặc chọn lại ngày.</p>}
                {checkInDate && checkOutDate && variants.length > 0 && !hasFeasibleVariant && availability === 'unavailable' && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 font-medium">
                    ⚠️ {exceedsRoomLimitForAllVariants ? `Với ${guestCount} khách, số phòng tối thiểu vượt giới hạn 10 phòng mỗi đơn.` : `Không đủ phòng trống cho ${guestCount} khách trong khoảng ${checkInDate.split('-').reverse().join('/')} - ${checkOutDate.split('-').reverse().join('/')}.`}
                    {onSearchAlternatives && !exceedsRoomLimitForAllVariants && <button type="button" onClick={() => onSearchAlternatives({ branchId: room.apartment_id, checkIn: checkInDate, checkOut: checkOutDate, adults: guestCount, children: 0, childrenAges: [], rooms: 1, stayType: searchParams?.stayType || 'fullday', autoRooms: true })} className="mt-2 block rounded-lg bg-[#C85A32] px-3 py-2 font-bold text-white hover:bg-[#A8481F]">Hiển thị loại phòng phù hợp</button>}
                  </div>
                )}
                {(!hasSelectedStay || availability === 'checking') && (<p className="rounded-xl border border-[#E8DFD1] bg-[#FAF7F2] p-3 text-xs text-[#795341]">{availability === 'checking' ? 'Đang kiểm tra các hạng phòng còn trống…' : 'Chọn ngày nhận và trả phòng để xem hạng phòng còn đặt được.'}</p>)}{hasSelectedStay && availability !== 'checking' && availability !== 'error' && displayedVariants.length === 0 && (<div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">Hết phòng cho khoảng ngày và số khách đã chọn.</div>)}{displayedVariants.map(variant => {
                  const offer = options.find(o => o.roomTypeId === variant.roomTypeId);
                  const roomsNeeded = manualRoomCount ?? requiredRoomCount(
                    variant.maxOccupancy,
                    (variant as any).childCapacity,
                    (variant as any).maxExtraBeds,
                    variant.variantLabel
                  );
                  const roomsAvailable = offer?.availableCount || 0;
                  const variantSlots = distributeGuests(adults, children, roomsNeeded);
                  const variantDef = getSuggestedCapacityDefaults(variant.variantLabel || '');
                  const variantCapOk =
                    roomsNeeded <= adults &&
                    variantSlots.every((s) =>
                      calculateExtraBedsNeeded({
                        adults: s.adults,
                        children: s.children,
                        adultCapacity: variant.maxOccupancy || variantDef.adult_capacity,
                        childCapacity: (variant as any).childCapacity ?? variantDef.child_capacity,
                        maxExtraBeds: (variant as any).maxExtraBeds ?? variantDef.max_extra_beds,
                      }).valid
                    );
                  const canReserve = availability === 'available' && ratioValidation.valid && variantCapOk && roomsNeeded <= 10 && !!offer?.roomIds?.length && roomsAvailable >= roomsNeeded;
                  return (
                    <div key={variant.roomTypeId} className={`border rounded-xl p-3 space-y-2 ${chosenOption?.roomTypeId === variant.roomTypeId ? 'border-[#C85A32] ring-1 ring-[#C85A32]' : 'border-[#E8DFD1]'} ${!checkInDate || !checkOutDate ? 'opacity-70' : ''}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <strong className="text-sm text-[#3E2C23]">{variant.variantLabel}</strong>
                          <span className="block text-[11px] text-[#795341]">{variant.maxOccupancy} khách · {variant.basePrice.toLocaleString('vi-VN')}đ/đêm</span>
                          {(variant.amenities || []).length > 0 && (<span className="flex flex-wrap gap-1 mt-1">{(variant.amenities || []).map(a => (<span key={a.id} className="text-[10px] px-1.5 py-0.5 rounded bg-[#F2ECE1] text-[#5C534B]">{a.name}</span>))}</span>)}
                          <span className="inline-block mt-1 text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">Hủy trước nhận phòng · hoàn 50% (duyệt)</span>
                        </div>
                        <div className="text-right">
                          {availability === 'checking' ? <span className="block text-xs font-semibold text-stone-500">Đang kiểm tra tồn phòng…</span> : availability === 'error' ? <span className="block text-xs font-semibold text-amber-700">Chưa tải được tồn phòng</span> : offer && checkInDate && checkOutDate ? (<><span className="block text-lg font-serif font-bold text-[#C85A32]">{(offer.totalPrice * roomsNeeded + stayPricing.extraBedTotal + stayPricing.childSurchargeTotal).toLocaleString('vi-VN')}đ</span><span className="block text-[10px] text-[#795341]">{roomsNeeded} phòng · {offer.nights} đêm</span></>) : (<span className="block text-xs font-semibold text-stone-500">Chọn ngày để xem giá</span>)}
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[#B4532A] font-semibold">{availability === 'checking' ? 'Đang kiểm tra tồn phòng…' : availability === 'error' ? <span className="text-amber-700 font-normal">Không tải được tồn phòng</span> : !variantCapOk ? <span className="text-red-600 font-semibold">Vượt quá sức chứa của {roomsNeeded} phòng</span> : offer && canReserve ? `Cần ${roomsNeeded} phòng · còn ${roomsAvailable} phòng` : <span className="text-red-500 font-normal">Không đủ phòng trống</span>}</span>
                        <button type="button" disabled={!canReserve} onClick={() => { setSelectedOptionKey(String(variant.roomTypeId)); handleProceedSingleRoom(offer); }} className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors ${canReserve ? 'bg-[#C85A32] text-white hover:bg-[#A8481F] cursor-pointer' : 'bg-stone-200 text-stone-400 cursor-not-allowed'}`}>Đặt {roomsNeeded} phòng</button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Nệm phụ tự động (không cho khách tự tick) */}
              <div className="border-t pt-3 space-y-1.5">
                <label className="flex items-center gap-2 text-xs text-[#3E2C23] opacity-90 cursor-not-allowed">
                  <input type="checkbox" checked={stayPricing.extraBedsNeeded > 0} disabled readOnly />
                  <span>
                    Nệm phụ tự động{' '}
                    <span className="text-[#795341]">(+{activeExtraBedPrice.toLocaleString('vi-VN')}đ/đêm)</span>
                  </span>
                </label>
                {stayPricing.extraBedsNeeded > 0 && (
                  <p className="text-[11px] bg-[#FFF4E8] border border-[#E8C9A8] text-[#8A5A2B] rounded-lg px-2.5 py-1.5">
                    Đã tự thêm <strong>{stayPricing.extraBedsNeeded} nệm phụ</strong> (+{activeExtraBedPrice.toLocaleString('vi-VN')}đ/đêm) vì vượt sức chứa gốc của phòng. Muốn bỏ nệm thì giảm số người.
                  </p>
                )}
              </div>

              {/* Hóa đơn từng dòng */}
              {chosenOption && checkInDate && checkOutDate && displayedVariants.length > 0 && (
                <div className="space-y-1.5 rounded-xl border border-[#E8DFD1] bg-[#FAF7F2] px-3 py-2.5">
                  {stayPricing.invoiceLines.map((line) => (
                    <div key={line.key} className="flex items-center justify-between gap-3 text-xs text-[#5C534B]">
                      <span>{line.label}</span>
                      <span className={line.amount === 0 ? 'font-semibold text-emerald-700' : 'font-mono font-semibold text-[#3E2C23]'}>
                        {line.amount === 0 ? 'Miễn phí' : `${line.amount.toLocaleString('vi-VN')}đ`}
                      </span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between gap-3 pt-1.5 border-t border-dashed border-[#E8DFD1]">
                    <span className="text-xs font-semibold text-[#5C534B]">Tổng cộng · {selectedRoomCount} phòng · {chosenOption.nights} đêm</span>
                    <strong className="text-base font-serif text-[#C85A32]">{totalPrice.toLocaleString('vi-VN')}đ</strong>
                  </div>
                </div>
              )}

              {sourceBasket && (() => {
                const isBasketFeasible = sourceBasket.items.every(it => {
                  const opt = options.find(o => o.roomTypeId === it.roomTypeId);
                  return opt && (opt.availableCount || 0) >= it.quantity;
                });
                return (
                  <div className="space-y-2">
                    {!isBasketFeasible && checkInDate && checkOutDate && (
                      <p className="text-xs text-red-600 font-semibold text-center">
                        ⚠️ Giỏ phòng này đã hết chỗ trong khoảng thời gian đã chọn.
                      </p>
                    )}
                    <Button
                      variant="primary"
                      size="lg"
                      className="w-full font-bold uppercase tracking-wider disabled:opacity-40 disabled:cursor-not-allowed"
                      disabled={!isBasketFeasible || room.status !== 'available'}
                      onClick={isBasketFeasible ? handleProceedWithBasket : undefined}
                    >
                      <span>{isBasketFeasible ? `Tiếp tục đặt trọn Giỏ này (${sourceBasket.totalRooms} phòng) →` : 'Đã kín phòng khoảng ngày này'}</span>
                    </Button>
                  </div>
                );
              })()}<div className="text-[11px] text-center text-[#8C7A70] space-y-1">
                <p>⚡ Nhận phòng tự động 24/7 với Smart Lock TTLock</p>
                <p>📞 Hotline quản gia 24/7: <strong>0901.234.567</strong></p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
