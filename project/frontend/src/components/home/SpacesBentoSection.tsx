import { useEffect, useState } from 'react';
import { getRooms, type RoomItem } from '../../services/dataService';

interface SpacesBentoSectionProps {
  onExplore: () => void;
  onSelectRoom: (roomId: number) => void;
}

function selectSpaces(rooms: RoomItem[]) {
  const types = new Map<string, RoomItem>();
  const photos = new Set<string>();
  const ordered = rooms.filter(room => room.images.length && room.status !== 'inactive' && room.status !== 'maintenance')
    .sort((a, b) => (parseFloat(b.area) || 0) - (parseFloat(a.area) || 0) || a.id - b.id);
  const byArea = new Map<string, RoomItem>();
  for (const room of ordered) {
    if (!byArea.has(room.area)) byArea.set(room.area, room);
  }
  const sizes = [...byArea.values()];
  const varied = [sizes[0], sizes[Math.floor((sizes.length - 1) / 2)], sizes[sizes.length - 1]];
  for (const room of [...varied, ...ordered]) {
    if (!room) continue;
    const key = room.room_type_parent_name || room.room_type_name;
    const image = [...room.images.slice(1), room.images[0]].find(url => !photos.has(url));
    if (!image || types.has(key)) continue;
    types.set(key, { ...room, images: [image, ...room.images.filter(url => url !== image)] });
    photos.add(image);
    if (types.size === 3) break;
  }
  return [...types.values()];
}

function SpacePhoto({ room }: { room: RoomItem }) {
  const [imageIndex, setImageIndex] = useState(0);
  const image = room.images[imageIndex];
  return image ? (
    <img src={image} alt="" loading="lazy" decoding="async"
      onError={() => setImageIndex(index => index + 1)} />
  ) : null;
}

export function SpacesBentoSection({ onExplore, onSelectRoom }: SpacesBentoSectionProps) {
  const [rooms, setRooms] = useState<RoomItem[]>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    getRooms().then(items => { if (active) setRooms(selectSpaces(items)); })
      .catch(() => { if (active) { setFailed(true); setRooms([]); } });
    return () => { active = false; };
  }, []);

  return (
    <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8 md:py-24 lg:px-12" aria-labelledby="spaces-home-heading">
      <header className="mb-7 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <h2 id="spaces-home-heading" className="home-feature-heading font-serif">Nghệ thuật lưu trú</h2>
        <button type="button" onClick={onExplore} className="home-section-link">Xem tất cả phòng →</button>
      </header>
      {rooms?.length ? (
        <div className={`home-space-grid home-space-grid-${rooms.length}`}>
          {rooms.map(room => (
            <button type="button" key={room.id} className="home-space-card" onClick={() => onSelectRoom(room.id)}>
              <SpacePhoto room={room} />
              <span className="home-space-card-body">
                <span className="text-xs text-[#fff4e8]">{room.apartment_name} · Ảnh minh họa</span>
                <span className="block font-serif text-2xl leading-tight sm:text-3xl">{room.room_type_name}</span>
                <span className="text-sm text-[#fff4e8]">
                  {[parseFloat(room.area) > 0 ? `${parseFloat(room.area)} m²` : '', room.max_occupancy > 0 ? `Tối đa ${room.max_occupancy} khách` : ''].filter(Boolean).join(' · ')}
                </span>
                <span className="mt-1 block text-sm font-semibold underline underline-offset-4">Xem chi tiết →</span>
              </span>
            </button>
          ))}
        </div>
      ) : <p role="status" className="text-stone-600">{failed ? 'Chưa tải được thông tin phòng.' : rooms ? 'Chưa có phòng với ảnh minh họa.' : 'Đang tải thông tin phòng…'}</p>}
    </section>
  );
}
