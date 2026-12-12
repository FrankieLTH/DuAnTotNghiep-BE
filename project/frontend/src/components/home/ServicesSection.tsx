import { useEffect, useState, type KeyboardEvent } from 'react';
import api from '../../services/api';
import type { AmenityItem, ServiceItem } from '../../services/dataService';
import { useRoomSlideMotion } from './useRoomSlideMotion';

type Slide = { id: number; name: string; image: string };
type CarouselState = Slide[] | null | undefined;

const roomPhotos: ReadonlyArray<readonly [number, string]> = [
  [1, 'sea-view'],
  [12, 'balcony'],
  [14, 'bathtub'],
  [17, 'kitchenette'],
];

const servicePhotos = new Map([
  ['ăn sáng', 'breakfast'],
  ['đưa đón sân bay', 'airport-transfer'],
]);

function withPhoto(item: { id: number; name: string }, image: string): Slide {
  return { id: item.id, name: item.name, image: `/facilities/${image}.webp` };
}

function FacilityCarousel({ label, items, className, controlsAbove = false }: {
  label: string;
  items: CarouselState;
  className: string;
  controlsAbove?: boolean;
}) {
  const [index, setIndex] = useState(0);
  const count = items?.length ?? 0;
  const activeIndex = Math.min(index, Math.max(0, count - 1));
  const { track, move, pointerHandlers, autoplayHandlers } = useRoomSlideMotion(activeIndex, count, setIndex, 2000);
  const active = items?.[activeIndex];

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (count < 2 || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    move(event.key === 'ArrowLeft' ? -1 : 1);
  }

  const controls = (
    <div className="facility-carousel-controls">
      <button type="button" onClick={() => move(-1)} disabled={count < 2} aria-label={`${label}: ảnh trước`}>
        <span aria-hidden="true" className="facility-carousel-chevron" />
      </button>
      <button type="button" onClick={() => move(1)} disabled={count < 2} aria-label={`${label}: ảnh tiếp theo`}>
        <span aria-hidden="true" className="facility-carousel-chevron facility-carousel-chevron-next" />
      </button>
    </div>
  );

  return (
    <article className={`facility-carousel ${className}`} aria-label={label} onKeyDown={onKeyDown} {...autoplayHandlers}>
      <p className="facility-carousel-label">{label}</p>
      {controlsAbove && controls}
      <div className="facility-carousel-window" data-draggable={count > 1} {...pointerHandlers}>
        {items?.length ? (
          <div ref={track} className="facility-carousel-track" aria-hidden="true">
            {(count > 1 ? [-1, 0, 1] : [0]).map(position => {
              const slide = items[(activeIndex + position + count) % count];
              return <img key={`${position}-${slide.id}`} src={slide.image} alt="" loading="lazy" decoding="async" draggable={false}
                className="facility-carousel-photo" style={{ left: `${position * 100}%` }} />;
            })}
          </div>
        ) : (
          <p role="status" className="facility-carousel-empty">
            {items === null ? 'Chưa tải được dữ liệu.' : items ? 'Chưa có mục ảnh để hiển thị.' : 'Đang tải…'}
          </p>
        )}
      </div>
      {active && <h3 className="facility-carousel-name font-serif" aria-live="polite" aria-atomic="true">{active.name}</h3>}
      {!controlsAbove && controls}
    </article>
  );
}

export function ServicesSection() {
  const [rooms, setRooms] = useState<CarouselState>();
  const [services, setServices] = useState<CarouselState>();

  useEffect(() => {
    let active = true;
    api.get<AmenityItem[]>('/room-facilities')
      .then(({ data }) => {
        const features = new Map(data.map(item => [Number(item.id), item]));
        const slides = roomPhotos.flatMap(([id, image]) => {
          const feature = features.get(id);
          return feature ? [withPhoto(feature, image)] : [];
        });
        if (active) setRooms(slides);
      })
      .catch(() => { if (active) setRooms(null); });
    api.get<ServiceItem[]>('/services')
      .then(({ data }) => {
        const slides = data.flatMap(item => {
          const image = servicePhotos.get(item.name.trim().toLocaleLowerCase('vi-VN'));
          return image && !item.is_compensation && item.is_active !== false ? [withPhoto(item, image)] : [];
        });
        if (active) setServices(slides);
      })
      .catch(() => { if (active) setServices(null); });
    return () => { active = false; };
  }, []);

  return (
    <section id="tien-ich-nghi-duong" className="home-facilities scroll-mt-48 px-5 py-14 sm:px-8 md:scroll-mt-32 md:py-20 lg:px-12" aria-labelledby="facilities-heading">
      <div className="home-facility-grid mx-auto max-w-[1184px]">
        <header className="home-facility-header">
          <h2 id="facilities-heading" className="home-feature-heading font-serif">Tiện ích nghỉ dưỡng</h2>
          <p className="facility-photo-note">Ảnh minh họa</p>
        </header>
        <FacilityCarousel label="Trong phòng" items={rooms} className="home-facility-room" controlsAbove />
        <FacilityCarousel label="Dịch vụ đặt thêm" items={services} className="home-facility-service" />
      </div>
    </section>
  );
}
