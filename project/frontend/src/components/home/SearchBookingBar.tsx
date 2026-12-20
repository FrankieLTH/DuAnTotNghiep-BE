import { PriceNotice } from '../PriceNotice';
import { followingDate, onlineStay } from '../../utils/onlineStay';
import { OvernightOption } from '../room-detail/OvernightOption';
import { SearchDateField } from './SearchDateField';
import '../ui/date-input.css';
import React, { useState, useEffect, useRef } from 'react';
import { bookingParty, groupChildAges } from '@shared/guest-booking';
import { getApartments, getRoomBaskets, ApartmentItem, SearchParams } from '../../services/dataService';
import { ChildGroupFields } from '../room-list/ChildGroupFields';
import { bangkokDateString, addDaysBangkok } from '../../utils/bangkokDate';
import { branchNotice } from '../../utils/branchAvailability';

interface SearchBookingBarProps {
  deferSuggestions?: boolean;
  initialParams?: Partial<SearchParams>;
  onSearch?: (params: SearchParams) => void;
  className?: string;
}

export const SearchBookingBar: React.FC<SearchBookingBarProps> = ({
  deferSuggestions = false,
  initialParams,
  onSearch,
  className = '',
}) => {
  const [apartments, setApartments] = useState<ApartmentItem[]>([]);
  useEffect(() => {
    let active = true;
    getApartments().then(rows => { if (active) setApartments(rows); }).catch(() => {});
    return () => { active = false; };
  }, []);

  const todayStr = bangkokDateString();
  const defaultCheckOutStr = addDaysBangkok(2);

  // States
  const [branchId, setBranchId] = useState<number>(
    initialParams?.branchId ?? 0
  );
  const [checkIn, setCheckIn] = useState<string>(initialParams?.checkIn || todayStr);
  const [checkOut, setCheckOut] = useState<string>(
    (onlineStay(initialParams?.stayType) === 'overnight' ? followingDate(initialParams?.checkIn || todayStr) : initialParams?.checkOut) || defaultCheckOutStr
  );
  const selectedBranch = apartments.find(apartment => apartment.id === branchId);
  const selectedBranchNotice = selectedBranch && branchNotice(selectedBranch, checkIn, checkOut);
  const [adults, setAdults] = useState<number>(initialParams?.adults ?? 2);
  const [children, setChildren] = useState<number>(initialParams?.children ?? 0);
  const [stayType, setStayType] = useState(() => onlineStay(initialParams?.stayType));
  const overnight = stayType === 'overnight';
  const previousDeparture = useRef(checkOut);
  const [childGroups, setChildGroups] = useState(() => initialParams?.childGroups || groupChildAges(initialParams?.childrenAges || []));
  const [manualRooms, setManualRooms] = useState<number | null>(initialParams?.autoRooms === false ? initialParams.rooms ?? 1 : null);
  const [suggestionsEnabled, setSuggestionsEnabled] = useState(!deferSuggestions);
  const [suggestion, setSuggestion] = useState<number | null | undefined>(undefined);
  const rooms = manualRooms ?? suggestion ?? 1;
  const { children0To6, children7To12 } = childGroups;
  const datesValid = !!checkIn && !!checkOut && checkIn >= todayStr
    && checkOut > checkIn && (!overnight || checkOut === followingDate(checkIn));
  const groupsValid = !!bookingParty(adults, children, childGroups);

  useEffect(() => {
    setSuggestion(undefined);
    if (!suggestionsEnabled || !datesValid || !groupsValid || manualRooms !== null) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      getRoomBaskets({
        apartmentId: branchId || undefined, checkIn, checkOut, stayType, adults, children,
        childGroups: { children0To6, children7To12 }, rooms: 1, autoRooms: true,
      }, controller.signal).then(baskets => {
        if (!controller.signal.aborted) setSuggestion(baskets[0]?.totalRooms ?? null);
      }).catch(() => {
        if (!controller.signal.aborted) setSuggestion(null);
      });
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [suggestionsEnabled, branchId, checkIn, checkOut, stayType, adults, children, children0To6, children7To12, datesValid, groupsValid, manualRooms]);

  // UI States
  const [showGuestDropdown, setShowGuestDropdown] = useState<boolean>(false);
  const [showBranchDropdown, setShowBranchDropdown] = useState<boolean>(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const dropdownRef = useRef<HTMLDivElement>(null);
  const branchDropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdowns on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowGuestDropdown(false);
      }
      if (branchDropdownRef.current && !branchDropdownRef.current.contains(event.target as Node)) {
        setShowBranchDropdown(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Calculate nights
  const dIn = new Date(checkIn);
  const dOut = new Date(checkOut);
  const diffTime = dOut.getTime() - dIn.getTime();
  const calculatedNights = Math.max(0, Math.ceil(diffTime / (1000 * 60 * 60 * 24)));

  const handleChildrenChange = (newCount: number) => {
    setChildren(newCount);
    if (newCount === 0) setChildGroups({ children0To6: 0, children7To12: 0 });
    setValidationError(null);
  };

  const validateGuests = () => {
    if (!groupsValid) {
      setValidationError('Cần ít nhất 1 khách từ 13 tuổi; tổng hai nhóm tuổi phải bằng số trẻ em đã nhập.');
      return false;
    }
    if (manualRooms !== null && (manualRooms < 1 || manualRooms > adults)) {
      setValidationError('Mỗi phòng cần ít nhất một khách từ 13 tuổi.');
      return false;
    }
    setValidationError(null);
    return true;
  };

  const handleSearchSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!datesValid) {
      setValidationError('Vui lòng chọn ngày nhận và trả phòng hợp lệ.');
      return;
    }
    if (!validateGuests()) return;
    onSearch?.({ branchId, checkIn, checkOut, stayType, adults, children, childGroups, childrenAges: [], rooms, autoRooms: manualRooms === null, sort: initialParams?.sort });
    setShowGuestDropdown(false);
  };

  return (
    <div className={`w-full max-w-5xl mx-auto ${className}`}>
      {/* Alert Banner */}
      {validationError && !showGuestDropdown && (
        <div className="mb-3 px-4 py-2.5 bg-[#FDF2F2] border border-[#F3CECE] text-[#A83232] text-xs rounded-xl flex items-center justify-between shadow-xs">
          <span className="font-medium">{validationError}</span>
          <button
            type="button"
            onClick={() => setValidationError(null)}
            className="text-[#A83232] hover:opacity-75 font-bold ml-2 text-sm"
          >
            ✕
          </button>
        </div>
      )}

      {/* Main Search Bar Form - THIẾT KẾ SẠCH SẼ, TUYỆT ĐỐI KHÔNG DÙNG ICON EMOJI */}
      <form
        onSubmit={handleSearchSubmit}
        className="bg-white rounded-2xl shadow-xl border border-[#E8E2D8] p-2 sm:p-2.5 flex flex-col lg:flex-row items-stretch lg:items-center gap-1.5 transition-shadow font-sans relative z-30"
      >
        {/* CỘT 1: CƠ SỞ LƯU TRÚ (CHI NHÁNH) */}
        <div className="flex-1 px-4 py-2 rounded-xl hover:bg-[#FAF6F0] transition-colors border-b lg:border-b-0 lg:border-r border-[#EFE8DD] relative" ref={branchDropdownRef}>
          <button
            type="button"
            onClick={() => {
              setShowBranchDropdown(!showBranchDropdown);
              setShowGuestDropdown(false);
            }}
            className="w-full text-left focus:outline-none cursor-pointer"
          >
            <span className="block text-[10px] font-bold uppercase tracking-wider text-[#73665C] mb-0.5">
              Cơ sở lưu trú
            </span>
            <div className="flex items-center justify-between">
              <span className="text-xs sm:text-sm font-semibold text-[#241C18] truncate">
                {branchId === 0
                  ? 'Tất cả cơ sở (Vũng Tàu)'
                  : (selectedBranch?.name ?? 'Chọn cơ sở')}
              </span>
              <span className="text-xs text-[#73665C] ml-1">▾</span>
            </div>
            {selectedBranchNotice && <span className="block text-[11px] font-semibold text-[#8C5228] mt-1">{selectedBranchNotice}</span>}
          </button>

          {/* Popover chọn chi nhánh đồng bộ với Khách & Phòng */}
          {showBranchDropdown && (
            <div className="absolute left-0 top-full mt-2 w-80 sm:w-96 bg-white rounded-2xl shadow-2xl border border-[#E8E2D8] p-5 z-50 text-xs space-y-2 animate-in fade-in duration-150">
              <div className="flex items-center justify-between border-b border-[#EBE6DE] pb-3">
                <span className="font-bold text-[#241C18] text-sm">Chọn cơ sở lưu trú</span>
                <span className="text-[11px] text-[#73665C]">Tiêu chuẩn Đồi Bông Gòn</span>
              </div>

              <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                {/* Lựa chọn Tất cả cơ sở */}
                <button
                  type="button"
                  onClick={() => {
                    setBranchId(0);
                    setValidationError(null);
                    setShowBranchDropdown(false);
                  }}
                  className={`w-full text-left px-3 py-2.5 rounded-xl transition-all cursor-pointer flex items-center justify-between border ${
                    branchId === 0
                      ? 'bg-[#FAF6F0] border-[#C4572E] text-[#241C18] shadow-2xs'
                      : 'border-transparent hover:bg-[#FAF6F0] hover:border-[#E8E2D8] text-[#241C18]'
                  }`}
                >
                  <div>
                    <span className="font-bold text-xs block">Tất cả cơ sở (Vũng Tàu)</span>
                    {apartments.length > 0 && <span className="text-[11px] text-[#73665C] block mt-0.5">Hệ thống {apartments.length} cơ sở tại Vũng Tàu</span>}
                  </div>
                  {branchId === 0 && <span className="text-[#C4572E] font-bold text-xs">✓ Đang chọn</span>}
                </button>

                {/* Danh sách từng cơ sở */}
                {apartments.map((apt) => {
                  const isActive = apt.id === branchId;
                  const notice = branchNotice(apt, checkIn, checkOut);
                  return (
                    <button
                      key={apt.id}
                      type="button"
                      onClick={() => {
                        setBranchId(apt.id);
                        setValidationError(null);
                        setShowBranchDropdown(false);
                      }}
                      className={`w-full text-left px-3 py-2.5 rounded-xl transition-all cursor-pointer flex items-center justify-between border ${
                        isActive
                          ? 'bg-[#FAF6F0] border-[#C4572E] text-[#241C18] shadow-2xs'
                          : 'border-transparent hover:bg-[#FAF6F0] hover:border-[#E8E2D8] text-[#241C18]'
                      }`}
                    >
                      <div className="min-w-0 pr-2">
                        <span className="font-bold text-xs block truncate">{apt.name}</span>
                        <span className="text-[11px] text-[#73665C] block truncate mt-0.5">{apt.address}</span>
                        {notice && <span className="block text-[11px] font-semibold text-[#8C5228] mt-1">{notice}</span>}
                      </div>
                      {isActive && <span className="text-[#C4572E] font-bold text-xs shrink-0">✓ Đang chọn</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="min-w-0 w-full lg:w-auto">
          <div className="grid grid-cols-2">
            <SearchDateField
              label="Nhận phòng"
              min={todayStr}
              value={checkIn}
              onChange={date => {
                setCheckIn(date);
                if (overnight || (date && checkOut <= date)) setCheckOut(followingDate(date));
                setValidationError(null);
              }}
            />
            <SearchDateField
              label="Trả phòng"
              min={followingDate(checkIn || todayStr)}
              value={checkOut}
              align="right"
              locked={overnight}
              note={calculatedNights > 0 ? calculatedNights + ' đêm' : undefined}
              onChange={date => { setCheckOut(date); setValidationError(null); }}
            />
          </div>
          <div className="px-4 pb-1.5 pt-1 text-left">
            <OvernightOption checked={overnight} onChange={checked => {
              if (checked) previousDeparture.current = checkOut;
              setStayType(checked ? 'overnight' : 'fullday');
              setCheckOut(!checked && previousDeparture.current > checkIn ? previousDeparture.current : followingDate(checkIn));
              setValidationError(null);
            }} />
          </div>
        </div>

        {/* CỘT 4: KHÁCH & PHÒNG */}
        <div className="w-full lg:w-64 px-4 py-2 rounded-xl hover:bg-[#FAF6F0] transition-colors relative" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => { setSuggestionsEnabled(true); setShowGuestDropdown(!showGuestDropdown); setShowBranchDropdown(false); }}
            className="w-full text-left focus:outline-none cursor-pointer"
          >
            <span className="block text-[10px] font-bold uppercase tracking-wider text-[#73665C] mb-0.5">
              Khách &amp; Phòng
            </span>
            <div className="flex items-center justify-between">
              <span className="text-xs sm:text-sm font-semibold text-[#241C18] truncate">
                {adults} lớn{children > 0 ? `, ${children} trẻ` : ''} • {manualRooms !== null || suggestion ? `${rooms} phòng` : 'Tự đề xuất'}
              </span>
              <span className="text-xs text-[#73665C] ml-1">▾</span>
            </div>
          </button>

          {/* Popover chọn khách & số phòng */}
          {showGuestDropdown && (
            <div className="absolute left-0 lg:left-auto lg:right-0 top-full mt-2 w-80 sm:w-96 bg-white rounded-2xl shadow-2xl border border-[#E8E2D8] p-5 z-50 text-xs space-y-4 animate-in fade-in duration-150">
              <div className="flex items-center justify-between border-b border-[#EBE6DE] pb-3">
                <span className="font-bold text-[#241C18] text-sm">Số lượng khách &amp; phòng</span>
                <span className="text-[11px] text-[#73665C]">Tiêu chuẩn Đồi Bông Gòn</span>
              </div>

              {/* Người lớn */}
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-bold text-[#241C18] text-sm block">Người lớn</span>
                  <span className="text-[11px] text-[#73665C]">Từ 13 tuổi trở lên (Tối thiểu 1)</span>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label="Giảm số khách từ 13 tuổi"
                    onClick={() => setAdults(adults - 1)}
                    disabled={adults <= 1}
                    className="w-8 h-8 rounded-full border border-[#D0C8BC] flex items-center justify-center font-bold text-[#241C18] hover:bg-[#FAF6F0] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                  >
                    –
                  </button>
                  <span className="w-5 text-center font-bold text-sm text-[#241C18]">{adults}</span>
                  <button
                    type="button"
                    aria-label="Tăng số khách từ 13 tuổi"
                    onClick={() => setAdults(adults + 1)}
                    disabled={adults >= 30}
                    className="w-8 h-8 rounded-full border border-[#D0C8BC] flex items-center justify-center font-bold text-[#241C18] hover:bg-[#FAF6F0] cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Trẻ em */}
              <div className="space-y-3 pt-3 border-t border-[#EBE6DE]">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-bold text-[#241C18] text-sm block">Trẻ em (0–12 tuổi)</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      aria-label="Giảm số trẻ em"
                      onClick={() => handleChildrenChange(children - 1)}
                      disabled={children <= 0}
                      className="w-8 h-8 rounded-full border border-[#D0C8BC] flex items-center justify-center font-bold text-[#241C18] hover:bg-[#FAF6F0] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                    >
                      –
                    </button>
                    <span className="w-5 text-center font-bold text-sm text-[#241C18]">{children}</span>
                    <button
                      type="button"
                      aria-label="Tăng số trẻ em"
                      onClick={() => handleChildrenChange(children + 1)}
                      disabled={children >= 30}
                      className="w-8 h-8 rounded-full border border-[#D0C8BC] flex items-center justify-center font-bold text-[#241C18] hover:bg-[#FAF6F0] cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>

                {children > 0 && (
                  <>
                    <ChildGroupFields total={children} groups={childGroups} onChange={setChildGroups} />
                    <p className="text-[11px] text-[#73665C]">Cứ 2 khách từ 13 tuổi được miễn phụ thu cho 1 trẻ 0–6 tuổi. Trẻ còn lại tính 50% đơn giá phụ thu của phòng.</p>
                  </>
                )}
              </div>

              {/* Số phòng */}
              <div className="flex items-center justify-between pt-3 border-t border-[#EBE6DE]">
                <div>
                  <span className="font-bold text-[#241C18] text-sm block">Số phòng</span>
                  <span className="text-[11px] text-[#73665C]">{manualRooms === null ? (suggestion ? 'Gợi ý theo tổng giá và phòng trống' : 'Tự đề xuất khi tìm phòng') : 'Đang chọn số phòng thủ công'}</span>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label="Giảm số phòng"
                    onClick={() => setManualRooms(rooms - 1)}
                    disabled={rooms <= 1}
                    className="w-8 h-8 rounded-full border border-[#D0C8BC] flex items-center justify-center font-bold text-[#241C18] hover:bg-[#FAF6F0] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                  >
                    –
                  </button>
                  <span className="w-5 text-center font-bold text-sm text-[#241C18]">{manualRooms !== null || suggestion ? rooms : "–"}</span>
                  <button
                    type="button"
                    aria-label="Tăng số phòng"
                    onClick={() => setManualRooms(rooms + 1)}
                    disabled={rooms >= adults}
                    className="w-8 h-8 rounded-full border border-[#D0C8BC] flex items-center justify-center font-bold text-[#241C18] hover:bg-[#FAF6F0] cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              {manualRooms !== null && <button type="button" onClick={() => setManualRooms(null)} className="text-xs font-semibold text-[#9E472A] underline">Dùng đề xuất tự động</button>}

              {validationError && <p role="alert" className="text-xs text-[#A83232]">{validationError}</p>}
              {/* Áp dụng */}
              <div className="pt-3 border-t border-[#EBE6DE] flex items-center justify-between">
                <span className="text-[11px] text-[#73665C]">
                  Tổng <strong>{adults + children} người</strong>
                </span>
                <button
                  type="button"
                  onClick={() => { if (validateGuests()) setShowGuestDropdown(false); }}
                  className="bg-[#C4572E] text-white px-4 py-1.5 rounded-lg font-bold text-xs hover:bg-[#b04a24] transition-colors cursor-pointer"
                >
                  Xác nhận
                </button>
              </div>
            </div>
          )}
        </div>

        {/* NÚT TÌM PHÒNG CAM GẠCH NỔI BẬT */}
        <div className="p-1 shrink-0">
          <button
            type="submit"
            className="w-full lg:w-auto bg-[#C4572E] hover:bg-[#b04a24] text-white px-7 py-3 rounded-xl font-semibold text-xs uppercase tracking-wider transition-all transform active:scale-95 flex items-center justify-center gap-2 cursor-pointer shadow-sm"
          >
            <span>Tìm phòng</span>
            <span>→</span>
          </button>
        </div>
      </form>
      <PriceNotice start={checkIn} end={checkOut} branch={branchId} showToday/>
    </div>
  );
};
