import { useEffect, useState, type KeyboardEvent } from 'react';
import api from '../../services/api';
import { useRoomSlideMotion } from './useRoomSlideMotion';

interface PublicReview {
  id: number;
  rating: number;
  comment: string;
  author: string;
  avatar_initials: string;
  apartment_name: string;
  created_at: string;
  is_demo: number;
}

const reviewDate = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeZone: 'Asia/Ho_Chi_Minh' });

function ReviewCard({ review }: { review: PublicReview }) {
  return (
    <figure className="home-review-card">
      <div className="home-review-score" role="img" aria-label={`${review.rating} trên 5 sao`}>
        {Array.from({ length: 5 }, (_, index) => (
          <span key={index} aria-hidden="true" data-filled={index < review.rating}>★</span>
        ))}
      </div>
      <blockquote><p>{review.comment}</p></blockquote>
      <figcaption>
        <span className="home-review-avatar" aria-hidden="true">{review.avatar_initials}</span>
        <span className="home-review-credit">
          <span className="home-review-author">{review.author}{Boolean(review.is_demo) && <span className="home-review-demo">Nội dung minh họa</span>}</span>
          <span className="home-review-details">
            {review.apartment_name}
            <time dateTime={review.created_at}>{reviewDate.format(new Date(review.created_at))}</time>
          </span>
        </span>
      </figcaption>
    </figure>
  );
}

function ReviewCarousel() {
  const [reviews, setReviews] = useState<PublicReview[] | null>();
  const [index, setIndex] = useState(0);
  const count = reviews?.length ?? 0;
  const { track, motion, move, show, pointerHandlers, autoplayHandlers } = useRoomSlideMotion(index, count, setIndex, 1500);

  useEffect(() => {
    let active = true;
    api.get<PublicReview[]>('/customer-reviews')
      .then(({ data }) => { if (active) setReviews(Array.isArray(data) ? data : null); })
      .catch(() => { if (active) setReviews(null); });
    return () => { active = false; };
  }, []);

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (count < 2 || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    move(event.key === 'ArrowLeft' ? -1 : 1);
  }

  return (
    <div className="home-review-carousel" aria-labelledby="home-review-heading" onKeyDown={onKeyDown} {...autoplayHandlers}>
      <h3 id="home-review-heading" className="home-review-heading">Ghi nhận từ khách lưu trú</h3>
      {reviews?.length ? (
        <>
          <div className="home-review-stack">
            <div className="home-review-window" data-draggable={count > 1} {...pointerHandlers}>
              <div className="home-review-track" ref={track} aria-live="off">
                {(count > 1 ? [-1, 0, 1] : [0]).map(position => {
                  const slideIndex = position !== 0 && motion?.direction === position
                    ? motion.index
                    : (index + position + count) % count;
                  const review = reviews[slideIndex];
                  return (
                    <div key={`${position}-${review.id}`} className="home-review-slide" aria-hidden={position !== 0}
                      style={{ transform: `translateX(${position * 100}%)` }}>
                      <ReviewCard review={review} />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
          {count > 1 && <div className="home-review-controls">
            <div className="home-review-dots" role="group" aria-label="Chọn đánh giá">
              {reviews.map((review, position) => (
                <button type="button" key={review.id} aria-label={`Đánh giá ${position + 1}`} aria-current={index === position ? 'true' : undefined}
                  onClick={() => show(position)} />
              ))}
            </div>
          </div>}
        </>
      ) : <p role="status" className="home-review-empty">
        {reviews === null ? 'Chưa tải được đánh giá.' : reviews ? 'Chưa có đánh giá của khách lưu trú.' : 'Đang tải đánh giá…'}
      </p>}
    </div>
  );
}

export function QuoteStatsSection({ onExplore }: { onExplore: () => void }) {
  return (
    <section id="danh-gia-luu-tru" aria-labelledby="home-memory-heading"
      className="home-memory relative overflow-hidden scroll-mt-48 border-b border-[#D8D0C4] bg-[#EDE8DF] px-4 py-20 sm:px-6 md:scroll-mt-32 md:py-28 lg:px-8">
      <div className="pointer-events-none absolute inset-0 opacity-[0.035]" style={{
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='300'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.75' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='300' height='300' filter='url(%23n)' opacity='1'/%3E%3C/svg%3E")`,
      }} />
      <div className="relative mx-auto max-w-6xl">
        <div className="relative z-20 mb-6 flex flex-wrap items-center justify-between gap-3">
          <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-[#756358] sm:text-xs">
            Cảm hứng kiến trúc &amp; không gian
          </p>
          <button type="button" onClick={onExplore}
            className="inline-flex items-center gap-2 rounded-full border border-[#241C18]/30 px-5 py-2.5 text-xs font-semibold uppercase tracking-widest text-[#241C18] transition-colors hover:border-[#241C18] hover:bg-[#241C18] hover:text-white">
            Xem toàn bộ không gian <span aria-hidden="true" className="text-base leading-none">→</span>
          </button>
        </div>
        <div className="home-memory-layout">
          <div>
            <h2 id="home-memory-heading" className="home-memory-title font-serif font-light uppercase text-[#241C18]">
              <span className="block">KỲ NGHỈ SẼ</span>
              <span className="block text-[#C4572E]">ĐƯỢC GHI NHỚ</span>
              <span className="block">MÃI MÃI!</span>
            </h2>
            <p className="mt-6 max-w-sm text-sm font-normal leading-relaxed text-[#6E6359] sm:mt-8 sm:text-base">
              Từng góc nhỏ tại Đồi Bông Gòn được xây dựng bằng tay — chất liệu bản địa, hơi thở núi rừng Vũng Tàu.
            </p>
          </div>
          <ReviewCarousel />
        </div>
      </div>
      <div className="pointer-events-none absolute bottom-12 left-8 right-8 hidden h-px bg-[#C9BFB2]/40 md:block" />
    </section>
  );
}
