import { useEffect, useRef, useState } from 'react';
import { SearchBookingBar } from '../components/home/SearchBookingBar';
import { PromoVoucherSection } from '../components/home/PromoVoucherSection';
import { CustomerReviews } from '../components/room-list/CustomerReviews';
import { BranchGallery } from '../components/room-list/BranchGallery';
import { groupRoomTypes, RoomCard } from '../components/room-list/RoomCard';
import { getApartments, getRooms, type ApartmentItem, type RoomItem, type SearchParams } from '../services/dataService';

interface RoomListPageProps {
  searchParams?: SearchParams;
  onGoHome: () => void;
  onSelectRoomDetail: (id: number) => void;
  onSearch: (params: SearchParams) => void;
  onResumeSearch: () => void;
  onViewVouchers: () => void;
}

const pageSize = 6;

export function RoomListPage({ searchParams, onGoHome, onSelectRoomDetail, onSearch, onResumeSearch, onViewVouchers }: RoomListPageProps) {
  const [catalog, setCatalog] = useState<{ branches: ApartmentItem[]; rooms: RoomItem[] }>();
  const [error, setError] = useState(false);
  const [page, setPage] = useState(1);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let active = true;
    Promise.all([getApartments(), getRooms()]).then(([branches, rooms]) => {
      if (active) setCatalog({ branches, rooms: rooms.filter(room => room.status !== 'inactive') });
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, []);

  const [branchId, setBranchId] = useState(0);
  function selectBranch(id: number) {
    setBranchId(id);
    setPage(1);
  }
  const rooms = catalog?.rooms ?? [];
  const types = groupRoomTypes(branchId ? rooms.filter(room => room.apartment_id === branchId) : rooms);
  const pages = Math.ceil(types.length / pageSize);
  function goTo(next: number) {
    setPage(next);
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start' });
  }

  return (
    <div className="min-h-screen bg-[#faf6f0] pb-20 text-[#29372f]">
      <main className="mx-auto max-w-7xl space-y-8 px-5 pt-6 sm:px-8 lg:px-12">
        <div>
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="text-sm text-[#64594f]">
              <button className="cursor-pointer hover:underline" onClick={onGoHome}>Trang chủ</button>
              <span className="mx-2">/</span>Phòng nghỉ
            </div>
            {sessionStorage.getItem('lastRoomSearch') && <button type="button" onClick={onResumeSearch}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-[#29372f] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#914627]"
              title="Mở lại lần tìm phòng gần nhất">
              <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 8h18l-1 13H4L3 8Zm5 2V6a4 4 0 0 1 8 0v4M8 17v-4m8 4v-2H8"/>
              </svg>
              Giỏ phòng
            </button>}
          </div>
          <SearchBookingBar deferSuggestions initialParams={searchParams} onSearch={onSearch} />
        </div>
        {catalog && <BranchGallery branches={catalog.branches} rooms={catalog.rooms} selected={branchId} onSelect={selectBranch} />}
        <section aria-labelledby="room-list-title">
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-3">
            <h1 id="room-list-title" ref={heading} tabIndex={-1} className="scroll-mt-56 font-serif text-[1.65rem] font-medium tracking-tight outline-none sm:text-4xl md:scroll-mt-32">Danh sách phòng</h1>
            {catalog && <span className="text-xs text-[#64594f] sm:text-sm" aria-live="polite">{types.length} loại phòng{pages > 1 && ' · Trang ' + page + '/' + pages}</span>}
          </div>
          {error ? <p role="alert">Chưa tải được danh sách phòng. Vui lòng tải lại trang.</p>
            : !catalog ? <p role="status">Đang tải phòng nghỉ…</p>
            : !types.length && <p>Chưa có loại phòng để hiển thị.</p>}
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {types.slice((page - 1) * pageSize, page * pageSize).map(room =>
              <RoomCard key={room.id} room={room} onSelect={onSelectRoomDetail} />)}
          </div>
          {pages > 1 && <nav aria-label="Phân trang danh sách phòng" className="mt-8 flex flex-wrap justify-center gap-2">
            <button className="catalog-control" disabled={page === 1} onClick={() => goTo(page - 1)} aria-label="Trang trước">‹</button>
            {Array.from({ length: pages }, (_, i) => <button key={i} className="catalog-control"
              aria-current={page === i + 1 ? 'page' : undefined} onClick={() => goTo(i + 1)}>{i + 1}</button>)}
            <button className="catalog-control" disabled={page === pages} onClick={() => goTo(page + 1)} aria-label="Trang sau">›</button>
          </nav>}
        </section>
      </main>
      <PromoVoucherSection onViewVouchers={onViewVouchers} />

      {/* 7. 3 Khối Lợi Ích & Cam Kết */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="bg-white rounded-2xl p-6 border border-[#E8E2D8] flex items-start gap-4 shadow-xs">
            <div>
              <h4 className="font-serif font-bold text-sm text-[#241C18] mb-1">
                Check-in Tự Động 24/7
              </h4>
              <p className="text-xs text-[#73665C] leading-relaxed">
                Nhận mã PIN cửa độc quyền qua SMS/Zalo. Riêng tư tuyệt đối, không chờ đợi lễ tân.
              </p>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-6 border border-[#E8E2D8] flex items-start gap-4 shadow-xs">
            <div>
              <h4 className="font-serif font-bold text-sm text-[#241C18] mb-1">
                Minh Bạch &amp; Không Phụ Phí
              </h4>
              <p className="text-xs text-[#73665C] leading-relaxed">
                Đã gồm tiện nghi bếp BBQ và trà hoa thảo mộc. Tuyệt đối không phát sinh phí ẩn.
              </p>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-6 border border-[#E8E2D8] flex items-start gap-4 shadow-xs">
            <div>
              <h4 className="font-serif font-bold text-sm text-[#241C18] mb-1">
                Đổi Lịch Trình Linh Hoạt
              </h4>
              <p className="text-xs text-[#73665C] leading-relaxed">
                Hỗ trợ bảo lưu, đổi ngày miễn phí trước 5 ngày check-in. Hỗ trợ khách hàng 24/7.
              </p>
            </div>
          </div>
        </div>
      </div>
      {catalog && <CustomerReviews branches={catalog.branches} branchId={branchId} onBranch={selectBranch} />}
    </div>
  );
}
