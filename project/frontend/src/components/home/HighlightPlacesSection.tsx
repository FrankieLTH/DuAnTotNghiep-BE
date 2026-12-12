import { useState, type CSSProperties, type PointerEvent } from 'react';

const places = [
  { id: 'bach-dinh', name: 'Bạch Dinh', area: 'Đường Trần Phú', lat: 10.35073, lon: 107.06862, author: 'Phó Nháy', file: 'Bạch Dinh.jpg', license: 'Phạm vi công cộng' },
  { id: 'bai-truoc', name: 'Bãi Trước', area: 'Vịnh trung tâm', lat: 10.34472, lon: 107.0742, author: 'NDTK08', file: 'Bai Truoc Vung Tau.jpg', license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/' },
  { id: 'hai-dang', name: 'Hải đăng Vũng Tàu', area: 'Núi Nhỏ', lat: 10.33411, lon: 107.07769, author: 'BrightRaven', file: 'Vung Tau lighthouse.JPG', license: 'CC BY 3.0', licenseUrl: 'https://creativecommons.org/licenses/by/3.0/' },
  { id: 'bai-sau', name: 'Bãi Sau', area: 'Đường Thùy Vân', lat: 10.33580, lon: 107.08895, author: 'Willyvu', file: 'Ảnh đẹp Vũng Tàu - Biển bãi sau - Gần Hòn Bà.jpg', license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' },
  { id: 'nghinh-phong', name: 'Mũi Nghinh Phong', area: 'Cuối đường Hạ Long', lat: 10.32047, lon: 107.08372, author: 'Chuhai07', file: 'Mũi Nghinh Phong 05022026.jpg', license: 'CC0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/' },
];

const homestayPin = {
  lat: (places[1].lat + places[3].lat) / 2,
  lon: (places[1].lon + places[3].lon) / 2,
};

// Bounds of the static OpenStreetMap-based map artwork, north at the top.
function position(place: { lat: number; lon: number }): CSSProperties {
  return {
    '--marker-x': `${100 * (place.lon - 107.043) / (107.112 - 107.043)}%`,
    '--marker-y': `${100 * (10.367 - place.lat) / (10.367 - 10.313)}%`,
  } as CSSProperties;
}

export function HighlightPlacesSection({ onExploreMore }: { onExploreMore: () => void }) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const activeId = hovered ?? focused ?? selected;
  const preview = places.find(place => place.id === activeId);

  function previewEvents(id: string) {
    return {
      onPointerEnter: (event: PointerEvent) => { if (event.pointerType === 'mouse') setHovered(id); },
      onPointerLeave: () => setHovered(current => current === id ? null : current),
      onFocus: () => setFocused(id),
      onBlur: () => setFocused(current => current === id ? null : current),
      onClick: () => setSelected(id),
    };
  }

  return (
    <section id="dia-diem-noi-bat" className="mx-auto max-w-7xl scroll-mt-48 px-5 py-16 sm:px-8 md:scroll-mt-32 md:py-24 lg:px-12" aria-labelledby="home-places-heading">
      <div className="home-places">
        <div className="home-place-copy">
          <h2 id="home-places-heading" className="home-feature-heading font-serif">Địa điểm nổi bật quanh homestay</h2>
          <p className="mt-3 text-sm text-[#5e5145]">Chọn địa điểm để xem ảnh tại vị trí tương ứng.</p>
          <ol className="home-place-list">
            {places.map((place, index) => (
              <li key={place.id}>
                <button type="button" data-active={activeId === place.id} aria-pressed={selected === place.id} {...previewEvents(place.id)}>
                  <span className="home-place-number" aria-hidden="true">{index + 1}</span>
                  <span><span className="block font-semibold">{place.name}</span><span className="text-xs text-[#604d40]">{place.area}</span></span>
                </button>
              </li>
            ))}
          </ol>
          <button type="button" onClick={onExploreMore} className="home-section-link">Khám phá Vũng Tàu →</button>
        </div>
        <div className="home-map-wrap">
          <div className="home-map" aria-label="Vị trí các điểm tham quan ở Vũng Tàu">
            <img className="home-map-base" src="/vung-tau/map.webp" alt="" width="1400" height="1100" loading="lazy" decoding="async" />
            <span className="home-map-north" aria-hidden="true">Bắc ↑</span>
            <span className="home-map-sea" aria-hidden="true">Biển Đông</span>
            <span className="home-map-homestay-pin" style={position(homestayPin)} role="img" aria-label="Đồi Bông Gòn, vị trí minh họa">
              <img src="/logo-mark-cream.png" width="44" height="44" alt="" />
            </span>
            {places.map((place, index) => (
              <button type="button" className="home-place-marker home-place-number" key={place.id}
                style={position(place)} data-active={activeId === place.id} aria-pressed={selected === place.id}
                aria-label={`${index + 1}. ${place.name}`} {...previewEvents(place.id)}>{index + 1}</button>
            ))}
            {preview && (
              <figure key={preview.id} className="home-map-preview" style={position(preview)} data-below={preview.lat > 10.347}>
                <div className="home-map-preview-photo">
                  <img src={`/vung-tau/${preview.id}.webp`} alt="" decoding="async" />
                  <figcaption>{preview.name}</figcaption>
                </div>
              </figure>
            )}
            <a className="home-map-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
          </div>
          <details className="home-photo-credits">
            <summary>Nguồn ảnh địa danh</summary>
            <ul>{places.map(place => (
              <li key={place.id}>
                <a href={`https://commons.wikimedia.org/wiki/File:${encodeURIComponent(place.file.replace(/ /g, '_'))}`} target="_blank" rel="noreferrer">
                  {place.name} · {place.author}
                </a>
                {' · '}{place.licenseUrl ? <a href={place.licenseUrl} target="_blank" rel="noreferrer">{place.license}</a> : place.license}
              </li>
            ))}</ul>
            <p>Ảnh từ Wikimedia Commons, đã đổi kích thước và hiển thị cắt khung.</p>
          </details>
        </div>
      </div>
    </section>
  );
}
