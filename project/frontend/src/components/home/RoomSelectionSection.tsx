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
const priceFormatter = new Intl.NumberFormat('vi-VN');
const branchName = (name: string) => name.replace(/^Đồi Bông Gòn\s*-\s*CN\d+\s*:\s*/i, '');
const typeId = (room: RoomItem) => room.room_type_parent_id || room.room_type_id;
const typeName = (room: RoomItem) => room.room_type_parent_name || room.room_type_name;
const listedPrice = (room: RoomItem) => Number(room.base_type_price ?? room.base_price);

function groupRoomTypes(rooms: RoomItem[]) {
  const groups = new Map<string, RoomItem>();
  const ordered = rooms.filter(room => room.status !== 'inactive').sort((a, b) =>
    Number(b.status === 'available') - Number(a.status === 'available') || listedPrice(a) - listedPrice(b) || a.id - b.id);
  for (const room of ordered) {
    const key = `${room.apartment_id}:${typeId(room)}`;
    if (!groups.has(key)) groups.set(key, room);
  }
  return [...groups.values()].sort((a, b) => a.apartment_id - b.apartment_id || typeId(a) - typeId(b));
}

function RoomCover({ images, name }: { images: string[]; name: string }) {
  const [failed, setFailed] = useState<string[]>([]);
  const cover = images.find(url => url && !failed.includes(url));
  return <>
    {cover ? <img key={cover} src={cover} alt={`Ảnh minh họa ${name}`} loading="lazy" decoding="async" draggable={false}
      className="absolute inset-0 h-full w-full object-cover" onError={() => setFailed(previous => [...previous, cover])} />
      : <p className="absolute inset-0 grid place-items-center font-serif text-xl text-[#51473f]">Chưa có ảnh phòng</p>}
    {cover && <span className="absolute bottom-3 left-3 rounded bg-[#241c18]/85 px-2.5 py-1 text-[11px] text-white sm:bottom-5 sm:left-5">Ảnh minh họa</span>}
  </>;
}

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
  const roomArea = room ? Number.parseFloat(room.area) : 0;
  const { track, motion, move, show, reset, pointerHandlers, autoplayHandlers } = useRoomSlideMotion(currentIndex, items.length, setIndex, 2000);
  const slidePositions = items.length > 1 ? [-1, 0, 1] : [0];

  return <section id="room-selection" aria-labelledby="home-room-heading" className="scroll-mt-44 bg-[#f5eee4] py-14 text-brand-earth sm:py-20 md:scroll-mt-28 lg:py-24" {...autoplayHandlers}>
    <div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-12">
      <header className="mb-7 flex flex-wrap items-end justify-between gap-x-8 gap-y-5 sm:mb-9">
        <h2 id="home-room-heading" className="font-serif text-[clamp(2.35rem,5vw,4.3rem)] font-medium leading-[1.04] tracking-tight">Khám phá phòng nghỉ</h2>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          {choices.length > 0 && <div className="flex items-center gap-2.5">
            <label htmlFor="featured-room-branch" className="text-xs font-semibold text-[#695847]">Chi nhánh</label>
            <select id="featured-room-branch" value={selectedBranch} onChange={event => { reset(); setSelectedBranch(event.target.value); setIndex(0); }}
              className="min-h-10 min-w-36 rounded-sm border border-[#cdbdab] bg-transparent px-3 py-1.5 text-sm font-medium text-brand-earth focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#8d4528]">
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
        <div className="grid overflow-hidden rounded-sm bg-[#29372f] text-white lg:grid-cols-[minmax(0,1.78fr)_minmax(0,1fr)]">
          <div className={`relative aspect-[4/3] select-none overflow-hidden bg-[#ded2bf] [touch-action:pan-y_pinch-zoom] sm:aspect-[16/10] lg:aspect-auto lg:min-h-[29rem] ${items.length > 1 ? 'cursor-grab active:cursor-grabbing' : ''}`}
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
          <div className="flex flex-col justify-center px-6 py-8 sm:px-10 sm:py-10 lg:px-9 xl:px-12">
            <p className="text-xs font-semibold uppercase tracking-[.18em] text-[#e6bfa1]">{branchName(branch?.name || room.apartment_name)}</p>
            <h3 aria-live="polite" aria-atomic="true" className="mt-3 break-words font-serif text-[clamp(2.15rem,3.5vw,3.55rem)] font-medium leading-[1.1]">{typeName(room)}</h3>
            {branchStatus && <p className="mt-3 text-xs leading-relaxed text-[#ffd1ae]">{branchStatus}</p>}

            <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-3 border-y border-white/25 py-4 sm:mt-8">
              {roomArea > 0 && <div><dt className="text-xs text-[#d6d9cc]">Diện tích</dt><dd className="mt-1 text-sm font-semibold">{roomArea} m²</dd></div>}
              <div><dt className="text-xs text-[#d6d9cc]">Sức chứa</dt><dd className="mt-1 text-sm font-semibold">{room.max_occupancy} khách</dd></div>
              {room.bed_type && <div className="col-span-2"><dt className="sr-only">Giường</dt><dd className="text-xs leading-relaxed text-[#e8e9e0]">{room.bed_type}</dd></div>}
            </dl>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 lg:mt-7 xl:flex-nowrap">
              {listedPrice(room) > 0 && <p className="text-xs text-[#e8e9e0]">Từ <strong className="whitespace-nowrap text-lg font-semibold text-white">{priceFormatter.format(listedPrice(room))} ₫</strong> <span className="whitespace-nowrap">/ đêm</span></p>}
              <button type="button" onClick={() => onSelectRoom(room.id)} className="inline-flex min-h-11 items-center gap-3 rounded-sm bg-[#f5eee4] px-4 py-2.5 text-sm font-semibold text-[#29372f] transition-colors hover:bg-[#e6bfa1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#f5eee4]">
                Xem chi tiết <span aria-hidden="true">↗</span>
              </button>
            </div>
          </div>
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
