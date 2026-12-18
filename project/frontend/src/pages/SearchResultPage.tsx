import React, { useState, useEffect, useRef } from 'react';
import { SearchBookingBar } from '../components/home/SearchBookingBar';
import { useRealtimeSync } from '../hooks/useRealtimeSync';
import { bangkokDateString, addDaysBangkok } from '../utils/bangkokDate';
import { branchNotice } from '../utils/branchAvailability';
import {
  getApartments, ApartmentItem,
  SearchParams,
  BookingDraft,
  BasketStayDates,
} from '../services/dataService';
import { groupChildAges } from '@shared/guest-booking';
import { bookingDraftFromBasket } from '../services/basketDraft';
import { RoomBasketList } from '../components/room-list/RoomBasketList';
import type { Basket } from '@shared/index';

interface SearchResultPageProps {
  searchParams?: SearchParams;
  onGoHome: () => void;
  onGoRoomList: () => void;
  onSelectRoomType: (draft: BookingDraft) => void;
  onSelectRoomDetail?: (roomId: number, sourceBasket?: Basket, selectedSearch?: SearchParams) => void;
  onSearchAgain?: (params: SearchParams) => void;
  onSort?: (sort: NonNullable<SearchParams['sort']>, criteria: SearchParams) => void;
}

export const SearchResultPage: React.FC<SearchResultPageProps> = ({
  searchParams,
  onGoRoomList,
  onSelectRoomType,
  onSelectRoomDetail,
  onSearchAgain,
  onSort,
}) => {
  const currentParams: SearchParams = searchParams || {
    branchId: 0,
    checkIn: bangkokDateString(),
    checkOut: addDaysBangkok(2),
    adults: 2,
    children: 0,
    childrenAges: [],
    rooms: 1,
  };

  const [syncKey, setSyncKey] = useState(0);
  useRealtimeSync({
    eventTypes: ['availability.changed', 'catalog.changed'],
    onRefresh: () => setSyncKey(previous => previous + 1),
  });

  const [branches, setBranches] = useState<ApartmentItem[]>([]);
  const searchForm = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let active = true;
    getApartments()
      .then(apartments => {
        if (active) setBranches(apartments);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [syncKey]);
  const displayedBranches = branches.filter((branch) => {
    if (!currentParams.branchId || currentParams.branchId === 0) {
      return true;
    }
    return branch.id === currentParams.branchId;
  });
  const unavailableBranches = displayedBranches.flatMap(branch => {
    const notice = branchNotice(branch, currentParams.checkIn, currentParams.checkOut);
    return notice ? [{ id: branch.id, name: branch.name, notice }] : [];
  });

  const handleSelectBasket = (basket: Basket, dates: BasketStayDates) => {
    const branch = branches.find(item => item.id === basket.apartmentId);
    const draft = bookingDraftFromBasket(basket, { ...currentParams, ...dates }, {
      id: basket.apartmentId ?? currentParams.branchId,
      name: branch?.name ?? basket.apartmentName ?? '',
      address: branch?.address ?? '',
    });
    if (draft) onSelectRoomType(draft);
  };

  return (
    <div className="bg-[#FAF6F0] min-h-screen pb-20 font-sans text-[#241C18]">
      {/* 1. Header Banner nền tối với Tiêu đề và Search Bar nổi (Y hệt ảnh 1) */}
      <div className="relative z-30 bg-[#1A1513] text-white pt-10 pb-20 px-4 sm:px-6 lg:px-8">
        {/* Nền ảnh bờ biển đêm mộc mạc với lớp phủ gradient */}
        <div className="absolute inset-0 z-0 opacity-25 overflow-hidden">
          <img
            src="https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=2000&q=80"
            alt="Đồi Bông Gòn Biển Đêm"
            className="w-full h-full object-cover filter brightness-75"
          />
        </div>
        <div className="absolute inset-0 bg-gradient-to-b from-[#191412]/80 via-[#191412]/90 to-[#191412] pointer-events-none" />

        <div className="relative z-10 max-w-7xl mx-auto text-center space-y-3 mb-6">
          <h1 className="font-serif font-bold text-3xl sm:text-4xl md:text-5xl text-white tracking-wide">
            Danh Sách Phòng &amp; Căn Hộ
          </h1>
        </div>

        {/* Floating Search Bar - Đặt z-40 để popover không bị che bởi phần bên dưới */}
        <div ref={searchForm} tabIndex={-1} role="region" aria-label="Tiêu chí tìm phòng" className="relative z-40 max-w-6xl mx-auto -mb-12">
          <SearchBookingBar
            key={JSON.stringify({ ...searchParams, sort: undefined })}
            initialParams={currentParams}
            onSearch={(newP) => {
              if (onSearchAgain) {
                onSearchAgain(newP);
              }
            }}
          />
        </div>
      </div>

      {/* 2. Thanh Sub-header tối giản, tiện ích trực quan */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-20 pb-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E8E2D8]">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#73665C]">
            <span className="w-2 h-2 rounded-full bg-[#C4572E]"></span>
            <span>Các cơ sở lưu trú</span>
            {displayedBranches.length > 0 && (
              <>
                <span>•</span>
                <span className="text-[#C4572E] font-bold">{displayedBranches.length - unavailableBranches.length} cơ sở nhận đặt trong kỳ này</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 text-[11px] font-medium text-[#73665C]">
            <span className="bg-[#FAF6F0] border border-[#E8E2D8] px-2.5 py-1 rounded-lg">Smart PIN 24/7</span>
            <span className="bg-[#FAF6F0] border border-[#E8E2D8] px-2.5 py-1 rounded-lg">Chọn phòng theo ngày</span>
          </div>
        </div>
      </div>

      {/* CÔNG TẮC CHẾ ĐỘ HIỂN THỊ: THEO GIỎ PHÒNG (MẶC ĐỊNH) HOẶC XEM TỪNG LOẠI PHÒNG */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pb-10">
        {unavailableBranches.length > 0 && <section aria-label="Tình trạng chi nhánh" className="mb-5 rounded-xl border border-[#ECD9C6] bg-[#FBF3E8] p-4 text-sm text-[#6B3A20]">
          <ul className="space-y-1">{unavailableBranches.map(branch => <li key={branch.id}><strong>{branch.name}</strong> · {branch.notice}</li>)}</ul>
        </section>}
        <RoomBasketList
          key={syncKey}
          criteria={{
            apartmentId: currentParams.branchId > 0 ? currentParams.branchId : undefined,
            checkIn: currentParams.checkIn,
            checkOut: currentParams.checkOut,
            stayType: currentParams.stayType || 'fullday',
            adults: currentParams.adults,
            children: currentParams.children,
            rooms: currentParams.rooms,
            autoRooms: currentParams.autoRooms ?? true,
            sort: currentParams.sort,
            childGroups: currentParams.childGroups ?? groupChildAges(currentParams.childrenAges),
          }}
          onSelectBasket={handleSelectBasket}
          onSort={onSort && (sort => onSort(sort, currentParams))}
          onEditSearch={() => searchForm.current?.focus()}
          onBrowseAllBranches={() => onSearchAgain?.({ ...currentParams, branchId: 0 })}
          onUseAutomaticRooms={() => onSearchAgain?.({ ...currentParams, autoRooms: true })}
          onSelectRoomDetail={onSelectRoomDetail && ((roomId, basket, dates) => onSelectRoomDetail(roomId, basket, {
            ...currentParams,
            ...dates,
            branchId: basket.apartmentId ?? currentParams.branchId,
          }))}
        />
      </div>

      {/* 4. Banner Voucher Sang Trọng Ở Cuối Trang (Y hệt ảnh 1) */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 mt-14">
        <div className="relative rounded-2xl overflow-hidden shadow-lg border border-[#3E2B20] bg-[#241812] text-white p-6 sm:p-8 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl text-center md:text-left">
            <span className="text-[10px] uppercase font-mono tracking-widest text-[#F4BE9B] block">
              ƯU ĐÃI ĐẶT PHÒNG TRỰC TIẾP
            </span>
            <h3 className="font-serif font-bold text-2xl sm:text-3xl text-white">
              Giảm 15% khi đặt từ 2 đêm
            </h3>
            <p className="text-xs text-white/80 leading-relaxed font-light">
              Áp dụng tự động cho mọi hạng phòng và chi nhánh khi đặt trực tiếp trên website hoặc Hotline.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-3 shrink-0">
            <div className="bg-white/10 backdrop-blur-xs px-4 py-2 rounded-xl border border-white/20 text-center">
              <span className="text-[9px] uppercase tracking-wider text-[#F4BE9B] block font-mono">
                MÃ ƯU ĐÃI CHÍNH THỨC
              </span>
              <span className="font-mono font-bold text-base text-white tracking-widest">
                BONGGON15
              </span>
            </div>

            <button
              onClick={() => onGoRoomList()}
              className="w-full sm:w-auto bg-[#C4572E] hover:bg-[#b04a24] text-white px-5 py-3 rounded-xl text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer shadow-md flex items-center justify-center gap-2"
            >
              <span>Áp dụng mã &amp; Giữ phòng</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
