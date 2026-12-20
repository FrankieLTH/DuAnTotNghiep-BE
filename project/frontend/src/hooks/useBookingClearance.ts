import { useLayoutEffect } from 'react';

// Keep the help shortcuts available except where they would cover a booking action.
export function useBookingClearance(view: string) {
  useLayoutEffect(() => {
    if (!['room-detail', 'search-results', 'checkout', 'booking-detail'].includes(view)) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const actions = Array.from(document.querySelectorAll('[data-booking-action]'), el => el.getBoundingClientRect());
      for (const shortcut of document.querySelectorAll<HTMLElement>('.be-bong-launcher, [data-contact-expanded]')) {
        const box = shortcut.getBoundingClientRect();
        const overlaps = actions.some(rect => rect.bottom > box.top && rect.top < box.bottom
          && rect.right > box.left && rect.left < box.right);
        shortcut.toggleAttribute('data-booking-overlap', overlaps);
      }
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
    const observer = new ResizeObserver(schedule);
    observer.observe(document.body);
    const mutations = new MutationObserver(schedule);
    mutations.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    measure();
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      observer.disconnect();
      mutations.disconnect();
      cancelAnimationFrame(frame);
      document.querySelectorAll('[data-booking-overlap]').forEach(el => el.removeAttribute('data-booking-overlap'));
    };
  }, [view]);
}
