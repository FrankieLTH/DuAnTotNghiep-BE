import { useEffect, useMemo, useState } from 'react';
import type { ApartmentItem, RoomItem } from '../../services/dataService';
import { useRoomSlideMotion } from '../home/useRoomSlideMotion';
import { branchName, RoomCover } from './RoomCard';
import './BranchGallery.css';

function columns() {
  return window.innerWidth >= 1024 ? 5 : window.innerWidth >= 640 ? 3 : 1;
}

export function BranchGallery({ branches, rooms, selected, onSelect }: {
  branches: ApartmentItem[]; rooms: RoomItem[]; selected: number; onSelect: (id: number) => void;
}) {
  const [limit, setLimit] = useState(columns);
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const resize = () => setLimit(columns());
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  // The apartments endpoint has no cover. Prefer a distinct room image from each branch.
  const covers = useMemo(() => {
    const used = new Set<string>();
    return branches.map(branch => {
      const images = rooms.filter(room => room.apartment_id === branch.id).flatMap(room => room.images);
      const cover = images.find(url => url && !used.has(url));
      if (!cover) return images;
      used.add(cover);
      return [cover, ...images.filter(url => url !== cover)];
    });
  }, [branches, rooms]);
  const count = branches.length;
  const visible = Math.min(count, limit);
  const sliding = count > visible;
  const { track, motion, move, autoplayHandlers, pointerHandlers } =
    useRoomSlideMotion(index, sliding ? count : 0, setIndex, count > 5 && !selected ? 2000 : 0);
  if (!count) return null;
  const center = Math.floor(visible / 2);
  const first = sliding ? index : 0;
  const offset = sliding ? 1 : 0;
  return <section aria-labelledby="branches-title" {...autoplayHandlers}>
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 id="branches-title" className="font-serif text-2xl sm:text-3xl">Tất cả chi nhánh</h2>
      {selected > 0 && <button className="ml-auto min-h-11 cursor-pointer text-sm font-semibold text-[#914627] underline" onClick={() => onSelect(0)}>
        Bỏ lọc · {branchName(branches.find(branch => branch.id === selected)?.name ?? '')}
      </button>}
      {sliding && <div className="flex items-center gap-1">
        <button className="catalog-control" onClick={() => move(-1)} aria-label="Cơ sở trước">‹</button>
        <button className="catalog-control" onClick={() => move(1)} aria-label="Cơ sở tiếp theo">›</button>
      </div>}
    </div>
    <div className="branch-gallery relative h-40 overflow-hidden sm:h-48" {...(sliding ? pointerHandlers : {})}>
      <div ref={track} className="relative h-full" style={{ width: (100 / visible) + '%' }}>
        {Array.from({ length: visible + offset * 2 }, (_, slot) => {
          const position = slot - offset;
          const item = (first + position + count) % count;
          const branch = branches[item];
          const duplicate = position === visible && count === visible + 1;
          return <div key={duplicate ? 'next' : branch.id} className="branch-slide absolute inset-0 px-1.5"
            aria-hidden={position < 0 || position >= visible}
            style={{ transform: 'translateX(' + position * 100 + '%)' }}>
            <button type="button" aria-label={branchName(branch.name)} aria-pressed={selected === branch.id}
              tabIndex={position < 0 || position >= visible ? -1 : 0}
              onClick={() => onSelect(selected === branch.id ? 0 : branch.id)}
              className="branch-tile group relative block w-full cursor-pointer focus-visible:outline-offset-[-5px] overflow-hidden rounded-2xl bg-[#ded2bf]"
              data-center={position === center + (motion?.direction ?? 0)}>
              {selected === branch.id && <span className="absolute right-3 top-3 z-10 rounded-full bg-[#29372f] px-3 py-1 text-xs font-semibold text-white">Đang chọn</span>}
              <RoomCover images={covers[item]} name={branch.name} />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-4 pb-4 pt-12 text-center font-serif text-xl text-white">
                {branchName(branch.name)}
              </div>
            </button>
          </div>;
        })}
      </div>
    </div>
  </section>;
}
