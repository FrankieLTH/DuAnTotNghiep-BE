import { branchName, groupRoomTypes, RoomCover, RoomSummary, typeId, typeName } from '../room-list/RoomCard';
import { useEffect, useState } from 'react';
import { getApartments, getRooms, type ApartmentItem, type RoomItem } from '../../services/dataService';
import { bangkokDateString } from '../../utils/bangkokDate';
import { branchNotice } from '../../utils/branchAvailability';
import { useRoomSlideMotion } from './useRoomSlideMotion';

interface RoomSelectionSectionProps {
  onSelectRoom: (roomId: number) => void;
  onBrowseRooms: () => void;
}

// Highlight one representative room per property on the home page.
const featuredTypeIds = new Set([3, 6, 12, 14, 17]);

export function RoomSelectionSection({ onSelectRoom, onBrowseRooms }: RoomSelectionSectionProps) {
  const [catalog, setCatalog] = useState<{ rooms: RoomItem[]; apartments: ApartmentItem[] } | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [reload, setReload] = useState(0);
  const [selectedBranch, setSelectedBranch] = useState('all');
  const [index, setIndex] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([getRooms(), getApartments()]).then(([rooms, apartments]) => {
      if (active) setCatalog({ rooms: groupRoomTypes(rooms), apartments });
    }).catch(() => { if (active) setLoadError(true); });
    return () => { active = false; };
  }, [reload]);

  const choices = (catalog?.apartments || []).filter(branch => catalog?.rooms.some(room => room.apartment_id === branch.id));
  const branchRooms = (branchId: number) => catalog?.rooms.filter(room => room.apartment_id === branchId) || [];
  const items = selectedBranch === 'all' ? choices.flatMap(branch => {
    const rooms = branchRooms(branch.id);
    const representative = rooms.find(room => featuredTypeIds.has(typeId(room))) || rooms[0];
    return representative ? [representative] : [];
  }) : branchRooms(Number(selectedBranch));
  const currentIndex = Math.min(index, Math.max(0, items.length - 1));
  const room = items[currentIndex];
  const branch = catalog?.apartments.find(item => item.id === room?.apartment_id);
  const today = bangkokDateString();
  const branchStatus = branch && branchNotice(branch, today, today);
  const { track, motion, move, show, reset, pointerHandlers, autoplayHandlers } = useRoomSlideMotion(currentIndex, items.length, setIndex, 2000);
  const slidePositions = items.length > 1 ? [-1, 0, 1] : [0];

  return <section id="room-selection" aria-labelledby="home-room-heading" className="scroll-mt-44 bg-[#f5eee4] py-14 text-brand-earth sm:py-20 md:scroll-mt-28 lg:py-24" {...autoplayHandlers}>
    <div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-12">
      <header className="mb-7 flex flex-wrap items-end justify-between gap-x-8 gap-y-5 sm:mb-9">
        <h2 id="home-room-heading" className="font-serif text-[clamp(2rem,4vw,3.25rem)] font-medium leading-[1.04] tracking-tight">Khám phá phòng nghỉ</h2>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          {choices.length > 0 && <div className="flex items-center gap-2.5">
            <label htmlFor="featured-room-branch" className="text-xs font-semibold text-[#695847]">Chi nhánh</label>
            <select id="featured-room-branch" value={selectedBranch} onChange={event => { reset(); setSelectedBranch(event.target.value); setIndex(0); }}
              className="min-h-10 min-w-36 rounded-full border border-[#cdbdab] bg-transparent px-3 py-1.5 text-sm font-medium text-brand-earth focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#8d4528]">
              <option value="all">Phòng nổi bật</option>
              {choices.map(item => <option key={item.id} value={item.id}>{branchName(item.name)}</option>)}
            </select>
          </div>}
          <button type="button" onClick={onBrowseRooms} className="min-h-10 border-b border-[#8d4528] px-0.5 text-sm font-semibold text-[#8d4528] transition-colors hover:text-brand-earth focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#8d4528]">
            Xem tất cả loại phòng <span aria-hidden="true" className="ml-1">↗</span>
          </button>
        </div>
      </header>

      {loadError && <div role="alert" className="border-t border-[#cdbdab] py-10 text-sm text-[#6b422b]">
        Chưa tải được danh sách phòng. <button type="button" className="ml-2 font-semibold underline" onClick={() => { setLoadError(false); setReload(value => value + 1); }}>Thử lại</button>
      </div>}
      {!catalog && !loadError && <div role="status" className="grid min-h-72 place-items-center bg-[#e9dfd1] text-sm text-[#51473f]">Đang tải phòng nghỉ…</div>}
      {catalog && !room && <p className="border-t border-[#cdbdab] py-10 text-sm text-[#51473f]">Chưa có loại phòng để giới thiệu.</p>}

      {room && <div role="group" aria-label="Phòng đang giới thiệu" aria-roledescription="Trình chiếu" tabIndex={0}
        className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#8d4528]"
        onKeyDown={event => {
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            move(event.key === 'ArrowLeft' ? -1 : 1);
          }
        }}>
        <div className="grid overflow-hidden rounded-2xl border border-[#ded4c6] bg-white lg:grid-cols-[minmax(0,1.78fr)_minmax(0,1fr)]">
          <div className={`relative aspect-[4/3] select-none overflow-hidden bg-[#ded2bf] [touch-action:pan-y_pinch-zoom] sm:aspect-[16/10] lg:aspect-auto lg:min-h-[25rem] ${items.length > 1 ? 'cursor-grab active:cursor-grabbing' : ''}`}
            {...pointerHandlers}>
            <div ref={track} className="absolute inset-0 will-change-transform">
              {slidePositions.map(position => {
                const slideIndex = position !== 0 && motion?.direction === position ? motion.index
                  : (currentIndex + position + items.length) % items.length;
                const slide = items[slideIndex];
                return <div key={`${position}-${slide.id}`} aria-hidden={position !== 0 ? true : undefined}
                  className="pointer-events-none absolute inset-0" style={{ transform: `translateX(${position * 100}%)` }}>
                  <RoomCover images={slide.images} name={typeName(slide)} />
                </div>;
              })}
            </div>
          </div>
          <RoomSummary room={room} notice={branchStatus} onSelect={onSelectRoom} featured />
        </div>
        {items.length > 1 && <div className="mt-4 flex items-center justify-between gap-4 sm:mt-5">
          <div className="flex min-w-0 items-center gap-3 text-xs font-semibold tabular-nums text-[#695847]">
            <span aria-hidden="true">{currentIndex + 1} / {items.length}</span>
            <div className="flex flex-wrap" aria-label="Chọn phòng trong trình chiếu">
              {items.map((item, position) => <button key={item.id} type="button" onClick={() => show(position)}
                aria-label={`Hiện ${typeName(item)}`} aria-current={position === currentIndex ? 'true' : undefined}
                className="group grid h-9 w-7 place-items-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#8d4528] sm:w-9">
                <span aria-hidden="true" className={`h-1.5 w-[80%] rounded-full transition-colors ${position === currentIndex ? 'bg-[#8d4528]' : 'bg-[#c9b7a5] group-hover:bg-[#a06b4f]'}`} />
              </button>)}
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
            <button type="button" onClick={() => move(-1)} aria-label="Phòng trước" className="h-11 w-11 rounded-full border border-[#b9a794] text-xl transition-colors hover:border-[#29372f] hover:bg-[#29372f] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8d4528]">‹</button>
            <button type="button" onClick={() => move(1)} aria-label="Phòng tiếp theo" className="h-11 w-11 rounded-full border border-[#b9a794] text-xl transition-colors hover:border-[#29372f] hover:bg-[#29372f] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8d4528]">›</button>
          </div>
        </div>}
      </div>}
    </div>
  </section>;
}
