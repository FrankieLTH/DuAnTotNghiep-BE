import { useEffect, useRef, useState } from 'react';
import { Button } from '../../AdminUI';
import { IconPlus, IconSearch, IconX } from '../../AdminIcons';

interface GalleryProps {
  urls: string[];
  files: File[];
  readOnly: boolean;
  saving: boolean;
  onUrlsChange: (urls: string[]) => void;
  onFilesChange: (files: File[]) => void;
}

const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];
const bytesPerMB = 1024 * 1024;
const fileKey = (file: File) => `${file.name}:${file.size}:${file.lastModified}`;

function GalleryPhoto({ src, alt, className }: { src: string; alt: string; className: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <span className="flex h-full min-h-24 items-center justify-center bg-stone-100 px-3 text-center text-xs text-stone-600">Không tải được ảnh</span>;
  return <img src={src} alt={alt} className={className} onError={() => setFailed(true)} />;
}

export function RoomTypeImageGallery({ urls, files, readOnly, saving, onUrlsChange, onFilesChange }: GalleryProps) {
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState('');
  const [previewSource, setPreviewSource] = useState<{ src: string; name: string } | null>(null);
  const [previews, setPreviews] = useState<{ file: File; src: string }[]>([]);

  useEffect(() => {
    const next = files.map(file => ({ file, src: URL.createObjectURL(file) }));
    setPreviews(next);
    return () => next.forEach(({ src }) => URL.revokeObjectURL(src));
  }, [files]);

  useEffect(() => {
    const node = dialog.current;
    if (previewSource && node && !node.open) node.showModal();
  }, [previewSource]);

  function addFiles(selection: FileList | null) {
    if (!selection?.length) return;
    const selected = Array.from(selection);
    if (selected.some(file => !imageTypes.includes(file.type) || file.size === 0 || file.size > 5 * bytesPerMB)) {
      setError('Chọn ảnh JPG, PNG hoặc WebP, tối đa 5 MB mỗi ảnh.');
      return;
    }
    const next = [...new Map([...files, ...selected].map(file => [fileKey(file), file])).values()];
    if (next.length > 6 || next.reduce((total, file) => total + file.size, 0) > 15 * bytesPerMB) {
      setError('Mỗi lần lưu có thể thêm tối đa 6 ảnh mới, tổng dung lượng tối đa 15 MB.');
      return;
    }
    setError('');
    onFilesChange(next);
  }

  const images = [
    ...urls.map((src, index) => ({ src, name: `Ảnh ${index + 1}`, key: src, pending: false,
      remove: () => onUrlsChange(urls.filter(url => url !== src)) })),
    ...previews.map(({ file, src }) => ({ src, name: file.name, key: fileKey(file), pending: true,
      remove: () => onFilesChange(files.filter(item => item !== file)) })),
  ];

  return <section aria-label="Ảnh loại phòng" className="space-y-3 border-t border-[#E5E0D8] pt-4">
    <div className="flex items-center justify-between gap-3">
      <h4 className="text-sm font-semibold text-stone-900">Ảnh loại phòng <span className="font-normal text-stone-500">({urls.length + files.length})</span></h4>
      {!readOnly && <>
        <Button variant="secondary" size="sm" disabled={saving} icon={<IconPlus className="h-4 w-4" />} onClick={() => input.current?.click()}>Tải ảnh mới lên</Button>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden aria-label="Chọn ảnh loại phòng"
          onChange={event => { addFiles(event.currentTarget.files); event.currentTarget.value = ''; }} />
      </>}
    </div>
    {!readOnly && <p className="text-xs text-stone-600">JPG, PNG hoặc WebP · Tối đa 5 MB mỗi ảnh. Ảnh mới được tải lên khi lưu loại phòng.</p>}
    {error && <p role="alert" className="rounded-md bg-red-50 p-2 text-xs text-red-800">{error}</p>}
    {!images.length && <p className="rounded-lg border border-dashed border-stone-300 p-6 text-center text-sm text-stone-600">Chưa có ảnh loại phòng.</p>}
    {images.length > 0 && <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {images.map((image, index) => <li key={image.key} className="overflow-hidden rounded-lg border border-[#E5E0D8] bg-white">
        <button type="button" aria-label={`Phóng to ảnh ${index + 1}`} onClick={() => setPreviewSource({ src: image.src, name: image.name })}
          className="group relative block aspect-[4/3] w-full overflow-hidden bg-stone-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#98502F]">
          <GalleryPhoto key={image.src} src={image.src} alt={image.name} className="h-full w-full object-cover" />
          <span aria-hidden="true" className="absolute bottom-1.5 right-1.5 rounded-md bg-white/95 p-1.5 text-stone-800 shadow"><IconSearch className="h-4 w-4" /></span>
        </button>
        <div className="flex items-center justify-between gap-1 px-2 py-1.5">
          <span className="truncate text-xs text-stone-700" title={image.name}>{image.pending ? 'Ảnh mới' : image.name}</span>
          {!readOnly && <button type="button" disabled={saving} aria-label={`Bỏ ảnh ${index + 1}`} title="Bỏ ảnh khỏi loại phòng"
            className="rounded p-1.5 text-stone-600 hover:bg-red-50 hover:text-red-800 disabled:opacity-50" onClick={() => { image.remove(); setError(''); }}><IconX className="h-4 w-4" /></button>}
        </div>
      </li>)}
    </ul>}
    <dialog ref={dialog} aria-label="Xem ảnh loại phòng" className="fixed inset-0 m-auto w-[94vw] max-w-5xl overflow-hidden rounded-xl bg-[#1C1917] p-0 text-white backdrop:bg-black/75"
      onClose={() => setPreviewSource(null)} onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      {previewSource && <div className="flex flex-col">
        <header className="flex items-center justify-between gap-4 px-4 py-2.5">
          <h5 className="truncate text-sm font-semibold">{previewSource.name}</h5>
          <button type="button" aria-label="Đóng ảnh phóng to" onClick={() => dialog.current?.close()} className="rounded-md p-2 hover:bg-white/20"><IconX className="h-5 w-5" /></button>
        </header>
        <GalleryPhoto key={previewSource.src} src={previewSource.src} alt={previewSource.name} className="mx-auto max-h-[78dvh] w-full object-contain" />
      </div>}
    </dialog>
  </section>;
}
