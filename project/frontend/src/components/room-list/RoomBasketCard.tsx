import { formatDate } from '../../utils/dateDisplay';
import React, { useEffect, useState } from 'react';
import type { Basket, BasketStayDates, RoomTypeOption } from '../../services/dataService';
import { getBasketRoomOptions } from '../../services/dataService';
import { calculateNights } from '@shared/helpers/pricing';
import { EXTRA_BED_PRICE_PER_NIGHT } from '@shared/constants';
import { childFeeForStay, findGuestRoomPlan } from '@shared/guest-booking';
import type { bookingParty } from '@shared/guest-booking';

type BasketItem = Basket['items'][number];

interface RoomBasketCardProps {
  initialBasket: Basket;
  dates: BasketStayDates;
  stayType: string;
  dayOffset?: number;
  party: ReturnType<typeof bookingParty>;
  onSelectBasket: (basket: Basket, dates: BasketStayDates) => void;
  onSelectRoomDetail?: (roomId: number, basket: Basket, dates: BasketStayDates) => void;
}

function itemFromOption(option: RoomTypeOption, quantity: number): BasketItem {
  return {
    roomTypeId: option.roomTypeId,
    roomId: option.roomIds[0],
    roomIds: option.roomIds.slice(0, quantity),
    variantKey: option.variantKey,
    roomTypeName: option.name,
    maxOccupancy: option.maxOccupancy,
    childCapacity: option.childCapacity,
    childFee: option.childFee ?? childFeeForStay(option.childSurcharge ?? 150000, option.nights),
    area: option.area,
    bedConfig: option.bedConfig,
    features: option.features,
    featurePricePerNight: option.featurePricePerNight,
    basePrice: option.basePricePerNight,
    unitPrice: option.totalPrice,
    nightlyPrices: option.nightlyPrices,
    quantity,
    guests: [],
  };
}

const dateLabel = formatDate;

export function RoomBasketCard({
  initialBasket, dates, stayType, dayOffset, party, onSelectBasket, onSelectRoomDetail,
}: RoomBasketCardProps) {
  const [items, setItems] = useState(initialBasket.items);
  const [inventory, setInventory] = useState<RoomTypeOption[] | null>(null);
  const [inventoryLoading, setInventoryLoading] = useState(true);
  const [inventoryAttempt, setInventoryAttempt] = useState(0);
  const [showRoomPicker, setShowRoomPicker] = useState(false);
  const [roomTypeToAdd, setRoomTypeToAdd] = useState<number>();
  const { checkIn, checkOut } = dates;
  const apartmentId = initialBasket.apartmentId;
  const nightLabel = stayType === 'daytime' ? 'ngày' : 'đêm';
  const nights = stayType === 'daytime' ? 1 : calculateNights(checkIn, checkOut);
  const EXTRA_MATTRESS_NIGHTLY_RATE = EXTRA_BED_PRICE_PER_NIGHT;

  useEffect(() => {
    if (!apartmentId) {
      setInventoryLoading(false);
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    setInventoryLoading(true);
    getBasketRoomOptions(apartmentId, { checkIn, checkOut }, stayType, signal)
      .then(options => { if (!signal.aborted) setInventory(options); })
      .catch(() => { if (!signal.aborted) setInventory(null); })
      .finally(() => { if (!signal.aborted) setInventoryLoading(false); });
    return () => controller.abort();
  }, [apartmentId, checkIn, checkOut, stayType, inventoryAttempt]);

  const availableOptions = inventory ?? [];
  const optionByType = new Map(availableOptions.map(option => [option.roomTypeId, option]));
  const addedTypes = new Set(items.map(item => item.roomTypeId));
  const newOptions = availableOptions.filter(option => option.roomIds.length > 0 && !addedTypes.has(option.roomTypeId));
  const newRoom = newOptions.find(option => option.roomTypeId === roomTypeToAdd);

  const updateQuantity = (index: number, quantity: number) => {
    setItems(previous => previous.map((item, i) => {
      if (i !== index) return item;
      const availableIds = optionByType.get(item.roomTypeId)?.roomIds ?? item.roomIds ?? [];
      const preferredIds = [...availableIds].sort((a, b) =>
        Number(item.roomIds?.includes(b) ?? false) - Number(item.roomIds?.includes(a) ?? false));
      const nextQuantity = Math.max(0, Math.min(quantity, preferredIds.length));
      return { ...item, quantity: nextQuantity, roomIds: preferredIds.slice(0, nextQuantity) };
    }));
  };

  const updateVariant = (index: number, roomTypeId: number) => {
    const option = optionByType.get(roomTypeId);
    if (!option || addedTypes.has(roomTypeId)) return;
    setItems(previous => previous.map((item, i) => i === index
      ? itemFromOption(option, Math.min(item.quantity, option.roomIds.length)) : item));
  };

  const addRoom = () => {
    if (!newRoom) return;
    setItems(previous => previous.some(item => item.roomTypeId === newRoom.roomTypeId)
      ? previous : [...previous, itemFromOption(newRoom, 1)]);
    setRoomTypeToAdd(undefined);
    setShowRoomPicker(false);
  };

  const totalRooms = items.reduce((sum, item) => sum + item.quantity, 0);
  const selectedRooms = items.flatMap((item, itemIndex) => (item.roomIds ?? []).slice(0, item.quantity).map(id => ({
    id, itemIndex, capacity: item.maxOccupancy ?? 1, childCapacity: item.childCapacity ?? 0,
    roomTotal: item.unitPrice, childFee: item.childFee ?? 0,
  })));
  const validIds = selectedRooms.length === totalRooms && new Set(selectedRooms.map(room => room.id)).size === totalRooms;
  const inventoryValid = inventory === null || selectedRooms.every(room =>
    optionByType.get(items[room.itemIndex].roomTypeId)?.roomIds.includes(room.id));
  const plan = party && totalRooms > 0 && validIds && inventoryValid
    ? findGuestRoomPlan(selectedRooms, party, { roomCount: totalRooms, useAll: true }) : undefined;
  const allocatedItems = items.map((item, index) => ({
    ...item,
    extraMattressFee: item.hasExtraMattress ? EXTRA_MATTRESS_NIGHTLY_RATE * nights * item.quantity : 0,
    guests: plan?.assignments.filter(assignment => assignment.room.itemIndex === index)
      .map(assignment => ({ adults: assignment.adults, children: assignment.children })) ?? [],
  }));
  const mattressTotal = allocatedItems.reduce((sum, item) => sum + item.extraMattressFee, 0);
  const childSurchargeTotal = plan?.childSurcharge ?? 0;
  const roomSubtotal = plan?.roomTotal ?? items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const totalPrice = roomSubtotal + childSurchargeTotal + mattressTotal;
  const totalCapacity = items.reduce((sum, item) => sum + (item.maxOccupancy ?? 1) * item.quantity, 0);
  const spare = totalCapacity - (party?.capacity ?? 0);
  const basket: Basket = {
    ...initialBasket, items: allocatedItems, totalRooms, totalCapacity, spare, totalPrice,
    roomSubtotal, childSurchargeTotal, extraMattressTotal: mattressTotal, nightlyPrice: Math.round(totalPrice / nights),
  };
  const isBestFit = !!plan && spare === 0;
  const isCheapest = !!plan && initialBasket.tags.includes('cheapest') && totalPrice === initialBasket.totalPrice;
  const canBook = !!plan;

  return (
    <article
      aria-label={`${basket.apartmentName || 'Giỏ phòng'} · ${dateLabel(checkIn)}`}
      className={`bg-white rounded-2xl overflow-hidden shadow-xs transition-all hover:shadow-md ${
        isBestFit
          ? 'border-2 border-[#9E472A]'
          : 'border border-[#E2DDD5]'
      }`}
    >
      {/* 1. HEADER GIỎ HÀNG: GHI RÕ SỐ LƯỢNG PHÒNG TRONG COMBO */}
      <div
        className={`px-6 py-4 flex flex-wrap items-center justify-between gap-3 border-b ${
          isBestFit
            ? 'bg-[#F7EDE8]/70 border-[#EFE2D9]'
            : 'bg-[#FAF8F5] border-[#EBE6DE]'
        }`}
      >
        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          <h3 className="font-serif font-bold text-lg text-[#1A1615]">
            {basket.apartmentName || 'Giỏ phòng'}
          </h3>

          {/* HUY HIỆU SỐ LƯỢNG PHÒNG RÕ RÀNG */}
          <span className="bg-[#1A1615] text-white text-xs font-bold px-3 py-1 rounded-full flex items-center gap-1.5 shadow-2xs">
            🏠 Combo gồm: <strong>{basket.totalRooms} phòng</strong>
          </span>

          {isBestFit && (
            <span className="bg-[#2A694E] text-white text-xs font-bold px-3 py-1 rounded-full flex items-center gap-1 shadow-2xs">
              ✓ Vừa vặn (0 chỗ thừa)
            </span>
          )}

          {isCheapest && (
            <span className="bg-[#D97706] text-white text-xs font-bold px-3 py-1 rounded-full shadow-2xs">
              🏷️ Giá tốt nhất
            </span>
          )}

          {basket.spare > 0 && (
            <span className="bg-[#E0EFFE] text-[#1E40AF] text-xs font-bold px-3 py-1 rounded-full">
              Dư {basket.spare} chỗ nghỉ
            </span>
          )}

          {basket.extraMattressTotal && basket.extraMattressTotal > 0 ? (
            <span className="bg-[#FEF3C7] text-[#92400E] text-xs font-bold px-2.5 py-0.5 rounded-full border border-[#FDE68A]">
              🛏️ Kèm nệm phụ
            </span>
          ) : null}

          {basket.relaxed && (
            <span className="bg-[#FEF3C7] text-[#92400E] text-xs font-bold px-2.5 py-0.5 rounded-full border border-[#FDE68A]">
              Đề xuất linh hoạt
            </span>
          )}
        </div>

        <div className="text-xs text-[#736B63] bg-white px-3 py-1 rounded-xl border border-[#EBE6DE]">
          Tổng sức chứa: <strong>{basket.totalCapacity} người lớn</strong>
          {basket.spare === 0 ? ' (Vừa khít cả đoàn)' : ` (Dư ${basket.spare} chỗ)`}
        </div>
      </div>

      {dayOffset !== undefined && (
        <div className="border-b border-[#EBE6DE] bg-[#FAF6F0] px-6 py-2 text-sm font-semibold text-[#8C5228]">
          {dayOffset < 0 ? "Sớm hơn" : "Muộn hơn"} {Math.abs(dayOffset)} ngày · {dateLabel(checkIn)}{checkOut !== checkIn && " – " + dateLabel(checkOut)}
        </div>
      )}

      {/* THÔNG BÁO NẾU ĐÂY LÀ GIỎ RELAXED FALLBACK */}
      {basket.relaxed && (
        <div className="bg-[#FFFBEB] border-b border-[#FDE68A] px-6 py-2 text-xs text-[#92400E] font-medium flex items-center gap-2">
          <span>ℹ️ {basket.relaxed.note}</span>
        </div>
      )}

      {/* 2. DANH SÁCH TỪNG PHÒNG (BỐ CỤC TỪ TRÊN XUỐNG, ĐẦY ĐỦ THÔNG SỐ CỤ THỂ) */}
      <div className="p-6 space-y-4">
        <div className="text-xs font-bold uppercase tracking-wider text-[#736B63] flex items-center justify-between border-b border-[#F0EBE1] pb-2">
          <span>Các loại phòng trong giỏ · {basket.totalRooms} phòng đang chọn:</span>
          <span className="text-[#9E472A] font-semibold lowercase">
            Nhấp vào tên hoặc ảnh phòng để xem chi tiết
          </span>
        </div>

        {basket.items.map((item, itemIdx) => {
          const selectedOption = optionByType.get(item.roomTypeId);
          const group = selectedOption?.parentId ?? item.roomTypeId;
          const options = availableOptions.filter(option => (option.parentId ?? option.roomTypeId) === group
            && (option.roomTypeId === item.roomTypeId || !addedTypes.has(option.roomTypeId)));
          const maxQuantity = selectedOption?.roomIds.length ?? 0;
          const detailRoomId = item.roomIds?.[0] || item.roomId;
          const openDetails = () => {
            if (detailRoomId) onSelectRoomDetail?.(detailRoomId, basket, dates);
          };
          return (
            <div
              key={item.roomTypeId}
              className="bg-[#FBF9F6] border border-[#EBE6DE] rounded-xl p-4 sm:p-5 flex flex-col md:flex-row gap-5 items-start md:items-center justify-between transition-all hover:border-[#D0C8BC]"
            >
              {/* Hình ảnh & Thông số cốt lõi */}
              <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center flex-1">
                <div
                  onClick={openDetails}
                  className="w-full sm:w-36 h-28 sm:h-24 rounded-xl overflow-hidden shrink-0 shadow-2xs cursor-pointer group relative"
                  title="Nhấp để xem chi tiết phòng này"
                >
                  <img
                    src={
                      item.image ||
                      'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=400&q=80'
                    }
                    alt={item.roomTypeName}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <span className="absolute inset-0 bg-black/25 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-[10px] font-bold">
                    👁️ Xem ảnh
                  </span>
                </div>

                <div className="space-y-1.5 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    {/* NHÃN SỐ LƯỢNG PHÒNG BẮT BUỘC */}
                    <span className="bg-[#9E472A] text-white text-xs font-bold px-2.5 py-0.5 rounded-lg shadow-2xs">
                      Số lượng: {item.quantity} phòng
                    </span>

                    <h4
                      onClick={openDetails}
                      className="font-bold text-base text-[#1A1615] hover:text-[#9E472A] cursor-pointer transition-colors flex items-center gap-1.5"
                      title="Nhấp để xem chi tiết phòng này"
                    >
                      <span>{item.roomTypeName}</span>
                      <span className="text-[11px] text-[#9E472A] font-normal hover:underline inline-flex items-center">
                        ↗
                      </span>
                    </h4>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 max-w-xl">
                    <label className="block text-[11px] text-[#736B63]">
                      <span className="block font-semibold mb-1">Biến thể phòng</span>
                      <select
                        value={item.roomTypeId}
                        onChange={event => updateVariant(itemIdx, Number(event.target.value))}
                        disabled={!options.length}
                        className="w-full rounded-lg border border-[#D8CFC3] bg-white px-3 py-2 text-xs text-[#241C18] disabled:opacity-60"
                      >
                        {!options.length && <option value={item.roomTypeId}>{item.roomTypeName}</option>}
                        {options.length > 0 && !selectedOption && <option value={item.roomTypeId} disabled>{item.roomTypeName} · hiện không còn trống</option>}
                        {options.map(option => (
                          <option key={option.roomTypeId} value={option.roomTypeId}>
                              {option.variantLabel} · {nights > 1 && 'Trung bình '}{Math.round(option.totalPrice / Math.max(1, nights)).toLocaleString('vi-VN')}đ/{nightLabel} · còn {option.availableCount}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="text-[11px] text-[#736B63]">
                      <span className="block font-semibold mb-1">Số phòng (còn {maxQuantity})</span>
                      <div className="inline-flex items-center rounded-lg border border-[#D8CFC3] bg-white overflow-hidden">
                        <button type="button" aria-label="Giảm số phòng" disabled={item.quantity <= 0} onClick={() => updateQuantity(itemIdx, item.quantity - 1)} className="px-3 py-2 font-bold disabled:opacity-40">−</button>
                        <span className="min-w-10 text-center font-bold text-[#241C18]">{item.quantity}</span>
                        <button type="button" aria-label="Tăng số phòng" disabled={!selectedOption || item.quantity >= maxQuantity} onClick={() => updateQuantity(itemIdx, item.quantity + 1)} className="px-3 py-2 font-bold disabled:opacity-40">+</button>
                      </div>
                    </div>
                  </div>
                  <button type="button" onClick={() => setItems(previous => previous.filter((_, index) => index !== itemIdx))}
                    className="text-[11px] font-semibold text-[#9E472A] underline">
                    Bỏ loại phòng
                  </button>

                  {/* Thông số cụ thể */}
                  <div className="flex flex-wrap items-center gap-3 text-xs text-[#736B63]">
                    {item.area && (
                      <span className="flex items-center gap-1 font-medium text-[#1A1615]">
                        📐 <strong>{item.area}m²</strong>
                      </span>
                    )}
                    {item.area && item.bedConfig && <span>•</span>}
                    {item.bedConfig && (
                      <span className="flex items-center gap-1 font-medium text-[#1A1615]">
                        🛏️ <strong>{item.bedConfig}</strong>
                      </span>
                    )}
                  </div>

                  {/* Tiện ích nổi bật & Nút xem chi tiết */}
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="bg-white border border-[#E2DDD5] text-[#44403C] px-2 py-0.5 rounded-md">
                      Vệ sinh khép kín
                    </span>
                    <span className="bg-white border border-[#E2DDD5] text-[#44403C] px-2 py-0.5 rounded-md">
                      Smart TV &amp; Wifi
                    </span>
                    {item.specialFeatures && (
                      <span className="bg-[#EDF5F1] border border-[#CDE3D5] text-[#2A694E] px-2 py-0.5 rounded-md font-semibold">
                        ✦ {item.specialFeatures}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={openDetails}
                      disabled={!detailRoomId || !onSelectRoomDetail}
                      className="text-[11px] text-[#9E472A] font-bold hover:underline cursor-pointer ml-1"
                    >
                      👁️ Xem chi tiết &gt;
                    </button>
                  </div>

                  {item.features?.length ? <div className="mt-2 space-y-1 text-[11px] text-[#736B63]" aria-label="Đặc điểm và phụ thu">{item.features.map(f=><div key={f.id}>{f.name}: <strong>{Number(f.extra_price_per_night)>0?`+${Number(f.extra_price_per_night).toLocaleString('vi-VN')}đ/đêm`:'Đã bao gồm'}</strong></div>)}</div>:null}
                  {/* TÙY CHỌN DỊCH VỤ THÊM NỆM PHỤ */}
                  <div className="pt-1">
                    <label className="inline-flex items-center gap-2 bg-[#F5F2EB] hover:bg-[#EFECE3] px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors border border-[#E2DDD5]">
                      <input
                        type="checkbox"
                        checked={!!item.hasExtraMattress}
                        onChange={() => setItems(previous => previous.map((row, i) => i === itemIdx
                          ? { ...row, hasExtraMattress: !row.hasExtraMattress } : row))}
                        disabled={item.quantity === 0}
                        className="w-4 h-4 accent-[#9E472A] rounded cursor-pointer"
                      />
                      <span>
                        🛏️ <strong>Thêm nệm phụ 1m2</strong>
                      </span>
                      {item.hasExtraMattress && (
                        <span className="bg-[#2A694E] text-white text-[10px] font-bold px-1.5 py-0.2 rounded">
                          Đã thêm
                        </span>
                      )}
                    </label>
                  </div>
                </div>
              </div>

              {/* Khối Phân bổ khách & Đơn giá */}
              <div className="w-full md:w-auto flex md:flex-col items-center md:items-end justify-between md:justify-center border-t md:border-t-0 md:border-l border-[#E2DDD5] pt-3 md:pt-0 md:pl-5 shrink-0 gap-2">
                <div className="bg-[#EDF5F1] text-[#2A694E] px-3 py-1.5 rounded-xl text-xs font-bold border border-[#CDE3D5] flex items-center gap-1.5">
                  <span>👤 Phân bổ:</span>
                  <strong className="text-sm">
                    {item.guests.map((g, gIdx) => (
                      <span key={gIdx}>
                        {item.quantity > 1 ? `P${gIdx + 1}: ` : ''}
                        {g.adults} lớn{g.children > 0 ? ` + ${g.children} bé` : ''}
                        {item.hasExtraMattress ? ' (+1 nệm phụ)' : ''}
                        {gIdx < item.guests.length - 1 ? ' | ' : ''}
                      </span>
                    ))}
                  </strong>
                </div>

                <div className="text-right">
                  <span className="text-xs text-[#736B63] block">
                    {nights > 1 ? 'Giá trung bình mỗi phòng' : 'Đơn giá mỗi phòng'}:
                  </span>
                  <span className="font-bold text-sm text-[#1A1615]">
                    {Math.round((item.unitPrice + (item.hasExtraMattress ? EXTRA_MATTRESS_NIGHTLY_RATE * nights : 0)) / nights).toLocaleString('vi-VN')}đ{' '}
                    <span className="font-normal text-xs text-[#736B63]">/ {nightLabel}</span>
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      <div className="space-y-3">
        <button
          type="button"
          aria-expanded={showRoomPicker}
          onClick={() => setShowRoomPicker(open => !open)}
          className="rounded-lg border border-[#D0C8BC] px-4 py-2 text-sm font-semibold text-[#9E472A]"
        >
          Thêm loại phòng
        </button>
        {showRoomPicker && (
          <div className="flex flex-wrap items-end gap-3 rounded-xl border border-[#E2DDD5] bg-[#FAF6F0] p-3">
            {inventoryLoading ? <p role="status" className="text-sm text-[#736B63]">Đang kiểm tra phòng trống…</p>
              : inventory === null ? (
                <button type="button" onClick={() => setInventoryAttempt(attempt => attempt + 1)} className="text-sm font-semibold text-[#9E472A] underline">
                  Kiểm tra phòng trống
                </button>
              ) : newOptions.length === 0 ? (
                <p className="text-sm text-[#736B63]">Chi nhánh này chưa có loại phòng khác còn trống cho kỳ ở đã chọn.</p>
              ) : (
                <>
                  <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs font-semibold text-[#736B63]">
                    Loại phòng còn trống cùng chi nhánh
                    <select value={roomTypeToAdd ?? ''} onChange={event => setRoomTypeToAdd(Number(event.target.value) || undefined)}
                      className="rounded-lg border border-[#D8CFC3] bg-white px-3 py-2 text-sm text-[#241C18]">
                      <option value="">Chọn loại phòng</option>
                      {newOptions.map(option => (
                        <option key={option.roomTypeId} value={option.roomTypeId}>
                          {option.name} · {option.totalPrice.toLocaleString('vi-VN')}đ/kỳ ở · còn {option.availableCount} phòng
                        </option>
                      ))}
                    </select>
                  </label>
                  <button type="button" disabled={!newRoom} onClick={addRoom}
                    className="rounded-lg bg-[#9E472A] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
                    Thêm vào giỏ
                  </button>
                </>
              )}
          </div>
        )}
      </div>
      </div>

      {/* 3. FOOTER CỦA GIỎ: TỔNG TIỀN, TỔNG SỐ PHÒNG & NÚT HÀNH ĐỘNG */}
      <div className="bg-[#FAF8F5] border-t border-[#EBE6DE] p-5 sm:p-6 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-5">
        {/* Lý do đề xuất */}
        <div className="space-y-2 max-w-xl">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-[#44403C] uppercase tracking-wider">
              Tóm tắt combo:
            </span>
            <span className="bg-[#EAE6DE] text-[#1A1615] text-xs font-bold px-2 py-0.5 rounded">
              Đã cập nhật theo {basket.totalRooms} phòng bạn chọn
            </span>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            {basket.reasons.map((reason, rIdx) => (
              <span
                key={rIdx}
                className="bg-white border border-[#E2DDD5] text-[#1A1615] px-3 py-1.5 rounded-lg font-medium flex items-center gap-1.5"
              >
                <span className="text-[#2A694E] font-bold">✓</span> {reason}
              </span>
            ))}
          </div>
        </div>

        {/* Cột Tổng tiền & Nút Đặt giỏ này */}
        <div className="flex flex-col sm:flex-row md:flex-col items-end justify-between md:justify-center gap-3 shrink-0">
          <div className="text-right">
            <span className="text-xs text-[#736B63] block">
              {canBook ? 'Tổng tiền' : 'Tạm tính'} <strong>{basket.totalRooms} phòng đã chọn</strong> ({nights} {nightLabel}):
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-bold font-serif text-[#9E472A]">
                {basket.totalPrice.toLocaleString('vi-VN')}đ
              </span>
            </div>
            {canBook && (
            <span className="text-[11px] text-[#2A694E] font-medium block">
              {basket.childSurchargeTotal ? `Gồm ${basket.childSurchargeTotal.toLocaleString('vi-VN')}đ phụ thu trẻ em` : 'Phụ thu trẻ em 0đ'}
            </span>
            )}
          </div>

          {!canBook && (
            <p className="max-w-xs text-right text-xs text-[#A83232] font-semibold">
              {!inventoryValid
                ? '⚠️ Hết phòng hoặc không đủ phòng trống cho thời gian này.'
                : basket.totalRooms === 0
                ? 'Chọn ít nhất 1 phòng để tiếp tục.'
                : party && basket.totalRooms > party.adults
                ? 'Mỗi phòng cần ít nhất một khách từ 13 tuổi. Hãy giảm số phòng trong giỏ.'
                : 'Giỏ phòng chưa đủ sức chứa hoặc số chỗ cho trẻ em.'}
            </p>
          )}

          <button
            type="button"
            data-booking-action onClick={() => onSelectBasket(basket, dates)}
            disabled={!canBook}
            className="w-full sm:w-auto bg-[#9E472A] hover:bg-[#853C23] text-white font-bold py-3.5 px-8 rounded-xl shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 text-sm cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <span>Tiếp tục với giỏ này ({basket.totalRooms} phòng)</span>
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M14 5l7 7m0 0l-7 7m7-7H3"
              />
            </svg>
          </button>
        </div>
      </div>
    </article>
  );
}
