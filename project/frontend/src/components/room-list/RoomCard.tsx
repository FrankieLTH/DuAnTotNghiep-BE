import { useState } from 'react';
import type { RoomItem } from '../../services/dataService';

const priceFormatter = new Intl.NumberFormat('vi-VN');
export const branchName = (name: string) => name.replace(/^Đồi Bông Gòn\s*-\s*CN\d+\s*:\s*/i, '');
export const typeId = (room: RoomItem) => room.room_type_parent_id || room.room_type_id;
export const typeName = (room: RoomItem) => room.room_type_parent_name || room.room_type_name;
const listedPrice = (room: RoomItem) => Number(room.base_type_price ?? room.base_price);

export function groupRoomTypes(rooms: RoomItem[]) {
  const groups = new Map<string, RoomItem>();
  const ordered = rooms.filter(room => room.status !== 'inactive').sort((a, b) =>
    Number(b.status === 'available') - Number(a.status === 'available') || listedPrice(a) - listedPrice(b) || a.id - b.id);
  for (const room of ordered) {
    const key = `${room.apartment_id}:${typeId(room)}`;
    if (!groups.has(key)) groups.set(key, room);
  }
  return [...groups.values()].sort((a, b) => a.apartment_id - b.apartment_id || typeId(a) - typeId(b));
}

export function RoomCover({ images, name }: { images: string[]; name: string }) {
  const [failed, setFailed] = useState<string[]>([]);
  const cover = images.find(url => url && !failed.includes(url));
  return <>
    {cover ? <img key={cover} src={cover} alt={`Ảnh minh họa ${name}`} loading="lazy" decoding="async" draggable={false}
      className="absolute inset-0 h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-500 group-hover:scale-105" onError={() => setFailed(previous => [...previous, cover])} />
      : <p className="absolute inset-0 grid place-items-center font-serif text-xl text-[#51473f]">Chưa có ảnh phòng</p>}
  </>;
}
type SummaryProps = {
  room: RoomItem;
  onSelect: (id: number) => void;
  notice?: string | null;
  featured?: boolean;
  stay?: { total: number; rooms: number; nights: number; childSurcharge: number };
};

export function RoomSummary({ room, onSelect, notice, featured, stay }: SummaryProps) {
  const area = Number.parseFloat(room.area);
  return <div className={featured ? 'flex flex-col justify-center p-6 sm:p-10' : 'flex flex-1 flex-col p-5'}>
    <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[.12em] text-[#964728]">
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.8"/>
      </svg>
      {branchName(room.apartment_name)}
    </p>
    <h3 className={'mt-2 text-balance font-serif font-medium leading-tight text-[#29372f] ' + (featured ? 'text-3xl sm:text-4xl' : 'text-2xl')}>
      {typeName(room)}
    </h3>
    {notice && <p className="mt-3 text-xs text-[#964728]">{notice}</p>}
    <ul className="my-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#64594f]">
      <li>{room.max_occupancy} khách{stay && ' / phòng'}</li>
      {area > 0 && <li className="border-l border-[#d9ccbc] pl-3">{area} m²</li>}
      {room.bed_type && <li className="basis-full">{room.bed_type}</li>}
    </ul>
    <div className={'flex flex-wrap items-center justify-between gap-3 border-t border-[#eae1d6] pt-4 ' + (featured ? '' : 'mt-auto')}>
      {stay ? <div className="text-xs text-[#66584d]">
        <p>{stay.rooms} phòng · {stay.nights} đêm</p>
        <p>Trọn kỳ <strong className="whitespace-nowrap text-lg font-semibold text-[#29372f]">{priceFormatter.format(stay.total)} ₫</strong></p>
        {stay.childSurcharge > 0 && <p>Đã gồm phụ thu trẻ em</p>}
      </div> : listedPrice(room) > 0 && <p className="text-xs text-[#66584d]">Từ <strong className="whitespace-nowrap text-lg font-semibold text-[#29372f]">{priceFormatter.format(listedPrice(room))} ₫</strong> / đêm</p>}
      <button type="button" onClick={() => onSelect(room.id)} aria-label={'Xem chi tiết ' + typeName(room)}
        className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-[#29372f] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#914627] focus-visible:outline-offset-4">
        Xem chi tiết <span aria-hidden="true">↗</span>
      </button>
    </div>
  </div>;
}

export function RoomCard(props: SummaryProps) {
  const { room, onSelect } = props;
  return <article className="group flex flex-col overflow-hidden rounded-2xl border border-[#ded4c6] bg-white transition-shadow hover:shadow-lg">
    <button type="button" aria-label={'Xem ảnh và thông tin ' + typeName(room)} onClick={() => onSelect(room.id)}
      className="relative aspect-[16/10] cursor-pointer overflow-hidden bg-[#ede5d9] focus-visible:outline-offset-[-4px]">
      <RoomCover images={room.images} name={typeName(room)} />
    </button>
    <RoomSummary {...props} />
  </article>;
}
