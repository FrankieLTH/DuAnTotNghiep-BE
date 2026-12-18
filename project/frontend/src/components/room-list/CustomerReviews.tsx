import { useEffect, useRef, useState } from 'react';
import api from '../../services/api';
import type { ApartmentItem } from '../../services/dataService';
import { formatDate } from '../../utils/dateDisplay';
import { branchName } from './RoomCard';

interface Review {
  id: number;
  author: string;
  avatar_initials: string;
  apartment_name: string;
  rating: number;
  comment: string;
  created_at: string;
  is_demo: number;
  staff_reply: string | null;
}

interface Results {
  items: Review[];
  total: number;
  pageSize: number;
}

function ReviewCard({ review }: { review: Review }) {
  return <article className="flex min-w-0 flex-col rounded-2xl border border-[#e8e2d8] bg-white p-5 shadow-sm xl:p-6">
    <div className="flex items-center gap-3">
      <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#f5e6da] text-sm font-semibold text-[#894225]">{review.avatar_initials}</span>
      <div className="min-w-0 flex-1 break-words">
        <h3 className="font-semibold">{review.author}</h3>
        <p className="text-sm text-[#64594f]">{branchName(review.apartment_name)}</p>
      </div>
      <time className="text-xs text-[#73665c]" dateTime={review.created_at}>{formatDate(review.created_at)}</time>
    </div>
    <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
      <span role="img" aria-label={review.rating + ' trên 5 sao'} className="tracking-widest text-[#ae590e]">
        {'★'.repeat(review.rating)}<span className="text-[#d7cbbc]">{'★'.repeat(5 - review.rating)}</span>
      </span>
      {!!review.is_demo && <span className="text-xs text-[#73665c]">Nội dung minh họa</span>}
    </div>
    <p className="mb-5 mt-2 flex-1 whitespace-pre-wrap break-words text-[15px] leading-relaxed">{review.comment}</p>
    {review.staff_reply && <div className="rounded-xl bg-[#faf6f0] p-4 text-sm">
      <div className="flex items-center gap-2 text-[13px] font-semibold">
        <img src="/logo-mark-cream.png" alt="" className="h-8 w-8 shrink-0 rounded-full bg-[#29372f] object-cover" />
        Phản hồi của Đồi Bông Gòn
      </div>
      <p className="mt-2 whitespace-pre-wrap break-words leading-relaxed">{review.staff_reply}</p>
    </div>}
  </article>;
}

const preview = -1;

function ReviewResults({ branchId, rating, onToggle }: {
  branchId: number; rating: number; onToggle: () => void;
}) {
  const collapsed = rating === preview;
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Results | null>();
  const [attempt, setAttempt] = useState(0);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    api.get<Results>('/customer-reviews/list', {
      params: { apartment_id: branchId || undefined, rating: collapsed ? 5 : rating || undefined, page },
      signal: controller.signal,
    }).then(({ data }) => {
      if (!controller.signal.aborted) setResult(data);
    }).catch(() => {
      if (!controller.signal.aborted) setResult(null);
    });
    return () => controller.abort();
  }, [branchId, rating, page, attempt]);

  function goTo(next: number) {
    setResult(undefined);
    setPage(next);
    top.current?.focus({ preventScroll: true });
    top.current?.scrollIntoView({ block: 'start' });
  }

  if (result === null) return <p role="alert">Chưa tải được đánh giá. <button className="min-h-11 underline" onClick={() => {
    setResult(undefined);
    setAttempt(value => value + 1);
  }}>Thử lại</button></p>;
  const pages = result ? Math.ceil(result.total / result.pageSize) : 0;
  return <div ref={top} tabIndex={-1} className="scroll-mt-56 lg:scroll-mt-40 outline-none">
    <p role="status" className="mb-4 text-sm text-[#64594f]">{!result ? 'Đang tải đánh giá…'
      : result.total ? (collapsed ? 'Đánh giá 5 sao mới nhất' : result.total + ' đánh giá') : 'Chưa có đánh giá phù hợp với bộ lọc này.'}</p>
    <div className="grid gap-5 lg:grid-cols-3">
      {result?.items.slice(0, collapsed ? 3 : undefined).map(review => <ReviewCard key={review.id} review={review} />)}
    </div>
    {result && !collapsed && (pages > 1 || page > 1) && <nav aria-label="Phân trang đánh giá" className="mt-6 flex items-center justify-center gap-4 text-sm">
      <button className="catalog-control" aria-label="Đánh giá trang trước" disabled={page === 1} onClick={() => goTo(page - 1)}>‹</button>
      Trang {page}{pages > 0 && ' / ' + pages}
      <button className="catalog-control" aria-label="Đánh giá trang sau" disabled={page >= pages} onClick={() => goTo(page + 1)}>›</button>
    </nav>}
    {result && <div className="mt-7 flex justify-center">
      <button type="button" onClick={onToggle}
        className="inline-flex min-h-12 cursor-pointer items-center gap-3 rounded-full bg-[#29372f] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#914627]">
        {collapsed ? 'Xem tất cả đánh giá' : 'Thu gọn đánh giá'}
        <svg aria-hidden="true" className={collapsed ? '' : 'rotate-180'} width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M3 6l5 5 5-5"/>
        </svg>
      </button>
    </div>}
  </div>;
}

export function CustomerReviews({ branches, branchId, onBranch }: {
  branches: ApartmentItem[]; branchId: number; onBranch: (id: number) => void;
}) {
  const [rating, setRating] = useState(preview);
  const title = useRef<HTMLHeadingElement>(null);
  function toggleReviews() {
    setRating(rating === preview ? 0 : preview);
    title.current?.focus({ preventScroll: true });
    title.current?.scrollIntoView({ block: 'start' });
  }
  const selectStyle = 'min-h-11 min-w-0 cursor-pointer rounded-xl border border-[#cbbdab] bg-white px-3 text-sm';
  return <section aria-labelledby="reviews-title" className="mx-auto mt-12 max-w-7xl px-5 sm:px-8 lg:px-12">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-4">
      <h2 ref={title} tabIndex={-1} id="reviews-title" className="scroll-mt-56 lg:scroll-mt-40 outline-none font-serif text-2xl sm:text-4xl">Đánh giá của khách hàng</h2>
      <div className="flex w-full gap-2 sm:w-auto">
        <select aria-label="Lọc theo chi nhánh" className={selectStyle + ' flex-1 sm:max-w-72'} value={branchId} onChange={e => onBranch(Number(e.target.value))}>
          <option value={0}>Tất cả chi nhánh</option>
          {branches.map(branch => <option key={branch.id} value={branch.id}>{branchName(branch.name)}</option>)}
        </select>
        <select aria-label="Lọc theo số sao" className={selectStyle} value={rating} onChange={e => setRating(Number(e.target.value))}>
          <option value={preview}>5 sao mới nhất</option>
          <option value={0}>Tất cả số sao</option>
          {[5, 4, 3, 2, 1].map(value => <option key={value} value={value}>{value} sao</option>)}
        </select>
      </div>
    </div>
    <ReviewResults key={branchId + '-' + rating} branchId={branchId} rating={rating} onToggle={toggleReviews} />
  </section>;
}
