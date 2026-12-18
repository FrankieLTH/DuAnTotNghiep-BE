import React, { useState, useEffect } from 'react';
import { isAxiosError } from 'axios';
import { getRoomBaskets } from '../../services/dataService';
import type { Basket, BasketStayDates, SearchCriteria } from '../../services/dataService';
import { addDaysBangkok, bangkokDateString } from '../../utils/bangkokDate';
import { bookingParty } from '@shared/guest-booking';
import { RoomBasketCard } from './RoomBasketCard';

interface RoomBasketListProps {
  criteria: SearchCriteria;
  onSort?: (sort: NonNullable<SearchCriteria['sort']>) => void;
  onSelectBasket: (basket: Basket, dates: BasketStayDates) => void;
  onEditSearch: () => void;
  onBrowseAllBranches?: () => void;
  onUseAutomaticRooms?: () => void;
  onSelectRoomDetail?: (roomId: number, basket: Basket, dates: BasketStayDates) => void;
}

type SearchState = 'loading' | 'ready' | 'error' | 'invalid' | 'alternatives';

interface NearbyBasket extends BasketStayDates {
  basket: Basket;
  dayOffset: number;
}

type Suggestions<T> =
  | { status: 'loading' | 'error' }
  | { status: 'done'; results: T[] };

async function nearbyDateBaskets(criteria: SearchCriteria, signal: AbortSignal) {
  const today = bangkokDateString();
  const candidates = [-1, 1, -2, 2].map(dayOffset => ({
    dayOffset,
    checkIn: addDaysBangkok(dayOffset, new Date(criteria.checkIn + 'T12:00:00+07:00')),
    checkOut: addDaysBangkok(dayOffset, new Date(criteria.checkOut + 'T12:00:00+07:00')),
  })).filter(stay => stay.checkIn >= today);

  const checks = await Promise.allSettled(candidates.map(async stay => {
    const results = await loadBaskets({ ...criteria, ...stay, sort: 'default' }, signal);
    const basket = results.find(result => result.apartmentId === criteria.apartmentId);
    return basket && { ...stay, basket };
  }));
  return checks.flatMap(check => check.status === 'fulfilled' && check.value ? [check.value] : [])
    .sort((a, b) => Math.abs(a.dayOffset) - Math.abs(b.dayOffset) || a.basket.totalPrice - b.basket.totalPrice
      || a.dayOffset - b.dayOffset);
}

function bookableBaskets(baskets: Basket[]) {
  return baskets
    .map(basket => ({ ...basket, items: basket.items.filter(item => item.quantity > 0) }))
    .filter(basket => basket.items.length > 0);
}

async function loadBaskets(criteria: SearchCriteria, signal: AbortSignal) {
  try {
    return bookableBaskets(await getRoomBaskets(criteria, signal));
  } catch (error) {
    const transient = isAxiosError(error)
      && (error.code === 'ERR_NETWORK' || (error.response?.status ?? 0) >= 500);
    if (signal.aborted || !transient) throw error;
    return bookableBaskets(await getRoomBaskets(criteria, signal));
  }
}

export const RoomBasketList: React.FC<RoomBasketListProps> = ({
  criteria,
  onSort,
  onSelectBasket,
  onEditSearch,
  onBrowseAllBranches,
  onUseAutomaticRooms,
  onSelectRoomDetail,
}) => {
  const [baskets, setBaskets] = useState<Basket[]>([]);
  const [searchState, setSearchState] = useState<SearchState>('loading');
  const [localSort, setLocalSort] = useState<NonNullable<SearchCriteria['sort']>>('default');
  const sortOption = onSort ? criteria.sort ?? 'default' : localSort;
  const [visibleCount, setVisibleCount] = useState<number>(4);
  const [branches, setBranches] = useState<Suggestions<Basket>>({ status: 'loading' });
  const [nearby, setNearby] = useState<Suggestions<NearbyBasket>>({ status: 'loading' });

  const party = bookingParty(criteria.adults, criteria.children, criteria.childGroups ?? { children0To6: 0, children7To12: 0 });
  const dates = { checkIn: criteria.checkIn, checkOut: criteria.checkOut };

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setSearchState('loading');
    setBaskets([]);
    setBranches({ status: 'loading' });
    setNearby({ status: 'loading' });

    const load = async () => {
      let results: Basket[];
      try {
        results = await loadBaskets({ ...criteria, sort: sortOption }, signal);
      } catch (error) {
        if (!signal.aborted) {
          setSearchState(isAxiosError(error) && error.response?.status === 400 ? 'invalid' : 'error');
        }
        return;
      }
      if (signal.aborted) return;

      setBaskets(results);
      if (results.length > 0 || !criteria.apartmentId) {
        setSearchState('ready');
        return;
      }

      setSearchState('alternatives');
      void loadBaskets({ ...criteria, apartmentId: undefined, sort: 'default' }, signal)
        .then(options => {
          if (signal.aborted) return;
          setBranches({ status: 'done', results: options
            .filter(basket => basket.apartmentId && basket.apartmentId !== criteria.apartmentId)
            .slice(0, 2) });
        })
        .catch(() => { if (!signal.aborted) setBranches({ status: 'error' }); });

      void nearbyDateBaskets(criteria, signal)
        .then(options => { if (!signal.aborted) setNearby({ status: 'done', results: options }); })
        .catch(() => { if (!signal.aborted) setNearby({ status: 'error' }); });
    };
    load();

    return () => controller.abort();
  }, [
    criteria.apartmentId,
    criteria.checkIn,
    criteria.checkOut,
    criteria.stayType,
    criteria.adults,
    criteria.children,
    criteria.rooms,
    criteria.autoRooms,
    criteria.childGroups?.children0To6,
    criteria.childGroups?.children7To12,
    sortOption,
  ]);

  if (searchState === 'loading') {
    return (
      <div className="space-y-6 animate-pulse">
        {[1, 2].map((i) => (
          <div key={i} className="bg-white border border-[#E2DDD5] rounded-2xl p-6 space-y-4">
            <div className="h-6 bg-[#EAE6DE] rounded w-1/3"></div>
            <div className="h-28 bg-[#F5F2EB] rounded-xl"></div>
            <div className="h-28 bg-[#F5F2EB] rounded-xl"></div>
            <div className="h-10 bg-[#EAE6DE] rounded-xl w-1/4 ml-auto"></div>
          </div>
        ))}
      </div>
    );
  }

  const editSearchButton = (
    <button type="button" onClick={onEditSearch} className="rounded-lg border border-[#D0C8BC] bg-white px-4 py-2 text-xs font-semibold text-[#9E472A]">
      Điều chỉnh tìm kiếm
    </button>
  );
  const browseAllButton = criteria.apartmentId && onBrowseAllBranches && (
    <button type="button" onClick={onBrowseAllBranches} className="rounded-lg bg-[#9E472A] px-4 py-2 text-xs font-semibold text-white">
      Xem tất cả chi nhánh
    </button>
  );

  if (searchState === 'error' || searchState === 'invalid') {
    return (
      <div className="flex flex-col gap-3 rounded-xl border border-[#E2DDD5] bg-[#FAF6F0] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <p role="status" className="text-sm font-medium text-[#5C534B]">
          {searchState === 'invalid' ? 'Vui lòng kiểm tra ngày lưu trú và số khách.' : 'Phòng trống chưa được xác nhận cho kỳ ở này.'}
        </p>
        <div className="flex flex-wrap gap-2">
          {editSearchButton}
          {searchState === 'error' && browseAllButton}
        </div>
      </div>
    );
  }

  const showingAlternatives = searchState === 'alternatives';
  const exactSearchEmpty = showingAlternatives || baskets.length === 0;
  const branchResults = branches.status === 'done' ? branches.results : [];
  const nearbyResults = nearby.status === 'done' ? nearby.results : [];
  const showBranchSection = showingAlternatives && (branches.status === 'loading' || branchResults.length > 0);
  const showDatesSection = showingAlternatives && (nearby.status === 'loading' || nearbyResults.length > 0);

  const renderBasket = (basket: Basket, stay: BasketStayDates, dayOffset?: number) => (
    <RoomBasketCard
      key={stay.checkIn + '/' + stay.checkOut + '/' + basket.id}
      initialBasket={basket}
      dates={stay}
      stayType={criteria.stayType}
      dayOffset={dayOffset}
      party={party}
      onSelectBasket={onSelectBasket}
      onSelectRoomDetail={onSelectRoomDetail}
    />
  );

  return (
    <div className="space-y-6">
      {exactSearchEmpty && (
        <div className="space-y-3 rounded-2xl border border-[#E2DDD5] bg-white p-6 text-center shadow-xs">
          <h2 className="font-serif text-lg font-bold text-[#1A1615]">Không có phòng phù hợp</h2>
          <p className="mx-auto max-w-md text-sm text-[#736B63]">
            {criteria.apartmentId
              ? 'Chi nhánh đã chọn hiện chưa có giỏ phòng phù hợp với kỳ lưu trú và số khách của bạn.'
              : 'Các chi nhánh hiện chưa có giỏ phòng phù hợp với kỳ lưu trú và số khách của bạn.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {!showBranchSection && !showDatesSection && editSearchButton}
            {branches.status === 'error' && browseAllButton}
            {!criteria.autoRooms && onUseAutomaticRooms && (
              <button type="button" onClick={onUseAutomaticRooms} className="rounded-lg border border-[#D0C8BC] px-4 py-2 text-xs font-semibold text-[#9E472A]">
                Dùng số phòng đề xuất
              </button>
            )}
          </div>
        </div>
      )}

      {showBranchSection && (
        <section aria-label="Đề xuất ở chi nhánh khác" className="space-y-5">
          <div className="space-y-2">
            <h2 className="font-serif text-xl font-bold text-[#1A1615]">Đề xuất ở chi nhánh khác</h2>
            {branches.status === 'loading'
              ? <p role="status" className="text-sm text-[#736B63]">Đang tìm phòng ở các chi nhánh khác…</p>
              : <p className="text-sm text-[#736B63]">Cùng ngày, khung giờ và số khách bạn đã chọn. Giá dưới đây đã gồm phụ thu trẻ em.</p>}
          </div>
          {branchResults.map(basket => renderBasket(basket, dates))}
        </section>
      )}

      {showDatesSection && (
        <section aria-label="Đề xuất ngày ở khác" className="space-y-5">
          <div className="space-y-2">
            <h2 className="font-serif text-xl font-bold text-[#1A1615]">Đề xuất ngày ở khác</h2>
            {nearby.status === 'loading'
              ? <p role="status" className="text-sm text-[#736B63]">Đang kiểm tra các ngày lân cận tại chi nhánh này…</p>
              : <p className="text-sm text-[#736B63]">Cùng chi nhánh, số đêm, khung giờ và số khách. Giá đã gồm phụ thu trẻ em.</p>}
          </div>
          {nearbyResults.map(({ basket, checkIn, checkOut, dayOffset }) => renderBasket(basket, { checkIn, checkOut }, dayOffset))}
        </section>
      )}

      {baskets.length > 0 && (
      <section aria-label="Kết quả tìm phòng" className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E2DDD5]">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-[#1A1615] uppercase tracking-wider">
            Gợi ý {baskets.length} giỏ phòng tối ưu
          </span>
          <span className="text-xs text-[#736B63]">
            (Đoàn {criteria.adults} người lớn · {criteria.children} trẻ em · {criteria.autoRooms ? 'tự chọn số phòng theo sức chứa' : `${criteria.rooms} phòng`})
          </span>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-[#736B63]">Sắp xếp giỏ:</span>
          <select
            value={sortOption}
            onChange={(e) => (onSort ?? setLocalSort)(e.target.value as NonNullable<SearchCriteria['sort']>)}
            className="bg-white border border-[#E2DDD5] rounded-xl px-3 py-1.5 font-semibold text-[#1A1615] focus:outline-none focus:border-[#9E472A] cursor-pointer"
          >
            <option value="default">Tiết kiệm nhất</option>
            <option value="price_asc">Giá tăng dần</option>
            <option value="price_desc">Giá giảm dần</option>
          </select>
        </div>
      </div>

      <div className="space-y-8">
        {baskets.slice(0, visibleCount).map(basket => renderBasket(basket, dates))}
      </div>

      {/* NÚT XEM THÊM GIỎ NẾU CÒN */}
      {visibleCount < baskets.length && (
        <div className="text-center pt-2">
          <button
            type="button"
            onClick={() => setVisibleCount((prev) => prev + 4)}
            className="bg-white border border-[#D0C8BC] hover:border-[#9E472A] text-[#1A1615] text-xs font-bold px-6 py-2.5 rounded-xl shadow-2xs transition-colors inline-flex items-center gap-2 cursor-pointer"
          >
            <span>Xem thêm {baskets.length - visibleCount} gợi ý giỏ phòng khác</span>
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
            </svg>
          </button>
        </div>
      )}
      </section>
      )}
    </div>
  );
};
